-- supabase/vuelta-atras/20270102T1500_3lkfl1_rec3_carpeta_desde_el_primer_dia.down.sql
-- REC3 · deja conta_clientes_a_punto como en MIG1 y el aviso como en REC2. Las carpetas ya creadas en Drive y las que ya se leen, se quedan. Antes, hay que volver a la conta-drive-guardar anterior.
set local lock_timeout = '5s';
create or replace function public.conta_clientes_a_punto(p_limite integer default 50) returns integer
language plpgsql security definer set search_path = public as $$
declare v record; v_solas text; v_n integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtext('conta_clientes_a_punto')) then return 0; end if;
  for v in
    select z.company_id, z.account_id, p.tax_regime
      from public.conta_erp10_salida_empresa z
      join public.company c on c.id = z.company_id and c.is_active
      left join public.company_tax_profile p on p.company_id = z.company_id
     where nullif(btrim(z.codigo_erp10), '') is not null and not coalesce(z.es_pruebas, false) and public.cuenta_puede_salir(z.account_id)
       and not exists (select 1 from public.conta_cliente_a_punto a where a.company_id = z.company_id)
       -- Su última alta en bloque, si la tuvo, ya ha acabado (la misma regla que la traída sola, TLA1).
       and coalesce((select x.estado from public.conta_alta_bloque_item x where x.company_id = z.company_id or x.id = z.en_prueba_item
                      order by x.creado_en desc, x.id = z.en_prueba_item desc limit 1), '') not in ('pendiente', 'en_curso', 'fallo')
     order by z.company_id
     limit greatest(1, least(coalesce(p_limite, 50), 500))
  loop
    v_solas := 'no_toca';
    if v.tax_regime in ('directa_normal', 'directa_simplificada', 'objetiva') then
      insert into public.company_purchase_setting (company_id, account_id, receives_goods, receives_goods_reason, post_safe_invoices, updated_by_name)
      values (v.company_id, v.account_id, false, 'Cliente del despacho venido de ERP10.', true, 'Sumied (cliente a punto)')
      on conflict (company_id) do nothing;
      v_solas := case when found then 'encendida' else 'ya_decidida' end;
    end if;
    insert into public.conta_cliente_a_punto (company_id, account_id, solas, drive, drive_mirado_en)
    select v.company_id, v.account_id, v_solas, case when t.tiene then 'a_mano' else 'por_buscar' end, case when t.tiene then now() end
      from (select exists (select 1 from public.conta_drive_carpeta k where k.company_id = v.company_id) as tiene) t;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
create or replace function public._conta_recorrido_aviso(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_falta text; v_parado text; v_entradas text; n_falta int; n_parado int;
begin
  with f as (
    select o.nombre, o.falta, row_number() over (order by cardinality(o.falta) desc, o.nombre, o.party_id) as orden, count(*) over () as n
      from public._conta_recorrido_obligados(p_cuenta) o where cardinality(o.falta) > 0)
  select coalesce(max(f.n), 0), string_agg('· ' || f.nombre || ': ' || (select string_agg(case x when 'empresa' then 'empresa en Sumied' when 'carpeta' then 'carpeta en lectura' else 'Cegid' end, ', ') from unnest(f.falta) x), chr(10) order by f.orden)
                                   filter (where f.orden <= 40)
    into n_falta, v_falta from f;

  with vinculo as materialized (
    select d.party_id, d.company_id from public.conta_despacho_empresa d join public.company c on c.id = d.company_id and c.account_id = p_cuenta where d.account_id = p_cuenta and d.party_id is not null
  ), d as materialized (
    -- Desde cuándo está parado: en el paso 2, desde que entró en Sumied y no desde la fecha de la factura; en el 3, desde que debería estar en Cegid.
    select x.company_id, x.party_id, x.paso, x.n from public._conta_recorrido_docs(p_cuenta) x
      left join public.supplier_invoice i on x.tipo = 'recibida' and i.id::text = x.ref
     where x.grupo = 'falta' and x.paso < 3 and coalesce(case when x.paso = 2 then i.created_at else x.momento end, '-infinity') < now() - interval '24 hours'
    union all
    select e.company_id, null::uuid, 3, 1 from public._conta_erp10_gastos_sin_entrar() e where e.account_id = p_cuenta and coalesce(e.desde_en, '-infinity') < now() - interval '24 hours'
    union all
    select e.company_id, null::uuid, 3, 1 from public._conta_erp10_emitidas_sin_entrar() e where e.account_id = p_cuenta and coalesce(e.emitida_en, '-infinity') < now() - interval '24 hours'
  ), q as (
    select coalesce(d.company_id, w.company_id) as empresa, case when coalesce(d.company_id, w.company_id) is null then d.party_id end as cliente, sum(d.n) as n,
           coalesce(sum(d.n) filter (where d.paso = 1), 0) as p1, coalesce(sum(d.n) filter (where d.paso = 2), 0) as p2, coalesce(sum(d.n) filter (where d.paso = 3), 0) as p3
      from d left join lateral (select y.company_id from vinculo y where y.party_id = d.party_id limit 1) w on true group by 1, 2
  ), o as (
    select q.*, coalesce(c.trade_name, c.legal_name, p.name, 'Sin cliente conocido') as nombre,
           row_number() over (order by (q.empresa is null and q.cliente is null) desc, q.n desc, coalesce(c.trade_name, c.legal_name, p.name)) as orden
      from q left join public.company c on c.id = q.empresa left join public.party p on p.id = q.cliente
  )
  select count(*), string_agg('· ' || o.nombre || ': ' || concat_ws(', ', case when o.p1 > 0 then o.p1 || ' sin llegar a Sumied' end, case when o.p2 > 0 then o.p2 || ' sin validar' end,
                                                                          case when o.p3 > 0 then o.p3 || ' sin llegar a Cegid' end), chr(10) order by o.orden) filter (where o.orden <= 20)
    into n_parado, v_parado from o;

  -- Los buzones personales y los chats del equipo no se miran nunca: eso lo dice la pantalla, no un correo cada mañana.
  select string_agg('· ' || f.motivo, chr(10) order by f.fuente) into v_entradas from public._conta_recorrido_fuentes(p_cuenta) f where f.fuente in ('correo', 'whatsapp');

  if n_falta + n_parado = 0 and v_entradas is null then return null; end if;
  return jsonb_build_object(
    'asunto', case when n_falta = 1 then 'A 1 cliente activo le falta carpeta, Sumied o Cegid' when n_falta > 1 then 'A ' || n_falta || ' clientes activos les falta carpeta, Sumied o Cegid'
                   when n_parado = 1 then '1 cliente tiene documentos parados desde hace más de un día' when n_parado > 1 then n_parado || ' clientes tienen documentos parados desde hace más de un día'
                   else 'Hay entradas de documentos que no se están mirando' end,
    'texto', concat_ws(chr(10) || chr(10),
      'NO SE ESTÁ MIRANDO' || chr(10) || v_entradas,
      'CLIENTES ACTIVOS A LOS QUE LES FALTA ALGO (' || n_falta || ')' || chr(10) || v_falta || case when n_falta > 40 then chr(10) || 'y ' || (n_falta - 40) || ' más' else '' end,
      'CON ALGO PARADO DESDE HACE MÁS DE UN DÍA (' || n_parado || ')' || chr(10) || v_parado || case when n_parado > 20 then chr(10) || 'y ' || (n_parado - 20) || ' más' else '' end,
      'Están todos, uno a uno y con su porqué, en Clientes › Qué falta por llegar.'));
end $$;
drop function if exists public._conta_drive_activos_sin_carpeta(uuid, integer);
drop function if exists public._conta_drive_activo_mirado(uuid, uuid, text);
drop table if exists public.conta_drive_sin_carpeta;
alter table public.conta_cliente_a_punto drop column if exists antes_de_cegid;
alter table public.conta_drive_conexion drop column if exists carpetas_de_activos;

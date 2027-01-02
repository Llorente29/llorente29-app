-- supabase/migrations/20270102T1500_3lkfl1_rec3_carpeta_desde_el_primer_dia.sql
--
-- cambia: public._conta_recorrido_aviso(uuid) · prueba: supabase/staging/sql/20270102_3lkfl1_rec3_carpeta_prueba.sql
--
-- REC3 · LA CARPETA, DESDE EL PRIMER DÍA (Julio, 02/01/2027: «si está activo, si paga cuota, tiene que tener carpeta»). Hasta ahora la carpeta se creaba al llegar el primer documento,
-- y solo se leía la de las empresas que ya tienen código de Cegid.
--   · carpetas_de_activos: el interruptor de cada despacho. Nace APAGADO: aplicar esto no crea ninguna carpeta ni empieza a leer ninguna.
--   · Encendido: a cada cliente activo sin carpeta, conta-drive-guardar se la busca o se la crea, unas pocas por pasada; y la de su empresa se lee aunque no esté en Cegid.
--   · Si puede que ya la tenga con otro nombre, no se crea otra: se apunta, sale en el aviso de cada mañana y se vuelve a mirar al día siguiente.
-- AÑADE dos columnas con su valor por defecto, una tabla, tres funciones y un reloj cada diez minutos. CAMBIA el aviso de REC2. No toca conta_clientes_a_punto, que sigue preparando a
-- las que tienen Cegid. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20270102T1500_3lkfl1_rec3_carpeta_desde_el_primer_dia.down.sql

set local lock_timeout = '5s';

-- La de antes, guardada para la vuelta atrás.
select public._respaldar_funcion('public._conta_recorrido_aviso(uuid)', '20270102T1500_3lkfl1_rec3_carpeta_desde_el_primer_dia');

alter table public.conta_drive_conexion add column if not exists carpetas_de_activos boolean not null default false;
comment on column public.conta_drive_conexion.carpetas_de_activos is 'REC3 · Con esto encendido, todo cliente activo tiene su carpeta creada y leída sin esperar a su primer documento ni a estar en Cegid.';
alter table public.conta_cliente_a_punto add column if not exists antes_de_cegid boolean not null default false;
comment on column public.conta_cliente_a_punto.antes_de_cegid is 'REC3 · Entró por ser cliente activo, aún sin código de Cegid. Al tenerlo, se quita y la prepara conta_clientes_a_punto, como a cualquier otra.';

create table if not exists public.conta_drive_sin_carpeta (
  account_id uuid not null references public.accounts(id) on delete cascade,
  party_id uuid not null references public.party(id) on delete cascade,
  texto text not null,
  mirado_en timestamptz not null default now(),
  primary key (account_id, party_id)
);
comment on table public.conta_drive_sin_carpeta is 'REC3 · Clientes activos a los que no se les ha podido poner carpeta, y por qué. Se vuelve a mirar al día siguiente; al tenerla, se borra.';
alter table public.conta_drive_sin_carpeta enable row level security;
revoke all on public.conta_drive_sin_carpeta from public, anon, authenticated;
grant all on public.conta_drive_sin_carpeta to service_role;

-- A quién le toca ahora. Ni quien ya la tiene, ni quien tiene una en lectura (sería la segunda), ni a quien se le ha mirado hace menos de un día.
create or replace function public._conta_drive_activos_sin_carpeta(p_cuenta uuid, p_limite integer default 8) returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.id
    from public.conta_drive_conexion x
    join public.conta_crm_cliente_estado s on s.account_id = x.account_id and s.estado = 'activo'
    join public.party p on p.id = s.party_id and p.account_id = x.account_id and p.archived_at is null
    left join public.conta_drive_sin_carpeta m on m.account_id = x.account_id and m.party_id = p.id
   where x.account_id = p_cuenta and x.carpetas_de_activos and x.activa and x.estado = 'conectada'
     and (m.mirado_en is null or m.mirado_en < now() - interval '20 hours')
     and not exists (select 1 from public.conta_drive_cliente k where k.account_id = x.account_id and k.party_id = p.id)
     and not exists (select 1 from public.conta_despacho_empresa d join public.conta_drive_carpeta c on c.company_id = d.company_id and c.activa where d.account_id = x.account_id and d.party_id = p.id)
   order by m.mirado_en nulls first, p.created_at, p.id
   limit greatest(1, least(coalesce(p_limite, 8), 50))
$$;

-- Cómo ha ido: con texto, no se ha podido y por qué; sin texto, ya la tiene y se busca para leerla en la pasada siguiente, sin esperar al día de después.
create or replace function public._conta_drive_activo_mirado(p_cuenta uuid, p_party uuid, p_texto text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if nullif(btrim(p_texto), '') is not null then
    insert into public.conta_drive_sin_carpeta (account_id, party_id, texto) values (p_cuenta, p_party, left(p_texto, 300))
    on conflict (account_id, party_id) do update set texto = excluded.texto, mirado_en = now();
    return;
  end if;
  delete from public.conta_drive_sin_carpeta where account_id = p_cuenta and party_id = p_party;
  update public.conta_cliente_a_punto a set drive_mirado_en = null
   where a.account_id = p_cuenta and a.drive in ('por_buscar', 'sin_carpeta', 'dudosa')
     and exists (select 1 from public.conta_despacho_empresa d where d.account_id = p_cuenta and d.party_id = p_party and d.company_id = a.company_id);
end $$;

-- Las empresas de los clientes activos, esté o no cada una en Cegid: su carpeta se busca y se lee desde el primer día. Solo con el interruptor del despacho encendido.
-- Cuando una ya tiene su código de Cegid, se quita de aquí y conta_clientes_a_punto la prepara entera en su siguiente vuelta. Su carpeta en lectura no se toca.
create or replace function public._conta_activos_a_punto(p_limite integer default 50) returns integer
language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if not pg_try_advisory_xact_lock(hashtext('conta_clientes_a_punto')) then return 0; end if;
  delete from public.conta_cliente_a_punto a using public.conta_erp10_salida_empresa z
   where a.antes_de_cegid and z.company_id = a.company_id and nullif(btrim(z.codigo_erp10), '') is not null and not coalesce(z.es_pruebas, false);
  insert into public.conta_cliente_a_punto (company_id, account_id, solas, drive, drive_mirado_en, antes_de_cegid)
  select c.id, c.account_id, 'no_toca', case when t.tiene then 'a_mano' else 'por_buscar' end, case when t.tiene then now() end, true
    from public.conta_drive_conexion x
    join public.conta_crm_cliente_estado s on s.account_id = x.account_id and s.estado = 'activo'
    join public.party p on p.id = s.party_id and p.archived_at is null
    join public.conta_despacho_empresa d on d.account_id = x.account_id and d.party_id = p.id
    join public.company c on c.id = d.company_id and c.account_id = x.account_id and c.is_active
    cross join lateral (select exists (select 1 from public.conta_drive_carpeta k where k.company_id = c.id) as tiene) t
   where x.carpetas_de_activos and public.cuenta_puede_salir(x.account_id)
     and not exists (select 1 from public.conta_cliente_a_punto a where a.company_id = c.id)
     and not exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = c.id and (coalesce(z.es_pruebas, false) or nullif(btrim(z.codigo_erp10), '') is not null))
   limit greatest(1, least(coalesce(p_limite, 50), 500))
  on conflict (company_id) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- El aviso, con el porqué al lado de quien no tiene carpeta. Lo demás, igual que en REC2.
create or replace function public._conta_recorrido_aviso(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_falta text; v_parado text; v_entradas text; n_falta int; n_parado int;
begin
  with f as (
    select o.nombre, o.falta, case when 'carpeta' = any(o.falta) then s.texto end as pega, row_number() over (order by cardinality(o.falta) desc, o.nombre, o.party_id) as orden, count(*) over () as n
      from public._conta_recorrido_obligados(p_cuenta) o left join public.conta_drive_sin_carpeta s on s.account_id = p_cuenta and s.party_id = o.party_id where cardinality(o.falta) > 0)
  select coalesce(max(f.n), 0), string_agg('· ' || f.nombre || ': ' || (select string_agg(case x when 'empresa' then 'empresa en Sumied' when 'carpeta' then 'carpeta en lectura' else 'Cegid' end, ', ') from unnest(f.falta) x) || coalesce('. ' || f.pega, ''), chr(10) order by f.orden)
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

revoke all on function public._conta_drive_activos_sin_carpeta(uuid, integer), public._conta_drive_activo_mirado(uuid, uuid, text), public._conta_activos_a_punto(integer) from public, anon, authenticated;
grant execute on function public._conta_drive_activos_sin_carpeta(uuid, integer), public._conta_drive_activo_mirado(uuid, uuid, text), public._conta_activos_a_punto(integer) to service_role;

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-activos-a-punto') then perform cron.unschedule('conta-activos-a-punto'); end if;
    perform cron.schedule('conta-activos-a-punto', '8-58/10 * * * *', $cron$select public._conta_activos_a_punto()$cron$);
  end if;
end $$;

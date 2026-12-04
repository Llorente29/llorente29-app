-- supabase/migrations/20261209T2300_a21e_traer_lo_nuevo.sql
-- cambia: public.conta_traer_lo_nuevo_conocidos(uuid,date,date) · prueba: supabase/staging/sql/20261209_a21e_traer_lo_nuevo_prueba.sql
-- cambia: public.conta_traer_lo_nuevo(uuid,date,date,jsonb,text) · prueba: supabase/staging/sql/20261209_a21e_traer_lo_nuevo_prueba.sql
--
-- A21e · «Traer lo nuevo de ERP10» (Julio, 04/12): mientras QBO trabaje en ERP10, ERP10 manda y Sumied tiene que tener
-- exactamente los mismos registros. Lo que QBO mete a mano en ERP10 después del día de inicio (las emitidas 2026/1/2738–2749,
-- las recibidas de la serie 2 del 01/11 al 11/11…) también llega a Sumied. La prueba: el paso 3 de «Salida a ERP10» da 0
-- diferencias.
--
-- «Traer de ERP10» (la carga anual) se para a propósito en el día de inicio y NO cambia. Esto es otra pieza, para lo que va
-- del día de inicio en adelante, documento a documento:
--   · conta_traer_lo_nuevo_conocidos(empresa, desde, hasta): lo que ERP10 tiene y Sumied ya conoce, como «ejercicio|serie|
--     documento» de ERP10: lo que salió de Sumied (conta_erp10_envio en ERP10, con su cobro, y lo que salió con el Excel) y lo
--     ya traído (journal_entry con external_*). La pantalla lee el periodo de ERP10, se salta esto y enseña el resto ANTES de
--     que entre nada.
--   · conta_traer_lo_nuevo(empresa, desde, hasta, datos, quién): lo que se confirma, un trozo cada llamada (cabe en los 8 s).
--     Los datos vienen en la forma de la carga (lib/traer/paraLaBase.ts: el mismo mapeo de cuentas, IVA y retenciones). Mira
--     otra vez lo conocido y se lo salta; crea las cuentas y los terceros que falten como la carga (conta_traer_cargar); mete
--     cada asiento por el embudo de lo traído (_journal_entry_proponer, con su carga y external_*) y sus facturas (recibidas,
--     supplier_invoice; emitidas, customer_invoice, origin «traida»), y lo valida en la misma llamada
--     (_journal_entry_validar), como lo dado por bueno. Cada trozo es su carga (import_run kind «carga», detail.lo_nuevo),
--     que queda «dada_por_buena»: entra entero o no entra nada.
-- Solo añade: dos funciones nuevas. Nada en el camino del pedido. El real lo lanza Julio.
--
-- Vuelta atrás: supabase/vuelta-atras/20261209T2300_a21e_traer_lo_nuevo.down.sql (quita las funciones; lo traído se queda).

-- 1 · Lo que Sumied ya conoce de ERP10 en un periodo ----------------------------------------------------------------------
create or replace function public.conta_traer_lo_nuevo_conocidos(p_company uuid, p_desde date, p_hasta date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_c public.company;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'Faltan las fechas: desde y hasta.' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'inicio', public.conta_dia_de_inicio(p_company),
    -- Lo que salió de Sumied a ERP10: por la conexión (la factura y su cobro) y con el Excel.
    'de_sumied', coalesce((select jsonb_agg(distinct s.k) from (
        select coalesce(e.erp10_ejercicio, to_char(j.entry_date, 'YYYY')) || '|' || btrim(e.erp10_serie) || '|' || e.erp10_documento k
          from public.conta_erp10_envio e left join public.journal_entry j on j.id = e.entry_id
         where e.company_id = p_company and e.account_id = v_c.account_id and e.estado = 'en_erp10' and e.erp10_documento is not null
        union all
        select coalesce(e.erp10_ejercicio, to_char(j.entry_date, 'YYYY')) || '|' || btrim(e.cobro_serie) || '|' || e.cobro_documento
          from public.conta_erp10_envio e left join public.journal_entry j on j.id = e.entry_id
         where e.company_id = p_company and e.account_id = v_c.account_id and e.estado = 'en_erp10' and e.cobro_documento is not null
        union all
        select to_char(j.entry_date, 'YYYY') || '|' || btrim(p.erp10_serie) || '|' || p.erp10_documento
          from public.conta_erp10_salida_partida p join public.journal_entry j on j.id = p.entry_id
         where p.company_id = p_company and p.account_id = v_c.account_id and p.erp10_documento is not null) s), '[]'::jsonb),
    -- Lo ya traído de ERP10 en esas fechas.
    'traidos', coalesce((select jsonb_agg(j.external_year || '|' || j.external_series || '|' || j.external_number)
        from public.journal_entry j
       where j.company_id = p_company and j.account_id = v_c.account_id and j.external_program = 'ERP10'
         and j.entry_date between p_desde and p_hasta), '[]'::jsonb));
end $$;
revoke all on function public.conta_traer_lo_nuevo_conocidos(uuid, date, date) from public, anon;
grant execute on function public.conta_traer_lo_nuevo_conocidos(uuid, date, date) to authenticated, service_role;
comment on function public.conta_traer_lo_nuevo_conocidos(uuid, date, date) is
  'A21e · Lo que ERP10 tiene y Sumied ya conoce entre dos días («ejercicio|serie|documento»): lo salido de Sumied y lo ya traído. Solo lee.';

-- 2 · Traer lo nuevo: un trozo, entero o nada -----------------------------------------------------------------------------
create or replace function public.conta_traer_lo_nuevo(p_company uuid, p_desde date, p_hasta date, p_datos jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cuenta uuid; v_plan text; v_d int; v_inicio date; v_quien text; v_carga uuid;
  v_nombre_prog text := 'ERP10';
  a jsonb; l jsonb; f jsonb; t jsonb; x jsonb;
  v_code text; v_hoja text; v_nombre text; v_cta uuid; v_ex public.company_account; v_link uuid;
  v_sup uuid; v_party uuid; v_nif text; v_tercero jsonb := '{}';
  v_debe numeric; v_haber numeric; v_n int;
  v_nuevos jsonb := '[]'; v_lineas jsonb; v_r jsonb; v_entry uuid; v_ids jsonb := '{}'; v_entradas uuid[] := '{}';
  v_tipo_id uuid; v_ret_id uuid; v_ret_modelo text; v_sin_tipo int := 0;
  v_fac uuid; v_num int; v_serie text; v_v record; v_msg text;
  n_asientos int := 0; n_saltados int := 0; n_rec int := 0; n_emi int := 0; n_cuentas int := 0; n_prov int := 0; n_cli int := 0;
  n_fact_saltadas int := 0; v_debe_total numeric := 0;
  v_mirar jsonb := '[]'; v_creados jsonb := jsonb_build_object('cuentas', '[]'::jsonb, 'proveedores', '[]'::jsonb, 'clientes', '[]'::jsonb);
  v_texto text; v_counts jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.current_user_is_admin_of(v_cuenta) then
    raise exception 'Solo un administrador de la cuenta trae lo nuevo de ERP10.' using errcode = '42501';
  end if;
  v_quien := coalesce(nullif(trim(p_quien_nombre), ''), public.conta_nombre_actor());
  perform pg_advisory_xact_lock(hashtextextended('conta_traer:' || p_company::text, 0));

  -- ── Las paradas ──
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'Faltan las fechas: desde y hasta.' using errcode = '22023';
  end if;
  v_inicio := public.conta_dia_de_inicio(p_company);
  if v_inicio is null then
    raise exception 'Esta empresa no tiene día de inicio en Sumied: lo de antes se trae con «Traer de ERP10».' using errcode = '23514', hint = 'sin_inicio';
  end if;
  if p_desde < v_inicio then
    raise exception 'Lo de antes del % se trae con «Traer de ERP10», no aquí.', to_char(v_inicio, 'DD/MM/YYYY') using errcode = '23514', hint = 'antes_del_inicio';
  end if;
  if coalesce((p_datos->>'version')::int, 0) <> 1 or jsonb_typeof(p_datos->'asientos') is distinct from 'array' then
    raise exception 'Lo leído de ERP10 no viene en la forma que espero: vuelve a leerlo.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_datos->'asientos') = 0 then
    raise exception 'No hay nada que traer.' using errcode = '23514', hint = 'nada';
  end if;
  if jsonb_array_length(p_datos->'asientos') > 40 then
    raise exception 'Demasiados asientos de una vez (%): como mucho 40 por llamada.', jsonb_array_length(p_datos->'asientos') using errcode = '22023';
  end if;
  select case p.chart_kind when 'normal' then 'general' else 'pymes' end, p.account_digits into v_plan, v_d
    from public.company_tax_profile p where p.company_id = p_company;
  if v_plan is null then raise exception 'La empresa no tiene plan contable elegido.' using errcode = '23514'; end if;

  -- Cada asiento, de su periodo y cuadrado (como la carga).
  for a in select * from jsonb_array_elements(p_datos->'asientos') loop
    if (a->>'fecha')::date not between p_desde and p_hasta then
      raise exception 'El asiento % del % no es del periodo que se trae (% a %): no se ha traído nada.', coalesce(nullif(a->>'documento', ''), a->>'clave'),
        to_char((a->>'fecha')::date, 'DD/MM/YYYY'), to_char(p_desde, 'DD/MM/YYYY'), to_char(p_hasta, 'DD/MM/YYYY') using errcode = '23514', hint = 'fuera';
    end if;
    select coalesce(sum((y->>'debe')::numeric), 0), coalesce(sum((y->>'haber')::numeric), 0), count(*) into v_debe, v_haber, v_n
      from jsonb_array_elements(a->'apuntes') y;
    if v_debe <> v_haber or v_n < 2 then
      raise exception 'El asiento %/% del % de ERP10 no cuadra (% al debe y % al haber): no se ha traído nada.', a->>'serie', coalesce(nullif(a->>'documento', ''), a->>'clave'),
        to_char((a->>'fecha')::date, 'DD/MM/YYYY'), public._conta_traer_euros(v_debe), public._conta_traer_euros(v_haber) using errcode = '23514', hint = 'no_cuadra';
    end if;
    if exists (select 1 from jsonb_array_elements(a->'apuntes') y where nullif(trim(coalesce(y->>'cuenta', '')), '') is null
                 and (coalesce(nullif(y->>'debe', '')::numeric, 0) <> 0 or coalesce(nullif(y->>'haber', '')::numeric, 0) <> 0)) then
      raise exception 'El asiento %/% del % de ERP10 lleva una línea con importe y sin cuenta: no se ha traído nada.', a->>'serie',
        coalesce(nullif(a->>'documento', ''), a->>'clave'), to_char((a->>'fecha')::date, 'DD/MM/YYYY') using errcode = '23514', hint = 'sin_cuenta';
    end if;
  end loop;

  -- ── Lo que Sumied ya conoce (salió de Sumied o ya está traído) se salta. Si no queda nada, no se toca nada ──
  for a in select * from jsonb_array_elements(p_datos->'asientos') loop
    if exists (select 1 from public.journal_entry j where j.company_id = p_company and j.external_program = v_nombre_prog
                 and j.external_year = left(a->>'fecha', 4) and j.external_series = a->>'serie'
                 and j.external_number = coalesce(nullif(a->>'documento', ''), a->>'clave'))
       or exists (select 1 from public.conta_erp10_envio e left join public.journal_entry j on j.id = e.entry_id
                   where e.company_id = p_company and e.estado = 'en_erp10'
                     and coalesce(e.erp10_ejercicio, to_char(j.entry_date, 'YYYY')) = left(a->>'fecha', 4)
                     and ((btrim(e.erp10_serie) = btrim(a->>'serie') and e.erp10_documento::text = a->>'documento')
                          or (btrim(e.cobro_serie) = btrim(a->>'serie') and e.cobro_documento::text = a->>'documento')))
       or exists (select 1 from public.conta_erp10_salida_partida p join public.journal_entry j on j.id = p.entry_id
                   where p.company_id = p_company and to_char(j.entry_date, 'YYYY') = left(a->>'fecha', 4)
                     and btrim(p.erp10_serie) = btrim(a->>'serie') and p.erp10_documento::text = a->>'documento') then
      n_saltados := n_saltados + 1;
    else
      v_nuevos := v_nuevos || a;
    end if;
  end loop;
  if jsonb_array_length(v_nuevos) = 0 then
    return jsonb_build_object('carga', null, 'asientos', 0, 'saltados', n_saltados, 'emitidas', 0, 'recibidas', 0, 'cuentas_nuevas', 0,
      'proveedores_nuevos', 0, 'clientes_nuevos', 0, 'mirar', '[]'::jsonb, 'texto', 'No ha entrado nada: ya estaba todo en Sumied.');
  end if;

  -- ── La carga de este trozo (lo traído solo entra con su carga: N06a) ──
  insert into public.import_run (account_id, company_id, program, kind, period_from, period_to, status, finished_at, created_by, created_by_name, detail)
  values (v_cuenta, p_company, 'erp10', 'carga', p_desde, p_hasta, 'cargando', now(), auth.uid(), v_quien, jsonb_build_object('lo_nuevo', true))
  returning id into v_carga;

  -- ── Las subcuentas que faltan (las mismas reglas que conta_traer_cargar) ──
  for x in select * from jsonb_array_elements(coalesce(p_datos->'cuentas', '[]')) loop
    v_code := trim(x->>'codigo'); v_nombre := nullif(trim(x->>'nombre'), '');
    select * into v_ex from public.company_account where company_id = p_company and code = v_code;
    continue when v_ex.id is not null;
    if v_code !~ ('^[0-9]{' || v_d || '}$') then
      raise exception 'La cuenta % de ERP10 no tiene % dígitos: no se ha traído nada.', v_code, v_d using errcode = '23514', hint = 'cuenta';
    end if;
    select p.code into v_hoja from public.pgc_account p
     where p.plan = v_plan and p.is_leaf and p.valid_to is null and v_code like p.code || '%' order by length(p.code) desc limit 1;
    if v_hoja is null then
      raise exception 'La cuenta % de ERP10 no cuelga de ninguna cuenta del plan contable: no se ha traído nada.', v_code using errcode = '23514', hint = 'cuenta';
    end if;
    if v_code = rpad(v_hoja, v_d, '0') then
      insert into public.company_account (account_id, company_id, plan, code, template_code, name, plain_name, kind, source, created_by_name, name_source, import_run_id)
      select v_cuenta, p_company, v_plan, v_code, p.code, p.name, p.plain_name, 'template', 'serie', v_nombre_prog || ' (traída)', v_nombre, v_carga
        from public.pgc_account p where p.plan = v_plan and p.code = v_hoja and p.valid_to is null
      returning id into v_cta;
    elsif v_nombre is null then
      insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name, name_pending, import_run_id)
      select v_cuenta, p_company, v_plan, v_code, v_hoja, p.name, 'own', 'migrated', v_nombre_prog || ' (traída)', true, v_carga
        from public.pgc_account p where p.plan = v_plan and p.code = v_hoja and p.valid_to is null
      returning id into v_cta;
    else
      insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name, name_source, import_run_id)
      values (v_cuenta, p_company, v_plan, v_code, v_hoja, v_nombre, 'own', 'migrated', v_nombre_prog || ' (traída)', v_nombre, v_carga)
      returning id into v_cta;
    end if;
    v_creados := jsonb_set(v_creados, '{cuentas}', (v_creados->'cuentas') || to_jsonb(v_code));
    n_cuentas := n_cuentas + 1;
  end loop;
  select min(y->>'cuenta') into v_code from jsonb_array_elements(v_nuevos) a2, jsonb_array_elements(a2->'apuntes') y
   where nullif(trim(coalesce(y->>'cuenta', '')), '') is not null
     and not exists (select 1 from public.company_account c where c.company_id = p_company and c.code = y->>'cuenta');
  if v_code is not null then
    raise exception 'ERP10 usa la cuenta %, que no está en Sumied ni se puede crear: no se ha traído nada.', v_code using errcode = '23514', hint = 'cuenta';
  end if;

  -- ── Los terceros: el que ya tiene su cuenta enlazada se queda; si no, como la carga (por NIF, o nuevo, y enlazado) ──
  for t in select * from jsonb_array_elements(coalesce(p_datos->'terceros', '[]')) loop
    v_code := t->>'codigo'; v_nif := nullif(public.party_nif(t->>'nif'), ''); v_sup := null; v_party := null; v_link := null;
    v_nombre := coalesce(nullif(trim(t->>'nombre'), ''), nullif(trim(t->>'nombreComercial'), ''), v_code);
    select id into v_cta from public.company_account where company_id = p_company and code = v_code;
    continue when v_cta is null;
    if t->>'clase' = 'proveedor' then
      select k.entity_id::uuid into v_sup from public.company_account_link k
       where k.company_id = p_company and k.company_account_id = v_cta and k.entity = 'supplier' and k.role = 'principal' limit 1;
      if v_sup is null and v_nif is not null then
        select s.id into v_sup from public.supplier s where s.account_id = v_cuenta and public.party_nif(s.tax_id) = v_nif and s.archived_at is null
         order by s.created_at limit 1;
      end if;
      if v_sup is null then
        insert into public.supplier (account_id, name, legal_name, tax_id, created_by_name, import_run_id)
        values (v_cuenta, coalesce(nullif(trim(t->>'nombreComercial'), ''), v_nombre), v_nombre, t->>'nif', v_nombre_prog || ' (traído)', v_carga)
        returning id into v_sup;
        v_creados := jsonb_set(v_creados, '{proveedores}', (v_creados->'proveedores') || to_jsonb(v_sup));
        n_prov := n_prov + 1;
      end if;
      select party_id into v_party from public.party_role where account_id = v_cuenta and role = 'supplier' and supplier_id = v_sup;
      if not exists (select 1 from public.company_account_link k where k.company_id = p_company and k.company_account_id = v_cta and k.entity_id = v_sup::text) then
        if public._conta_traer_ocupada(v_cta, 'supplier', v_sup) is not null then
          v_mirar := v_mirar || jsonb_build_object('que', 'tercero', 'cuenta', v_code, 'frase',
            format('La cuenta %s ya es de %s en Sumied: %s se ha traído sin enlazarla.', v_code, public._conta_traer_ocupada(v_cta, 'supplier', v_sup), v_nombre));
        else
          insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
          values (v_cuenta, p_company, v_cta, 'supplier', v_sup::text, 'principal', 'migrated') on conflict do nothing;
        end if;
      end if;
    else
      select k.entity_id::uuid into v_party from public.company_account_link k
       where k.company_id = p_company and k.company_account_id = v_cta and k.entity = 'customer' and k.role = 'principal' limit 1;
      if v_party is null and v_nif is not null then
        select p.id into v_party from public.party p where p.account_id = v_cuenta and p.tax_id = v_nif;
      end if;
      if v_party is null then
        insert into public.party (account_id, name, tax_id, source, created_by_name, import_run_id)
        values (v_cuenta, v_nombre, v_nif, 'migrated', v_nombre_prog || ' (traído)', v_carga) returning id into v_party;
        v_creados := jsonb_set(v_creados, '{clientes}', (v_creados->'clientes') || to_jsonb(v_party));
        n_cli := n_cli + 1;
      end if;
      if not exists (select 1 from public.party_role where party_id = v_party and role = 'customer') then
        insert into public.party_role (account_id, party_id, role) values (v_cuenta, v_party, 'customer');
      end if;
      if not exists (select 1 from public.customer_fiscal where party_id = v_party) then
        insert into public.customer_fiscal (party_id, account_id) values (v_party, v_cuenta);
      end if;
      if not exists (select 1 from public.company_account_link k where k.company_id = p_company and k.company_account_id = v_cta and k.entity_id = v_party::text) then
        if public._conta_traer_ocupada(v_cta, 'customer', v_party) is not null then
          v_mirar := v_mirar || jsonb_build_object('que', 'tercero', 'cuenta', v_code, 'frase',
            format('La cuenta %s ya es de %s en Sumied: %s se ha traído sin enlazarla.', v_code, public._conta_traer_ocupada(v_cta, 'customer', v_party), v_nombre));
        else
          insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
          values (v_cuenta, p_company, v_cta, 'customer', v_party::text, 'principal', 'migrated') on conflict do nothing;
        end if;
      end if;
    end if;
    v_tercero := v_tercero || jsonb_build_object(v_code, jsonb_build_object('party', v_party, 'supplier', v_sup, 'nif', v_nif));
  end loop;

  -- ── Los asientos nuevos, por el embudo de lo traído (como _conta_traer_seguir) ──
  for a in select * from jsonb_array_elements(v_nuevos) loop
    v_lineas := '[]';
    for l in select * from jsonb_array_elements(a->'apuntes') loop
      continue when nullif(trim(coalesce(l->>'cuenta', '')), '') is null;   -- X14o · sin cuenta y a 0: no lleva nada
      x := jsonb_build_object('cuenta', l->>'cuenta', 'debe', (l->>'debe')::numeric / 100, 'haber', (l->>'haber')::numeric / 100,
                              'concepto', nullif(l->>'concepto', ''), 'comun', true, 'tercero_id', v_tercero->(l->>'cuenta')->>'party',
                              'cero', coalesce(nullif(l->>'debe', '')::numeric, 0) = 0 and coalesce(nullif(l->>'haber', '')::numeric, 0) = 0);
      if l ? 'iva' then
        select r.id into v_tipo_id from public.tax_rate r
         where r.rate = (l->'iva'->>'tipo')::numeric and r.treatment = 'taxed' and r.valid_to is null and r.name like 'IVA%' limit 1;
        if v_tipo_id is not null then
          x := x || jsonb_build_object('iva', jsonb_build_object('tipo_id', v_tipo_id, 'base', (l->'iva'->>'base')::numeric / 100,
                     'libro', l->'iva'->>'libro', 'deducible', case when l->'iva'->>'libro' = 'received' then 'yes' end, 'facturas', 1));
        else
          v_sin_tipo := v_sin_tipo + 1;
        end if;
      elsif l ? 'retencion' then
        select r.id, r.filed_in into v_ret_id, v_ret_modelo from public.withholding_rate r
         where r.is_system and r.valid_to is null and r.rate = (l->'retencion'->>'tipo')::numeric
           and (r.rate <> 19 or (r.code = 'alquiler' and exists (select 1 from jsonb_array_elements(a->'apuntes') z where z->>'cuenta' like '621%')))
           and r.code <> 'trabajo'
         order by r.sort_order limit 1;
        if v_ret_id is not null then
          x := x || jsonb_build_object('retencion', jsonb_build_object('tipo_id', v_ret_id, 'base', (l->'retencion'->>'base')::numeric / 100, 'modelo', v_ret_modelo));
        else
          v_sin_tipo := v_sin_tipo + 1;
        end if;
      elsif l ? 'sinTipo' then
        v_sin_tipo := v_sin_tipo + 1;
      end if;
      v_lineas := v_lineas || x;
      v_debe_total := v_debe_total + coalesce((l->>'debe')::numeric, 0);
    end loop;
    v_r := public._journal_entry_proponer(p_company,
      jsonb_build_object('source_type', 'migrated', 'fecha', a->>'fecha', 'series', 8,
        'concepto', coalesce(nullif(trim(a->>'concepto'), ''), 'Asiento ' || coalesce(nullif(a->>'documento', ''), a->>'clave') || ' de ' || v_nombre_prog),
        'documento', nullif(a->>'documento', ''),
        'externo', jsonb_build_object('programa', v_nombre_prog, 'ejercicio', left(a->>'fecha', 4), 'serie', a->>'serie',
                                      'numero', coalesce(nullif(a->>'documento', ''), a->>'clave')),
        'carga', v_carga),
      v_lineas, '{}'::jsonb, v_nombre_prog || ' (traído)', auth.uid());
    v_ids := v_ids || jsonb_build_object((a->>'clave') || '|' || (a->>'fecha'), v_r->>'id');
    v_entradas := v_entradas || (v_r->>'id')::uuid;
    n_asientos := n_asientos + 1;
  end loop;

  -- ── Sus facturas: solo las de un asiento que acaba de entrar ──
  for f in select * from jsonb_array_elements(coalesce(p_datos->'facturas', '[]')) loop
    v_entry := nullif(v_ids->>(f->>'asiento'), '')::uuid;
    if v_entry is null then n_fact_saltadas := n_fact_saltadas + 1; continue; end if;
    v_nif := nullif(public.party_nif(f->>'nif'), '');
    if f->>'libro' = 'recibidas' then
      v_sup := null;
      select (v->>'supplier')::uuid into v_sup from jsonb_each(v_tercero) e2(k, v) where v->>'supplier' is not null and v->>'nif' = v_nif limit 1;
      if v_sup is null and v_nif is not null then
        select s.id into v_sup from public.supplier s where s.account_id = v_cuenta and public.party_nif(s.tax_id) = v_nif and s.archived_at is null
         order by s.created_at limit 1;
      end if;
      if v_sup is null then
        insert into public.supplier (account_id, name, legal_name, tax_id, created_by_name, import_run_id)
        values (v_cuenta, f->>'nombre', f->>'nombre', f->>'nif', v_nombre_prog || ' (traído)', v_carga) returning id into v_sup;
        v_creados := jsonb_set(v_creados, '{proveedores}', (v_creados->'proveedores') || to_jsonb(v_sup));
        n_prov := n_prov + 1;
      end if;
      if exists (select 1 from public.supplier_invoice i where i.account_id = v_cuenta and i.supplier_id = v_sup
                   and public.conta_clave_numero(i.invoice_number) = public.conta_clave_numero(f->>'numero')
                   and round(i.grand_total * 100) = (f->>'total')::numeric and i.status not in ('anulada', 'descartada')) then
        v_mirar := v_mirar || jsonb_build_object('que', 'factura', 'frase',
          format('La factura %s de %s ya estaba en Sumied: su asiento ha entrado, la factura no se ha traído otra vez.', f->>'numero', f->>'nombre'));
        continue;
      end if;
      v_ret_id := null;
      if coalesce((f->'retencion'->>'importe')::numeric, 0) <> 0 then
        select r.id into v_ret_id from public.withholding_rate r
         where r.is_system and r.valid_to is null and r.code <> 'trabajo' and r.rate = (f->'retencion'->>'tipo')::numeric
           and (r.rate <> 19 or (r.code = 'alquiler' and exists (select 1 from public.journal_line jl join public.company_account ca on ca.id = jl.company_account_id
                                                                 where jl.entry_id = v_entry and ca.code like '621%')))
         order by r.sort_order limit 1;
        if v_ret_id is null then
          v_mirar := v_mirar || jsonb_build_object('que', 'factura', 'frase',
            format('La factura %s de %s lleva una retención de %s que no sé de qué tipo es: se ha traído sin ella.',
                   f->>'numero', f->>'nombre', public._conta_traer_euros((f->'retencion'->>'importe')::numeric)));
        end if;
      end if;
      insert into public.supplier_invoice (account_id, company_id, supplier_id, invoice_number, invoice_date, status, source,
                                           tax_base_total, tax_total, grand_total, withholding_rate_id, withholding_amount, withholding_base, journal_entry_id,
                                           needs_review, created_by, created_by_name, approved_at, approved_by, approved_by_name,
                                           issuer_name, issuer_tax_id, import_run_id, import_mark, import_pending)
      values (v_cuenta, p_company, v_sup, f->>'numero', (f->>'fecha')::date,
              case when (f->>'pendiente')::numeric = 0 then 'pagada' else 'aprobada' end, 'traida',
              (f->>'base')::numeric / 100, (f->>'cuota')::numeric / 100, (f->>'total')::numeric / 100,
              v_ret_id, case when v_ret_id is not null then (f->'retencion'->>'importe')::numeric / 100 end,
              case when v_ret_id is not null then (f->>'base')::numeric / 100 end,
              v_entry, false, auth.uid(), v_nombre_prog || ' (traída)', now(), auth.uid(), v_nombre_prog || ' (traída)',
              f->>'nombre', f->>'nif', v_carga, null, (f->>'pendiente')::numeric / 100)
      returning id into v_fac;
      insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount)
      select v_cuenta, v_fac, coalesce((z->>'tipo')::numeric, 0), (z->>'base')::numeric / 100, (z->>'cuota')::numeric / 100
        from jsonb_array_elements(coalesce(f->'tramos', '[]')) z;
      n_rec := n_rec + 1;
    else
      v_party := null;
      select (v->>'party')::uuid into v_party from jsonb_each(v_tercero) e2(k, v) where v->>'supplier' is null and v->>'nif' = v_nif limit 1;
      if v_party is null and v_nif is not null then
        select p.id into v_party from public.party p where p.account_id = v_cuenta and p.tax_id = v_nif;
      end if;
      v_serie := upper(regexp_replace(coalesce(nullif(f->>'serie', ''), 'erp10'), '[^A-Za-z0-9-]', '', 'g'));
      if v_serie !~ '^[A-Z0-9][A-Z0-9-]{0,9}$' then v_serie := 'ERP10'; end if;
      v_num := case when coalesce(f->>'numeroSolo', '') ~ '^[0-9]{1,9}$' then (f->>'numeroSolo')::int
                    when f->>'numero' ~ '[0-9]{1,9}$' then substring(f->>'numero' from '([0-9]{1,9})$')::int end;
      if v_num is null or v_num = 0 or exists (select 1 from public.customer_invoice c where c.company_id = p_company and c.series_code = v_serie
                                                  and c.fiscal_year = left(f->>'fecha', 4)::int and c.number = v_num) then
        v_mirar := v_mirar || jsonb_build_object('que', 'factura', 'frase', case when v_num is null or v_num = 0
          then format('La factura emitida %s no tiene un número que Sumied pueda guardar: su asiento ha entrado, la factura no.', f->>'numero')
          else format('Ya hay en Sumied una factura emitida %s del %s: su asiento ha entrado, la %s de ERP10 no se ha traído otra vez.', v_serie || '-' || v_num, left(f->>'fecha', 4), f->>'numero') end);
        continue;
      end if;
      insert into public.customer_invoice (account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date,
                                           party_id, customer, base, tax, withholding_amount, total, entry_id, created_by, created_by_name,
                                           issued_at, issued_by_name, import_run_id, import_mark, import_pending, import_repeated)
      values (v_cuenta, p_company, 'emitida', 'factura', 'traida', v_serie, left(f->>'fecha', 4)::int, v_num,
              f->>'numero', (f->>'fecha')::date, v_party, jsonb_build_object('nombre', f->>'nombre', 'nif', f->>'nif'),
              (f->>'base')::numeric / 100, (f->>'cuota')::numeric / 100, coalesce((f->'retencion'->>'importe')::numeric, 0) / 100,
              (f->>'total')::numeric / 100, v_entry, auth.uid(), v_nombre_prog || ' (traída)', now(), v_nombre_prog || ' (traída)',
              v_carga, null, (f->>'pendiente')::numeric / 100, false);
      n_emi := n_emi + 1;
    end if;
  end loop;

  -- ── Validados, como lo dado por bueno: en orden de fecha y de número de ERP10 ──
  update public.import_run set status = 'dada_por_buena' where id = v_carga;
  for v_v in select j.id, j.entry_date, j.external_series, j.external_number from public.journal_entry j
            where j.id = any(v_entradas)
            order by j.entry_date, j.external_series, nullif(regexp_replace(j.external_number, '[^0-9]', '', 'g'), '')::bigint, j.external_number, j.id loop
    begin
      perform public._journal_entry_validar(v_v.id, v_quien);
    exception when others then
      get stacked diagnostics v_msg = message_text;
      raise exception 'No se ha traído nada: el asiento %/% de ERP10, del %, no se puede validar. %', v_v.external_series, v_v.external_number,
        to_char(v_v.entry_date, 'DD/MM/YYYY'), v_msg using errcode = '23514', hint = 'asiento';
    end;
  end loop;

  -- ── Lo que se cuenta y lo que se dice ──
  v_counts := jsonb_build_object('asientos', n_asientos, 'saltados', n_saltados, 'facturas_emitidas', n_emi, 'facturas_recibidas', n_rec,
    'facturas_saltadas', n_fact_saltadas, 'cuentas_nuevas', n_cuentas, 'proveedores_nuevos', n_prov, 'clientes_nuevos', n_cli,
    'sin_tipo', v_sin_tipo, 'debe', v_debe_total / 100, 'mirar', jsonb_array_length(v_mirar));
  v_texto := case when n_asientos = 0 then 'No ha entrado nada: ya estaba todo en Sumied.'
    else format('Traído de ERP10 y validado: %s', public._conta_traer_cuantos(n_asientos, 'asiento', 'asientos'))
      || case when n_emi + n_rec > 0 then format(', con %s y %s', public._conta_traer_cuantos(n_emi, 'factura emitida', 'facturas emitidas'),
                                                  public._conta_traer_cuantos(n_rec, 'recibida', 'recibidas')) else '' end || '.' end
    || case when n_cuentas + n_prov + n_cli > 0 then format(' Nuevos en Sumied: %s, %s y %s.', public._conta_traer_cuantos(n_cuentas, 'cuenta', 'cuentas'),
              public._conta_traer_cuantos(n_prov, 'proveedor', 'proveedores'), public._conta_traer_cuantos(n_cli, 'cliente', 'clientes')) else '' end
    || case when n_saltados > 0 then format(' %s ya %s en Sumied: no se ha traído otra vez.', public._conta_traer_cuantos(n_saltados, 'asiento', 'asientos'),
              case when n_saltados = 1 then 'estaba' else 'estaban' end) else '' end;
  update public.import_run set counts = v_counts,
         detail = jsonb_build_object('lo_nuevo', true, 'texto', v_texto, 'mirar', v_mirar, 'creados', v_creados,
                                     'dada', jsonb_build_object('por', v_quien, 'el', now(), 'asientos', n_asientos, 'emitidas', n_emi, 'texto', v_texto))
   where id = v_carga;
  return jsonb_build_object('carga', v_carga, 'asientos', n_asientos, 'saltados', n_saltados, 'emitidas', n_emi, 'recibidas', n_rec,
    'cuentas_nuevas', n_cuentas, 'proveedores_nuevos', n_prov, 'clientes_nuevos', n_cli, 'mirar', v_mirar, 'texto', v_texto);
end $$;
revoke all on function public.conta_traer_lo_nuevo(uuid, date, date, jsonb, text) from public, anon;
grant execute on function public.conta_traer_lo_nuevo(uuid, date, date, jsonb, text) to authenticated, service_role;
comment on function public.conta_traer_lo_nuevo(uuid, date, date, jsonb, text) is
  'A21e · Traer lo nuevo de ERP10 (desde el día de inicio): un trozo de asientos con sus facturas, saltándose lo conocido; entra validado, entero o nada.';

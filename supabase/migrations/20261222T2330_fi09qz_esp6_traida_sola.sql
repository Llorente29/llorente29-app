-- supabase/migrations/20261222T2330_fi09qz_esp6_traida_sola.sql
-- cambia: public.conta_traer_lo_nuevo_conocidos(uuid,date,date) · prueba: supabase/staging/sql/20261222_fi09qz_esp6_traida_sola_prueba.sql
-- cambia: public.conta_traer_lo_nuevo(uuid,date,date,jsonb,text) · prueba: supabase/staging/sql/20261222_fi09qz_esp6_traida_sola_prueba.sql
--
-- ESP6 (Julio, 22/12: «CEGID y SUMIED tienen que tener los mismos datos constantemente») · Lo que se mete a mano en ERP10 entra SOLO en
-- Sumied, sin que nadie pulse «Traer lo nuevo de ERP10». Primero QBO; se enciende por empresa y nace apagado.
--
-- Cada diez minutos la función conta-erp10-traer-sola pregunta a ERP10 cuántas líneas tiene cada mes. Si un mes no ha cambiado, no lee nada
-- más; si ha cambiado (o hace un día que no se lee entero), lee sus asientos y mira cuáles no conoce Sumied. SOLO LEE de ERP10.
--
-- Contra los duplicados, que es lo que más daño hace:
--   · un documento nuevo tiene que verse en dos lecturas separadas al menos ocho minutos, y nada entra mientras Sumied está mandando a
--     ERP10: así no se toma por ajeno lo que acaba de salir de aquí;
--   · antes de meterlo se busca en Sumied algo que se le parezca (_conta_erp10_parecido). Si lo hay, no entra: se queda apartado, con su porqué;
--   · entra de uno en uno, entero o nada, por el mismo camino que el botón. Si su factura ya estaba o su fecha se movería, no entra.
-- Lo apartado sale en Ajustes › Salida a ERP10, en el paso 3 de «Salida a ERP10» y en un correo, con su importe. El botón sigue para meterlo a mano.
--
-- AÑADE tres tablas, sus funciones y dos crons. A una factura traída que tenía algo pendiente le baja lo pendiente cuando entra su pago (_conta_traida_sola_casar). CAMBIA, con su respaldo, las dos funciones del botón: su cuerpo pasa a dos funciones de dentro
-- (_conta_traer_lo_nuevo y _conta_traer_lo_nuevo_conocidos), que usa también la traída sola; el botón hace lo mismo que hacía.
-- No escribe en filas que ya existan. Nada en el camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261222T2330_fi09qz_esp6_traida_sola.down.sql (lo ya traído se queda).

-- ── 1 · El botón: el cuerpo, a dos funciones de dentro ──────────────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_traer_lo_nuevo_conocidos(uuid, date, date)', '20261222T2330_fi09qz_esp6_traida_sola');
select public._respaldar_funcion('public.conta_traer_lo_nuevo(uuid, date, date, jsonb, text)', '20261222T2330_fi09qz_esp6_traida_sola');

create or replace function public._conta_traer_lo_nuevo_conocidos(p_company uuid, p_desde date, p_hasta date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_c public.company;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null then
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
revoke all on function public._conta_traer_lo_nuevo_conocidos(uuid, date, date) from public, anon, authenticated;
grant execute on function public._conta_traer_lo_nuevo_conocidos(uuid, date, date) to service_role;
comment on function public._conta_traer_lo_nuevo_conocidos(uuid, date, date) is
  'ESP6 · El cuerpo de conta_traer_lo_nuevo_conocidos, sin mirar la sesión: solo para el servicio.';

create or replace function public.conta_traer_lo_nuevo_conocidos(p_company uuid, p_desde date, p_hasta date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.company c where c.id = p_company and public.belongs_to_account(c.account_id)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  return public._conta_traer_lo_nuevo_conocidos(p_company, p_desde, p_hasta);
end $$;

-- p_sola: sin nadie delante. Lo que con el botón se avisa después («su factura ya estaba»), aquí para el documento entero.
create or replace function public._conta_traer_lo_nuevo(p_company uuid, p_desde date, p_hasta date, p_datos jsonb, p_quien_nombre text, p_sola boolean)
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
  if v_cuenta is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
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
    -- ESP6 · Sola, un asiento entra en su día o no entra: si el candado del IVA lo mueve, lo mira una persona.
    if p_sola and (select j.entry_date from public.journal_entry j where j.id = (v_r->>'id')::uuid) is distinct from (a->>'fecha')::date then
      raise exception 'Su mes está cerrado en Sumied y habría que ponerlo en otra fecha.' using errcode = '23514', hint = 'fecha_movida';
    end if;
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
        -- ESP6 · Sin nadie delante no entra un asiento sin su factura: quedaría contado dos veces.
        if p_sola then
          raise exception 'La factura % de % ya está en Sumied.', f->>'numero', f->>'nombre' using errcode = '23514', hint = 'factura_ya_esta';
        end if;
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
        if p_sola then   -- ESP6 · lo mismo
          raise exception '%', case when v_num is null or v_num = 0 then format('La factura emitida %s no tiene un número que Sumied pueda guardar.', f->>'numero')
            else format('Ya hay en Sumied una factura emitida %s del %s.', v_serie || '-' || v_num, left(f->>'fecha', 4)) end using errcode = '23514', hint = 'factura_ya_esta';
        end if;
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
revoke all on function public._conta_traer_lo_nuevo(uuid, date, date, jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public._conta_traer_lo_nuevo(uuid, date, date, jsonb, text, boolean) to service_role;
comment on function public._conta_traer_lo_nuevo(uuid, date, date, jsonb, text, boolean) is
  'ESP6 · El cuerpo de conta_traer_lo_nuevo, sin mirar la sesión: solo para el servicio. Con p_sola, nada entra a medias ni en otra fecha.';

create or replace function public.conta_traer_lo_nuevo(p_company uuid, p_desde date, p_hasta date, p_datos jsonb, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.current_user_is_admin_of(v_cuenta) then
    raise exception 'Solo un administrador de la cuenta trae lo nuevo de ERP10.' using errcode = '42501';
  end if;
  return public._conta_traer_lo_nuevo(p_company, p_desde, p_hasta, p_datos, p_quien_nombre, false);
end $$;

-- ── 2 · Las tablas ──────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_erp10_traida_sola (
  company_id uuid primary key references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  encendida boolean not null default false,
  cambiado_por uuid,
  cambiado_por_nombre text,
  cambiado_en timestamptz not null default now(),
  -- La pasada en marcha: otra no empieza hasta que acabe (o pasen cinco minutos).
  reservada_en timestamptz,
  -- La última pasada, y la última que pudo leer ERP10.
  ultima_en timestamptz,
  ultima_bien_en timestamptz,
  error text
);
create index if not exists conta_erp10_traida_sola_cuenta on public.conta_erp10_traida_sola (account_id);
comment on table public.conta_erp10_traida_sola is 'ESP6 · Las empresas en las que lo metido en ERP10 entra solo en Sumied, y cómo fue la última pasada.';

create table if not exists public.conta_erp10_traida_sola_mes (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  -- Las líneas que decía ERP10 al leerlo entero. Null: hay algo esperando, se vuelve a leer en la pasada siguiente.
  lineas integer,
  leido_en timestamptz not null default now(),
  primary key (company_id, mes)
);
create index if not exists conta_erp10_traida_sola_mes_cuenta on public.conta_erp10_traida_sola_mes (account_id);
comment on table public.conta_erp10_traida_sola_mes is 'ESP6 · Lo que tenía cada mes de ERP10 la última vez que se leyó entero.';

create table if not exists public.conta_erp10_traida_sola_doc (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  -- «2026|1|3344»: ejercicio, serie y documento de ERP10.
  clave text not null,
  fecha date not null,
  numero text not null,
  que text check (que in ('emitida', 'recibida', 'asiento')),
  factura text,
  tercero text,
  importe numeric(14, 2) not null default 0,
  -- espera: visto una vez · retenido: no puede entrar solo · entrado · resuelto: ya no falta (entró a mano o ERP10 ya no lo tiene).
  -- a_mano: es algo de Sumied que una persona dijo que metió a mano en ERP10; no vuelve a mirarse.
  estado text not null default 'espera' check (estado in ('espera', 'retenido', 'entrado', 'resuelto', 'a_mano')),
  motivo text,
  import_run_id uuid references public.import_run(id) on delete set null,
  primero_en timestamptz not null default now(),
  visto_en timestamptz not null default now(),
  retenido_en timestamptz,
  -- La última vez que se intentó meter: uno apartado no se vuelve a intentar hasta pasadas tres horas.
  mirado_en timestamptz,
  avisado_en timestamptz,
  primary key (company_id, clave)
);
create index if not exists conta_erp10_traida_sola_doc_cuenta on public.conta_erp10_traida_sola_doc (account_id);
create index if not exists conta_erp10_traida_sola_doc_carga on public.conta_erp10_traida_sola_doc (import_run_id) where import_run_id is not null;
create index if not exists conta_erp10_traida_sola_doc_abiertos on public.conta_erp10_traida_sola_doc (company_id, fecha) where estado in ('espera', 'retenido');
comment on table public.conta_erp10_traida_sola_doc is 'ESP6 · Cada documento de ERP10 que Sumied no conocía: si entró solo, si espera o por qué no puede entrar.';

alter table public.conta_erp10_traida_sola enable row level security;
alter table public.conta_erp10_traida_sola_mes enable row level security;
alter table public.conta_erp10_traida_sola_doc enable row level security;
revoke all on table public.conta_erp10_traida_sola, public.conta_erp10_traida_sola_mes, public.conta_erp10_traida_sola_doc from public, anon, authenticated;
grant select, insert, update, delete on table public.conta_erp10_traida_sola, public.conta_erp10_traida_sola_mes, public.conta_erp10_traida_sola_doc to service_role;

-- ── 3 · ¿Se parece a algo que Sumied ya tiene? ──────────────────────────────────────────────────────────────────────────
-- p_asiento y p_factura, en la forma de la carga (importes en céntimos). p_vistos: las claves que ERP10 tiene ese mes. Null: a nada. «=a_mano»: es algo de Sumied que alguien metió allí a mano.
create or replace function public._conta_erp10_parecido(p_company uuid, p_asiento jsonb, p_factura jsonb, p_vistos text[])
returns text
language plpgsql
stable security definer
set search_path = public
as $$
declare
  v_fecha date := (p_asiento->>'fecha')::date;
  v_esta text := left(p_asiento->>'fecha', 4) || '|' || btrim(p_asiento->>'serie') || '|' || (p_asiento->>'documento');
  v_num text := public.conta_clave_numero(p_factura->>'numero');
  v_nif text := public.party_nif(p_factura->>'nif');
  v_r record;
  -- Lo que una persona dijo que metió a mano en ERP10 es lo mismo: no hay nada que avisar.
  c_a_mano constant text := '=a_mano';
begin
  -- Una emitida: el mismo número en Sumied, escrito como sea («2026/1/3127» o «1/3127»).
  if p_factura->>'libro' = 'expedidas' and v_num is not null then
    select ci.number_text, ci.issue_date, ci.entry_id into v_r from public.customer_invoice ci
     where ci.company_id = p_company and ci.status <> 'borrador' and ci.fiscal_year in (extract(year from v_fecha)::int, left(p_factura->>'fecha', 4)::int)
       and v_num in (public.conta_clave_numero(ci.number_text), public.conta_clave_numero(ci.series_code || ci.number::text))
     limit 1;
    if found then
      if exists (select 1 from public.conta_erp10_a_mano h where h.entry_id = v_r.entry_id) then return c_a_mano; end if;
      return format('Sumied ya tiene la factura emitida %s, del %s.', v_r.number_text, to_char(v_r.issue_date, 'DD/MM/YYYY'));
    end if;
  end if;
  -- Una recibida: el mismo número, del mismo proveedor o por el mismo total. También si en Sumied está sin contabilizar.
  if p_factura->>'libro' = 'recibidas' and v_num is not null then
    select si.invoice_number, si.invoice_date, si.journal_entry_id into v_r
      from public.supplier_invoice si left join public.supplier s on s.id = si.supplier_id
     where si.company_id = p_company and si.status not in ('anulada', 'descartada') and public.conta_clave_numero(si.invoice_number) = v_num
       and (v_nif in (public.party_nif(si.issuer_tax_id), public.party_nif(s.tax_id)) or round(si.grand_total * 100) = (p_factura->>'total')::numeric)
       and abs(coalesce(si.invoice_date, si.created_at::date) - v_fecha) < 200
     limit 1;
    if found then
      if exists (select 1 from public.conta_erp10_a_mano h where h.entry_id = v_r.journal_entry_id) then return c_a_mano; end if;
      return format('Sumied ya tiene la factura recibida %s, del %s%s.', v_r.invoice_number, coalesce(to_char(v_r.invoice_date, 'DD/MM/YYYY'), 'día sin poner'),
                    case when v_r.journal_entry_id is null then ', sin contabilizar' else '' end);
    end if;
  end if;
  -- Un asiento de Sumied que no ha salido a ERP10, de esos días y con dos líneas iguales: lo han metido allí a mano y saldría otra vez.
  select e.id, e.concept, e.entry_date into v_r
    from public.journal_entry e
    join public.journal_line l on l.entry_id = e.id
    join public.company_account ca on ca.id = l.company_account_id
    join (select distinct y->>'cuenta' as cuenta, (y->>'debe')::numeric / 100 as debe, (y->>'haber')::numeric / 100 as haber
            from jsonb_array_elements(p_asiento->'apuntes') y) a on a.cuenta = ca.code and a.debe = l.debit and a.haber = l.credit and a.debe + a.haber <> 0
   where e.company_id = p_company and e.external_program is null and e.status in ('borrador', 'propuesto', 'validado') and e.entry_date between v_fecha - 7 and v_fecha + 7
     and not exists (select 1 from public.conta_erp10_envio v where v.entry_id = e.id and v.estado = 'en_erp10')
     and not exists (select 1 from public.conta_erp10_salida_partida p where p.entry_id = e.id and p.erp10_documento is not null)
   group by e.id, e.concept, e.entry_date having count(distinct a.cuenta || '|' || a.debe) >= 2
   order by abs(e.entry_date - v_fecha) limit 1;
  if found then
    if exists (select 1 from public.conta_erp10_a_mano h where h.entry_id = v_r.id) then return c_a_mano; end if;
    return format('Se parece a un asiento de Sumied del %s que no ha salido a ERP10: «%s».', to_char(v_r.entry_date, 'DD/MM/YYYY'), left(v_r.concept, 80));
  end if;
  -- El mismo asiento, que Sumied conoce con otro documento que ERP10 ya no tiene: allí le han cambiado el número.
  with suyas as (
    select string_agg((y->>'cuenta') || ':' || (y->>'debe')::bigint || ':' || (y->>'haber')::bigint, ',' order by y->>'cuenta', (y->>'debe')::bigint, (y->>'haber')::bigint) as k
      from jsonb_array_elements(p_asiento->'apuntes') y where nullif(btrim(y->>'cuenta'), '') is not null and (y->>'debe')::numeric + (y->>'haber')::numeric <> 0
  ), de_sumied as (
    select e.id, coalesce(e.external_year || '|' || btrim(e.external_series) || '|' || e.external_number,
                          coalesce(v.erp10_ejercicio, to_char(e.entry_date, 'YYYY')) || '|' || btrim(v.erp10_serie) || '|' || v.erp10_documento) as clave,
           string_agg(ca.code || ':' || round(l.debit * 100)::bigint || ':' || round(l.credit * 100)::bigint, ',' order by ca.code, round(l.debit * 100), round(l.credit * 100))
             filter (where l.debit + l.credit <> 0) as k
      from public.journal_entry e
      left join public.conta_erp10_envio v on v.entry_id = e.id and v.estado = 'en_erp10'
      join public.journal_line l on l.entry_id = e.id
      join public.company_account ca on ca.id = l.company_account_id
     where e.company_id = p_company and e.entry_date = v_fecha and e.status = 'validado' and (e.external_program = 'ERP10' or v.id is not null)
     group by e.id, v.id
  )
  select d.clave into v_r from de_sumied d, suyas s where d.k = s.k and d.clave is not null and d.clave <> v_esta and not (d.clave = any (coalesce(p_vistos, '{}'))) limit 1;
  if found then return format('Es igual que el asiento %s de ERP10, que Sumied ya tiene y que ERP10 ya no da: parece que allí le han cambiado el número.', replace(substr(v_r.clave, 6), '|', '/')); end if;
  return null;
end $$;
revoke all on function public._conta_erp10_parecido(uuid, jsonb, jsonb, text[]) from public, anon, authenticated;
grant execute on function public._conta_erp10_parecido(uuid, jsonb, jsonb, text[]) to service_role;
comment on function public._conta_erp10_parecido(uuid, jsonb, jsonb, text[]) is
  'ESP6 · Por qué un documento de ERP10 podría estar ya en Sumied con otro número (null: no se parece a nada; «=a_mano»: es algo de Sumied metido a mano). Solo lee.';

-- Las empresas que se miran: encendidas, de una cuenta que sale fuera y con plan general (un autónomo lleva libros, no asientos).
create or replace function public._conta_erp10_traida_sola_vivas()
returns setof public.conta_erp10_traida_sola
language sql
stable security definer
set search_path = public
as $$
  select t.* from public.conta_erp10_traida_sola t
   where t.encendida and public.cuenta_puede_salir(t.account_id)
     and not exists (select 1 from public.conta_erp10_libro_ingresos m where m.company_id = t.company_id and m.modo = 'libro_ingresos')
$$;

-- ¿Sumied ya tiene ese documento de ERP10? Por su número, sin mirar la fecha: el botón pudo meterlo en otra (el candado del IVA lo mueve).
create or replace function public._conta_erp10_traida_sola_esta(p_company uuid, p_clave text)
returns boolean
language sql
stable security definer
set search_path = public
as $$
  select exists (select 1 from public.journal_entry j where j.company_id = p_company and j.external_program = 'ERP10' and j.external_year = split_part(p_clave, '|', 1)
                    and btrim(j.external_series) = split_part(p_clave, '|', 2) and j.external_number = split_part(p_clave, '|', 3))
      or exists (select 1 from public.conta_erp10_envio v where v.company_id = p_company and v.estado = 'en_erp10' and v.erp10_ejercicio::text = split_part(p_clave, '|', 1)
                    and btrim(v.erp10_serie) = split_part(p_clave, '|', 2) and v.erp10_documento::text = split_part(p_clave, '|', 3))
$$;

-- Lo apartado que sigue faltando: lo que después ha entrado con el botón, o se ha enlazado en «Salida a ERP10», ya no.
create or replace function public._conta_erp10_traida_sola_apartados(p_company uuid default null)
returns setof public.conta_erp10_traida_sola_doc
language sql
stable security definer
set search_path = public
as $$
  select d.* from public.conta_erp10_traida_sola_doc d
   where d.estado = 'retenido' and (p_company is null or d.company_id = p_company) and not public._conta_erp10_traida_sola_esta(d.company_id, d.clave)
$$;

-- Lo que le queda por pagar o cobrar a cada factura traída. Con el botón, la factura y su pago van juntos y lo casa la lectura (casarPagos.ts); solo,
-- llegan de uno en uno y se casan aquí, con la misma regla: el pago que nombra una factura baja de esa; sin nombrar ninguna, por importe si solo hay una.
create or replace function public._conta_traida_sola_casar(p_company uuid, p_entry uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_l record; v_f record; v_id uuid; v_nombradas uuid[]; v_caben uuid[]; v_justas uuid[];
begin
  -- 1 · Es un pago o un cobro: baja lo pendiente de su factura.
  if not exists (select 1 from public.supplier_invoice s where s.journal_entry_id = p_entry) and not exists (select 1 from public.customer_invoice c where c.entry_id = p_entry) then
    for v_l in select l.company_account_id as cuenta, ca.code ~ '^4[01]' as es_pago, case when ca.code ~ '^4[01]' then l.debit else l.credit end as importe, upper(coalesce(l.concept, '') || ' ' || coalesce(e.concept, '')) as dice
                 from public.journal_line l join public.company_account ca on ca.id = l.company_account_id join public.journal_entry e on e.id = l.entry_id
                where l.entry_id = p_entry and ((ca.code ~ '^4[01]' and l.debit > 0) or (ca.code ~ '^4[34]' and l.credit > 0)) loop
      -- Las suyas con algo pendiente: las que nombra (y si cabe en lo que le queda) y las que valen justo eso.
      select array_agg(q.id) filter (where q.nombrada), array_agg(q.id) filter (where q.nombrada and q.pendiente >= v_l.importe), array_agg(q.id) filter (where q.pendiente = v_l.importe)
        into v_nombradas, v_caben, v_justas from (
        select f.id, f.pendiente, v_l.dice ~ ('(^|[^A-Z0-9])' || regexp_replace(upper(f.numero), '([^[:alnum:] ])', '\\\1', 'g') || '($|[^A-Z0-9])') as nombrada
          from (select s.id, s.import_pending as pendiente, s.invoice_number as numero, s.journal_entry_id as asiento from public.supplier_invoice s
                 where v_l.es_pago and s.company_id = p_company and s.source = 'traida' and s.import_pending > 0
                union all
                select c.id, c.import_pending, c.number_text, c.entry_id from public.customer_invoice c
                 where not v_l.es_pago and c.company_id = p_company and c.origin = 'traida' and c.import_pending > 0) f
         where nullif(btrim(f.numero), '') is not null and exists (select 1 from public.journal_line x where x.entry_id = f.asiento and x.company_account_id = v_l.cuenta)) q;
      v_id := case when cardinality(v_nombradas) = 1 then v_caben[1] when v_nombradas is null and cardinality(v_justas) = 1 then v_justas[1] end;
      continue when v_id is null;
      update public.supplier_invoice set import_pending = import_pending - v_l.importe, status = case when import_pending = v_l.importe and status = 'aprobada' then 'pagada' else status end where id = v_id and v_l.es_pago;
      update public.customer_invoice set import_pending = import_pending - v_l.importe where id = v_id and not v_l.es_pago;
    end loop;
    return;
  end if;
  -- 2 · Es una factura y su pago entró antes: solo si el pago la nombra.
  for v_f in select s.id, true as recibida, s.invoice_number as numero, s.import_pending as pendiente from public.supplier_invoice s where s.journal_entry_id = p_entry and s.source = 'traida' and s.import_pending > 0
             union all select c.id, false, c.number_text, c.import_pending from public.customer_invoice c where c.entry_id = p_entry and c.origin = 'traida' and c.import_pending > 0 loop
    select sum(case when v_f.recibida then l.debit else l.credit end) as pagado into v_l
      from public.journal_line l join public.company_account ca on ca.id = l.company_account_id join public.journal_entry e on e.id = l.entry_id
     where e.company_id = p_company and e.id <> p_entry and e.status = 'validado' and e.external_program = 'ERP10' and ca.code ~ case when v_f.recibida then '^4[01]' else '^4[34]' end
       and exists (select 1 from public.journal_line x where x.entry_id = p_entry and x.company_account_id = l.company_account_id)
       and upper(coalesce(l.concept, '') || ' ' || coalesce(e.concept, '')) ~ ('(^|[^A-Z0-9])' || regexp_replace(upper(v_f.numero), '([^[:alnum:] ])', '\\\1', 'g') || '($|[^A-Z0-9])');
    continue when coalesce(v_l.pagado, 0) <= 0 or v_l.pagado > v_f.pendiente;
    update public.supplier_invoice set import_pending = v_f.pendiente - v_l.pagado, status = case when v_f.pendiente = v_l.pagado and status = 'aprobada' then 'pagada' else status end where id = v_f.id and v_f.recibida;
    update public.customer_invoice set import_pending = v_f.pendiente - v_l.pagado where id = v_f.id and not v_f.recibida;
  end loop;
end $$;
revoke all on function public._conta_erp10_traida_sola_vivas() from public, anon, authenticated;
revoke all on function public._conta_erp10_traida_sola_esta(uuid, text) from public, anon, authenticated;
revoke all on function public._conta_erp10_traida_sola_apartados(uuid) from public, anon, authenticated;
revoke all on function public._conta_traida_sola_casar(uuid, uuid) from public, anon, authenticated;
grant execute on function public._conta_erp10_traida_sola_vivas() to service_role;
grant execute on function public._conta_erp10_traida_sola_esta(uuid, text) to service_role;
grant execute on function public._conta_erp10_traida_sola_apartados(uuid) to service_role;
grant execute on function public._conta_traida_sola_casar(uuid, uuid) to service_role;

-- ── 4 · Una pasada: reservar, ver, meter, cerrar el mes y acabar ────────────────────────────────────────────────────────
create or replace function public.conta_erp10_traida_sola_reservar(p_company uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v public.conta_erp10_traida_sola;
begin
  update public.conta_erp10_traida_sola t set reservada_en = now()
   where t.company_id = (select x.company_id from public.conta_erp10_traida_sola x
                          where x.company_id in (select y.company_id from public._conta_erp10_traida_sola_vivas() y)
                            and case when p_company is null then x.ultima_en is null or x.ultima_en < now() - interval '5 minutes' else x.company_id = p_company end
                            and (x.reservada_en is null or x.reservada_en < now() - interval '5 minutes')
                          order by x.ultima_en nulls first, x.company_id limit 1 for update skip locked)
  returning * into v;
  if v.company_id is null then return null; end if;
  return jsonb_build_object('company_id', v.company_id, 'account_id', v.account_id, 'inicio', public.conta_dia_de_inicio(v.company_id),
    'meses', coalesce((select jsonb_agg(jsonb_build_object('mes', to_char(m.mes, 'YYYY-MM'), 'lineas', m.lineas, 'leido_en', m.leido_en,
                                 'apartados', exists (select 1 from public._conta_erp10_traida_sola_apartados(m.company_id) d
                                                       where d.fecha >= m.mes and d.fecha < m.mes + interval '1 month')))
                         from public.conta_erp10_traida_sola_mes m where m.company_id = v.company_id), '[]'::jsonb));
end $$;

-- Lo que ERP10 tiene y Sumied no conoce, apuntado. Devuelve las claves que ya pueden entrar: vistas hace más de ocho minutos y sin nada saliendo.
create or replace function public.conta_erp10_traida_sola_vistos(p_company uuid, p_docs jsonb, p_limite integer default 20)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.conta_erp10_traida_sola where company_id = p_company and encendida;
  if v_cuenta is null then raise exception 'La traída sola de esa empresa está apagada.' using errcode = '23514'; end if;
  insert into public.conta_erp10_traida_sola_doc as d (company_id, account_id, clave, fecha, numero, importe, estado, motivo, retenido_en)
  select p_company, v_cuenta, x->>'clave', (x->>'fecha')::date, x->>'numero', (x->>'importe')::numeric / 100,
         case when nullif(x->>'motivo', '') is null then 'espera' else 'retenido' end, nullif(x->>'motivo', ''), case when nullif(x->>'motivo', '') is not null then now() end
    from jsonb_array_elements(p_docs) x where not public._conta_erp10_traida_sola_esta(p_company, x->>'clave')
  on conflict (company_id, clave) do update set visto_en = now(), fecha = excluded.fecha,
    -- Entró o dejó de faltar, y vuelve a faltar: empieza de nuevo.
    primero_en = case when d.estado in ('entrado', 'resuelto') then now() else d.primero_en end,
    avisado_en = case when d.estado in ('entrado', 'resuelto') then null else d.avisado_en end,
    mirado_en = case when excluded.motivo is not null then now() when d.estado in ('entrado', 'resuelto') then null else d.mirado_en end,
    -- El motivo que trae la lectura (no cuadra en ERP10) manda; si ya no lo trae, se vuelve a intentar.
    estado = case when d.estado = 'a_mano' then d.estado when excluded.motivo is not null then 'retenido' when d.estado in ('entrado', 'resuelto') then 'espera' else d.estado end,
    motivo = case when d.estado = 'a_mano' then null when excluded.motivo is not null then excluded.motivo when d.estado = 'retenido' then d.motivo end,
    retenido_en = case when d.estado = 'a_mano' then null when excluded.motivo is not null or d.estado = 'retenido' then coalesce(d.retenido_en, now()) end;
  -- Mientras Sumied manda algo a ERP10, no entra nada: lo nuevo de allí puede ser justo eso.
  if exists (select 1 from public.conta_erp10_envio v where v.company_id = p_company and v.estado = 'enviando' and v.cambiado_en > now() - interval '30 minutes') then
    return '[]'::jsonb;
  end if;
  return coalesce((select jsonb_agg(q.clave) from (
      select d.clave from public.conta_erp10_traida_sola_doc d
       where d.company_id = p_company and not public._conta_erp10_traida_sola_esta(p_company, d.clave) and d.primero_en < now() - interval '8 minutes'
         and (d.estado = 'espera' or (d.estado = 'retenido' and (d.mirado_en is null or d.mirado_en < now() - interval '3 hours')))
         and d.clave in (select x->>'clave' from jsonb_array_elements(p_docs) x where nullif(x->>'motivo', '') is null)
       order by (d.estado = 'espera') desc, d.fecha, d.clave limit greatest(1, least(coalesce(p_limite, 20), 50))) q), '[]'::jsonb);
end $$;

-- Un documento, entero o nada. p_datos: un trozo de «Traer lo nuevo» con un solo asiento. p_fila: lo que se dice de él.
create or replace function public.conta_erp10_traida_sola_meter(p_company uuid, p_clave text, p_datos jsonb, p_fila jsonb, p_vistos text[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_doc public.conta_erp10_traida_sola_doc; v_a jsonb := p_datos->'asientos'->0; v_f jsonb := p_datos->'facturas'->0;
  v_fecha date := (p_datos->'asientos'->0->>'fecha')::date; v_estado text := 'entrado'; v_motivo text; v_r jsonb; v_iva jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('conta_traer:' || p_company::text, 0));
  if not exists (select 1 from public.conta_erp10_traida_sola t where t.company_id = p_company and t.encendida) then
    raise exception 'La traída sola de esa empresa está apagada.' using errcode = '23514';
  end if;
  select * into v_doc from public.conta_erp10_traida_sola_doc where company_id = p_company and clave = p_clave for update;
  if v_doc.company_id is null or v_doc.estado not in ('espera', 'retenido') or v_doc.primero_en > now() - interval '8 minutes' then
    raise exception 'Ese documento no está esperando para entrar.' using errcode = '23514';
  end if;
  if jsonb_array_length(p_datos->'asientos') is distinct from 1 or jsonb_array_length(coalesce(p_datos->'facturas', '[]'::jsonb)) > 1
     or (left(v_a->>'fecha', 4) || '|' || btrim(v_a->>'serie') || '|' || (v_a->>'documento')) is distinct from p_clave then
    raise exception 'Lo leído de ERP10 no es el documento %.', p_clave using errcode = '22023';
  end if;
  if public._conta_erp10_traida_sola_esta(p_company, p_clave) then
    update public.conta_erp10_traida_sola_doc set estado = 'resuelto', motivo = null, retenido_en = null where company_id = p_company and clave = p_clave;
    return jsonb_build_object('estado', 'resuelto', 'motivo', null);
  end if;
  v_iva := public.conta_iva_presentado(p_company, v_fecha);
  if v_iva is not null and (v_f is not null or jsonb_path_exists(v_a, '$.apuntes[*].iva')) then
    v_motivo := format('Lleva IVA y el %s de %s ya está presentado.', v_iva->>'periodo', v_iva->>'ejercicio');
  else
    v_motivo := public._conta_erp10_parecido(p_company, v_a, v_f, p_vistos);
  end if;
  if v_motivo = '=a_mano' then
    v_estado := 'a_mano'; v_motivo := null;
  elsif v_motivo is not null then
    v_estado := 'retenido';
  else
    begin
      v_r := public._conta_traer_lo_nuevo(p_company, v_fecha, v_fecha, p_datos, 'Sumied (traída sola)', true);
      -- Saltado: Sumied ya lo conocía (acaba de entrar por otro lado).
      if coalesce((v_r->>'asientos')::int, 0) = 0 then v_estado := 'resuelto';
      else
        perform public._conta_traida_sola_casar(p_company, j.id) from public.journal_entry j where j.import_run_id = (v_r->>'carga')::uuid;
      end if;
    exception when sqlstate '23514' or sqlstate 'P0001' or sqlstate '23505' or sqlstate '22023' then
      v_estado := 'retenido'; v_motivo := left(regexp_replace(sqlerrm, '^No se ha traído nada: |: no se ha traído nada\.$', '', 'g'), 300);
    end;
  end if;
  update public.conta_erp10_traida_sola_doc set estado = v_estado, motivo = v_motivo, mirado_en = now(), que = p_fila->>'que', factura = nullif(p_fila->>'factura', ''),
         tercero = left(nullif(p_fila->>'tercero', ''), 160), importe = coalesce((p_fila->>'importe')::numeric / 100, importe),
         import_run_id = coalesce(nullif(v_r->>'carga', '')::uuid, import_run_id),
         retenido_en = case when v_estado = 'retenido' then coalesce(retenido_en, now()) end
   where company_id = p_company and clave = p_clave;
  return jsonb_build_object('estado', v_estado, 'motivo', v_motivo);
end $$;

-- El mes, leído entero: lo que ya no falta queda resuelto. Si algo espera, no se apuntan sus líneas y se vuelve a leer en la pasada siguiente.
create or replace function public.conta_erp10_traida_sola_mes_cerrar(p_company uuid, p_mes date, p_lineas integer, p_abiertas text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_cuenta uuid; v_espera boolean;
begin
  select account_id into v_cuenta from public.conta_erp10_traida_sola where company_id = p_company;
  update public.conta_erp10_traida_sola_doc set estado = 'resuelto', motivo = null, retenido_en = null
   where company_id = p_company and estado in ('espera', 'retenido') and fecha >= p_mes and fecha < p_mes + interval '1 month' and (not (clave = any (coalesce(p_abiertas, '{}'))) or public._conta_erp10_traida_sola_esta(company_id, clave));
  select exists (select 1 from public.conta_erp10_traida_sola_doc where company_id = p_company and estado = 'espera' and fecha >= p_mes and fecha < p_mes + interval '1 month') into v_espera;
  insert into public.conta_erp10_traida_sola_mes (company_id, account_id, mes, lineas) values (p_company, v_cuenta, p_mes, case when not v_espera then p_lineas end)
  on conflict (company_id, mes) do update set lineas = excluded.lineas, leido_en = now();
end $$;

create or replace function public.conta_erp10_traida_sola_acabar(p_company uuid, p_error text default null)
returns void
language sql
security definer
set search_path = public
as $$
  update public.conta_erp10_traida_sola set reservada_en = null, ultima_en = now(), error = left(p_error, 300),
         ultima_bien_en = case when p_error is null then now() else ultima_bien_en end
   where company_id = p_company
$$;

revoke all on function public.conta_erp10_traida_sola_reservar(uuid) from public, anon, authenticated;
revoke all on function public.conta_erp10_traida_sola_vistos(uuid, jsonb, integer) from public, anon, authenticated;
revoke all on function public.conta_erp10_traida_sola_meter(uuid, text, jsonb, jsonb, text[]) from public, anon, authenticated;
revoke all on function public.conta_erp10_traida_sola_mes_cerrar(uuid, date, integer, text[]) from public, anon, authenticated;
revoke all on function public.conta_erp10_traida_sola_acabar(uuid, text) from public, anon, authenticated;
grant execute on function public.conta_erp10_traida_sola_reservar(uuid) to service_role;
grant execute on function public.conta_erp10_traida_sola_vistos(uuid, jsonb, integer) to service_role;
grant execute on function public.conta_erp10_traida_sola_meter(uuid, text, jsonb, jsonb, text[]) to service_role;
grant execute on function public.conta_erp10_traida_sola_mes_cerrar(uuid, date, integer, text[]) to service_role;
grant execute on function public.conta_erp10_traida_sola_acabar(uuid, text) to service_role;

-- ── 5 · Verla y encenderla ──────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_erp10_traida_sola_ver(p_company uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
declare v_c public.company; v public.conta_erp10_traida_sola;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into v from public.conta_erp10_traida_sola where company_id = p_company;
  return jsonb_build_object('encendida', coalesce(v.encendida, false), 'ultima_en', v.ultima_en, 'ultima_bien_en', v.ultima_bien_en, 'error', v.error,
    'entrados', (select count(*) from public.conta_erp10_traida_sola_doc d where d.company_id = p_company and d.estado = 'entrado'),
    'esperan', (select count(*) from public.conta_erp10_traida_sola_doc d where d.company_id = p_company and d.estado = 'espera'),
    'retenidos', coalesce((select jsonb_agg(jsonb_build_object('clave', d.clave, 'fecha', d.fecha, 'numero', d.numero, 'que', d.que, 'factura', d.factura,
                                                               'tercero', d.tercero, 'importe', d.importe, 'motivo', d.motivo) order by d.fecha, d.clave)
                             from public._conta_erp10_traida_sola_apartados(p_company) d), '[]'::jsonb));
end $$;
revoke all on function public.conta_erp10_traida_sola_ver(uuid) from public, anon;
grant execute on function public.conta_erp10_traida_sola_ver(uuid) to authenticated, service_role;

create or replace function public.conta_erp10_traida_sola_poner(p_company uuid, p_encendida boolean, p_quien_nombre text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_c public.company; v_quien text;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.belongs_to_account(v_c.account_id) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_c.account_id) then raise exception 'Solo un administrador de la cuenta cambia lo que entra de ERP10.' using errcode = '42501'; end if;
  if p_encendida is null then raise exception 'Falta si se enciende o se apaga.' using errcode = '22023'; end if;
  if p_encendida and exists (select 1 from public.conta_erp10_libro_ingresos m where m.company_id = p_company and m.modo = 'libro_ingresos') then
    raise exception 'Esta empresa lleva el libro de ingresos: lo suyo se trae con «Traer de ERP10».' using errcode = '23514';
  end if;
  if p_encendida and public.conta_dia_de_inicio(p_company) is null then
    raise exception 'Esta empresa no tiene día de inicio en Sumied: primero hay que ponerlo.' using errcode = '23514', hint = 'sin_inicio';
  end if;
  v_quien := nullif(btrim(coalesce(p_quien_nombre, public.conta_nombre_actor(), '')), '');
  insert into public.conta_erp10_traida_sola (company_id, account_id, encendida, cambiado_por, cambiado_por_nombre)
  values (p_company, v_c.account_id, p_encendida, auth.uid(), v_quien)
  on conflict (company_id) do update set encendida = excluded.encendida, cambiado_por = excluded.cambiado_por, cambiado_por_nombre = excluded.cambiado_por_nombre, cambiado_en = now(),
    -- Al volver a encenderla, el aviso de «no puede leer ERP10» cuenta desde ahora.
    ultima_bien_en = case when excluded.encendida then now() else public.conta_erp10_traida_sola.ultima_bien_en end;
  return jsonb_build_object('encendida', p_encendida, 'texto', case when p_encendida
    then 'Encendido: lo que se meta en ERP10 entra solo en Sumied, normalmente en menos de media hora.'
    else 'Apagado: lo que se meta en ERP10 solo entra con «Traer lo nuevo de ERP10».' end);
end $$;
revoke all on function public.conta_erp10_traida_sola_poner(uuid, boolean, text) from public, anon;
grant execute on function public.conta_erp10_traida_sola_poner(uuid, boolean, text) to authenticated, service_role;

-- ── 6 · El correo: lo que no puede entrar solo, y si ERP10 lleva horas sin dejarse leer ─────────────────────────────────
create or replace function public.conta_erp10_traida_sola_avisar()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n integer; v_total numeric; v_nuevos integer; v_ultimo timestamptz; v_msg text := ''; v_id bigint; v_caidas integer := 0; v_r record; v_d record;
  v_hora text := to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD-HH24');
begin
  perform pg_advisory_xact_lock(hashtext('conta_erp10_traida_sola_avisar'));
  for v_r in
    select t.company_id, coalesce(co.trade_name, co.legal_name) as empresa, coalesce(t.ultima_bien_en, t.cambiado_en) as desde, t.error
      from public._conta_erp10_traida_sola_vivas() t join public.company co on co.id = t.company_id
     where coalesce(t.ultima_bien_en, t.cambiado_en) < now() - interval '6 hours'
  loop
    v_caidas := v_caidas + 1;
    perform public.encolar_alerta('erp10_traida_sola_parada', format('ERP10 no se deja leer desde las %s: %s', to_char(v_r.desde at time zone 'Europe/Madrid', 'HH24:MI "del" DD/MM'), v_r.empresa),
      format(E'Lo que se mete en ERP10 no está entrando solo en Sumied desde las %s.\n\nLo que contesta: %s\n\nSumied lo sigue intentando cada diez minutos.',
             to_char(v_r.desde at time zone 'Europe/Madrid', 'HH24:MI "del" DD/MM/YYYY'), coalesce(v_r.error, 'nada')),
      'erp10_traida_sola_parada-' || v_r.company_id, interval '23 hours', null, null, null, 'critico');
  end loop;

  -- Lo apartado hace más de una hora: antes puede ser un tropiezo de un momento.
  select count(*), coalesce(sum(d.importe), 0), count(*) filter (where d.avisado_en is null), max(d.avisado_en) into v_n, v_total, v_nuevos, v_ultimo
    from public._conta_erp10_traida_sola_apartados() d join public._conta_erp10_traida_sola_vivas() t on t.company_id = d.company_id
   where d.retenido_en < now() - interval '1 hour';
  if v_n = 0 or (v_nuevos = 0 and v_ultimo > now() - interval '23 hours') then
    return jsonb_build_object('enviado', false, 'documentos', v_n, 'paradas', v_caidas);
  end if;
  for v_r in
    select d.company_id, coalesce(co.trade_name, co.legal_name) as empresa, count(*) as n, sum(d.importe) as t
      from public._conta_erp10_traida_sola_apartados() d join public._conta_erp10_traida_sola_vivas() t on t.company_id = d.company_id join public.company co on co.id = d.company_id
     where d.retenido_en < now() - interval '1 hour'
     group by 1, 2 order by 2
  loop
    v_msg := v_msg || format(E'%s: %s por %s €\n', v_r.empresa, case when v_r.n = 1 then '1 documento' else v_r.n || ' documentos' end, translate(to_char(v_r.t, 'FM999,999,990.00'), ',.', '.,'));
    for v_d in
      select x.*, count(*) over () as n, row_number() over (order by x.fecha, x.clave) as k, sum(x.importe) over (order by x.fecha, x.clave) as va
        from public._conta_erp10_traida_sola_apartados(v_r.company_id) x where x.retenido_en < now() - interval '1 hour' order by x.fecha, x.clave limit 20
    loop
      v_msg := v_msg || format(E'  • %s, del %s, %s €%s. %s\n', v_d.numero, to_char(v_d.fecha, 'DD/MM/YYYY'), translate(to_char(v_d.importe, 'FM999,999,990.00'), ',.', '.,'),
        case when v_d.factura is not null then ' (factura ' || v_d.factura || ')' else '' end, coalesce(v_d.motivo, 'No se ha podido meter.'));
      if v_d.k = 20 and v_d.n > 20 then
        v_msg := v_msg || format(E'  • y %s más por %s €\n', v_d.n - 20, translate(to_char(v_r.t - v_d.va, 'FM999,999,990.00'), ',.', '.,'));
      end if;
    end loop;
  end loop;
  v_id := public.encolar_alerta('erp10_sin_entrar_sumied',
    format('%s de ERP10 sin entrar en Sumied (%s €)', case when v_n = 1 then '1 documento' else v_n || ' documentos' end, translate(to_char(v_total, 'FM999,999,990.00'), ',.', '.,')),
    E'Están en ERP10 y Sumied no los ha metido solo, para no contarlos dos veces o porque no se puede:\n\n' || v_msg
      || E'\nSe miran en Contabilidad › Importaciones › Salida a ERP10, paso 3. Si son nuevos de verdad, allí mismo se meten con «Traer lo nuevo de ERP10».',
    'erp10_sin_entrar_sumied-' || v_hora, interval '50 minutes', null, null, null, 'critico');
  if v_id is not null then
    update public.conta_erp10_traida_sola_doc d set avisado_en = now()
      from public._conta_erp10_traida_sola_apartados() a join public._conta_erp10_traida_sola_vivas() t on t.company_id = a.company_id
     where a.company_id = d.company_id and a.clave = d.clave and a.retenido_en < now() - interval '1 hour';
  end if;
  return jsonb_build_object('enviado', v_id is not null, 'documentos', v_n, 'importe', v_total, 'nuevos', v_nuevos, 'paradas', v_caidas);
end $$;
revoke all on function public.conta_erp10_traida_sola_avisar() from public, anon, authenticated;
grant execute on function public.conta_erp10_traida_sola_avisar() to service_role;

-- ── 7 · Despertarla, cada diez minutos, y el correo, cada hora de 8 a 21 de Madrid ─────────────────────────────────────
create or replace function public.conta_erp10_traida_sola_despertar()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_secreto text;
begin
  if not exists (select 1 from public._conta_erp10_traida_sola_vivas() t where (t.reservada_en is null or t.reservada_en < now() - interval '5 minutes') and (t.ultima_en is null or t.ultima_en < now() - interval '5 minutes')) then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-erp10-traer-sola.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-erp10-traer-sola',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
end $$;
revoke all on function public.conta_erp10_traida_sola_despertar() from public, anon, authenticated;
grant execute on function public.conta_erp10_traida_sola_despertar() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-erp10-traer-sola') then perform cron.unschedule('conta-erp10-traer-sola'); end if;
      perform cron.schedule('conta-erp10-traer-sola', '3-53/10 * * * *', $cron$select public.conta_erp10_traida_sola_despertar()$cron$);
      if exists (select 1 from cron.job where jobname = 'conta-erp10-traer-sola-avisar') then perform cron.unschedule('conta-erp10-traer-sola-avisar'); end if;
      perform cron.schedule('conta-erp10-traer-sola-avisar', '35 7-19 * * *', $cron$select public.conta_erp10_traida_sola_avisar()$cron$);
    end if;
  end if;
end $$;

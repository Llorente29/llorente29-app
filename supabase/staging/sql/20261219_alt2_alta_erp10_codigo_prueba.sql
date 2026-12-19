-- supabase/staging/sql/20261219_alt2_alta_erp10_codigo_prueba.sql
--
-- SOLO STAGING. Prueba de ALT2 (20261219T0100_euk90a_alt2_alta_erp10_codigo), con \i dentro de la transacción y ROLLBACK: staging
-- no cambia. Con la asesoría de la semilla P01 (…a0; su administradora …a1 y su encargada …a2) y datos INVENTADOS (T11):
--   a · un autónomo con dos actividades (una de baja): ficha, perfil (directa_simplificada), actividades con su número de ERP10 y
--       una sola principal viva, conexión con el código, salida encendida con libro_sola FALSE, fila del despacho con origen 'erp10',
--       modelos propuestos en tax_obligation, y el cliente (party) con ese NIF enlazado;
--   b · pasarla otra vez: freno 1 («Ya está»), nada se duplica;
--   c · si ya hay la fila «Solo en ERP10» de ese código, se completa (no se crea otra);
--   d · el NIF ya está en una empresa de la cuenta: freno 2, sin escribir; con atar_empresa solo completa conexión, salida y fila,
--       sin tocar la ficha;
--   e · errores en palabras y sin escribir nada: la encargada (no admin), simplificada con más de 600.000 €, sin territorio,
--       sin modalidad, epígrafe fuera del catálogo, modelo que no existe, sin actividades, código mal escrito;
--   f · la función solo la ejecuta service_role.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ALT2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA ALT2: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;

\i supabase/migrations/20261219T0100_euk90a_alt2_alta_erp10_codigo.sql
set local statement_timeout = '120s';

do $$
declare
  v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0';
  v_adm constant uuid := 'd5ac0000-0000-4000-8000-0000000000a1';
  v_enc constant uuid := 'd5ac0000-0000-4000-8000-0000000000a2';
  v_prop jsonb; v_x jsonb; v_c uuid; v_c2 uuid; v_n int; v_msg text; v_p uuid;
  v_cod_a constant text := 'TA22'; v_cod_c constant text := 'TA78'; v_cod_d constant text := 'TA99';
  v_nif_a constant text := 'X0000022A'; v_nif_c constant text := 'X0000078B'; v_nif_d constant text := 'X0000099C';
  v_empresas_antes int;
begin
  select count(*) into v_empresas_antes from public.company where account_id = v_d;

  -- Una propuesta como la de ALT1 (proponerAlta), con lo elegido.
  v_prop := jsonb_build_object('ok', true, 'frenos', '[]'::jsonb, 'avisos', '[]'::jsonb,
    'ficha', jsonb_build_object('legal_name', 'PRUEBA ALT, UNO', 'trade_name', 'Prueba Alt Uno', 'tax_id', v_nif_a, 'poblacion', 'Madrid', 'provincia', 'Madrid'),
    'perfil', jsonb_build_object('puede_elegir_simplificada', true),
    'actividades', jsonb_build_array(
      jsonb_build_object('erp10_number', 1, 'erp10_epigrafe', '844', 'description', 'Prueba de actividad uno', 'iae_code', '1_844', 'kind', 'business',
                         'started_on', '2018-01-01', 'ended_on', '2021-12-31', 'income_group', null, 'expense_group', null, 'vat_regime', null, 'is_main', false),
      jsonb_build_object('erp10_number', 2, 'erp10_epigrafe', '849.5', 'description', 'Prueba de actividad dos', 'iae_code', '1_8495', 'kind', 'business',
                         'started_on', '2022-01-01', 'ended_on', null, 'income_group', '01', 'expense_group', '01', 'vat_regime', null, 'is_main', true)),
    'salida', jsonb_build_object('codigo_erp10', v_cod_a, 'encendida', true, 'libro_sola', false, 'largo_subcuenta', 8),
    'elegido', jsonb_build_object('codigo', v_cod_a, 'regimen', 'simplificada', 'modelos', jsonb_build_array('303', '390', '130', '111', '190'), 'territorio', 'peninsula_baleares'));

  -- El cliente del despacho con ese NIF (para ver que se enlaza)
  insert into public.party (account_id, name, tax_id) values (v_d, 'Cliente de prueba ALT', public.party_nif(v_nif_a)) returning id into v_p;

  -- a ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  v_x := public.conta_alta_erp10_codigo(v_d, v_prop, v_adm);
  if (v_x ->> 'hecho')::boolean is not true then raise exception 'PRUEBA ALT2 · a: no ha dado de alta: %', v_x; end if;
  v_c := (v_x ->> 'company_id')::uuid;
  if not exists (select 1 from public.company where id = v_c and account_id = v_d and entity_kind = 'self_employed' and tax_id_type = 'nif_es'
                    and tax_id = v_nif_a and legal_name = 'PRUEBA ALT, UNO' and trade_name = 'Prueba Alt Uno' and setup_step = 'hecho'
                    and fiscal_city = 'Madrid' and fiscal_street is null and is_active) then
    raise exception 'PRUEBA ALT2 · a: la ficha no es la propuesta.'; end if;
  if not exists (select 1 from public.company_tax_profile where company_id = v_c and tax_regime = 'directa_simplificada' and chart_kind = 'pymes'
                    and account_digits = 8 and vat_period = 'quarterly' and not sii and tax_territory = 'peninsula_baleares') then
    raise exception 'PRUEBA ALT2 · a: el perfil fiscal no es el propuesto.'; end if;
  select count(*) into v_n from public.company_activity where company_id = v_c;
  if v_n <> 2 or (v_x ->> 'actividades')::int <> 2 then raise exception 'PRUEBA ALT2 · a: esperaba 2 actividades y hay %.', v_n; end if;
  if not exists (select 1 from public.company_activity where company_id = v_c and erp10_number = 2 and erp10_epigrafe = '849.5' and iae_code = '1_8495' and is_main and ended_on is null and income_group = '01')
     or not exists (select 1 from public.company_activity where company_id = v_c and erp10_number = 1 and erp10_epigrafe = '844' and not is_main and ended_on = '2021-12-31') then
    raise exception 'PRUEBA ALT2 · a: las actividades no llevan su número de ERP10, su epígrafe o su principal.'; end if;
  if not exists (select 1 from public.account_connector ac join public.connector k on k.id = ac.connector_id
                  where k.code = 'erp10' and ac.scope = 'company' and ac.company_id = v_c and ac.external_account_id = v_cod_a and ac.status = 'connected') then
    raise exception 'PRUEBA ALT2 · a: falta la conexión con el código.'; end if;
  if not exists (select 1 from public.conta_erp10_salida_empresa where company_id = v_c and codigo_erp10 = v_cod_a and encendida and not libro_sola
                    and largo_subcuenta = 8 and desde = (now() at time zone 'Europe/Madrid')::date) then
    raise exception 'PRUEBA ALT2 · a: la salida no está encendida con libro_sola apagado.'; end if;
  if not exists (select 1 from public.conta_despacho_empresa where account_id = v_d and codigo = v_cod_a and company_id = v_c and origen = 'erp10' and party_id = v_p) then
    raise exception 'PRUEBA ALT2 · a: la fila del despacho no está o no enlaza al cliente.'; end if;
  select count(*) into v_n from public.tax_obligation where company_id = v_c and form_code in ('303', '390', '130', '111', '190') and valid_to is null and active;
  if v_n <> 5 then raise exception 'PRUEBA ALT2 · a: esperaba 5 modelos activos y hay %.', v_n; end if;
  raise notice 'PRUEBA ALT2 · a OK: % ', v_x ->> 'texto';

  -- b ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  v_x := public.conta_alta_erp10_codigo(v_d, v_prop, v_adm);
  if (v_x ->> 'hecho')::boolean or (v_x ->> 'freno')::int <> 1 or (v_x ->> 'company_id')::uuid <> v_c or v_x ->> 'texto' not like 'Ya está: TA22 es PRUEBA ALT, UNO%' then
    raise exception 'PRUEBA ALT2 · b: la segunda vez debía decir «Ya está»: %', v_x; end if;
  select count(*) into v_n from public.company where account_id = v_d and tax_id = v_nif_a;
  if v_n <> 1 then raise exception 'PRUEBA ALT2 · b: se ha duplicado la empresa (%).', v_n; end if;
  raise notice 'PRUEBA ALT2 · b OK';

  -- c ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  insert into public.conta_despacho_empresa (account_id, codigo, origen) values (v_d, v_cod_c, 'erp10');
  v_prop := jsonb_set(jsonb_set(jsonb_set(v_prop, '{ficha,tax_id}', to_jsonb(v_nif_c)), '{elegido,codigo}', to_jsonb(v_cod_c)), '{salida,codigo_erp10}', to_jsonb(v_cod_c));
  v_prop := jsonb_set(v_prop, '{ficha,legal_name}', '"PRUEBA ALT, DOS"');
  v_x := public.conta_alta_erp10_codigo(v_d, v_prop, v_adm);
  if (v_x ->> 'hecho')::boolean is not true then raise exception 'PRUEBA ALT2 · c: %', v_x; end if;
  select count(*) into v_n from public.conta_despacho_empresa where account_id = v_d and codigo = v_cod_c;
  if v_n <> 1 or not exists (select 1 from public.conta_despacho_empresa where account_id = v_d and codigo = v_cod_c and company_id = (v_x ->> 'company_id')::uuid) then
    raise exception 'PRUEBA ALT2 · c: la fila «Solo en ERP10» no se ha completado (filas: %).', v_n; end if;
  raise notice 'PRUEBA ALT2 · c OK';

  -- d ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  insert into public.company (account_id, legal_name, tax_id, tax_id_type, entity_kind, fiscal_country, setup_step)
  values (v_d, 'EMPRESA YA EXISTENTE', v_nif_d, 'nif_es', 'self_employed', 'ES', 'nif') returning id into v_c2;
  v_prop := jsonb_set(jsonb_set(jsonb_set(v_prop, '{ficha,tax_id}', to_jsonb(v_nif_d)), '{elegido,codigo}', to_jsonb(v_cod_d)), '{salida,codigo_erp10}', to_jsonb(v_cod_d));
  v_prop := jsonb_set(v_prop, '{ficha,legal_name}', '"NOMBRE DISTINTO DE ERP10"');
  select count(*) into v_empresas_antes from public.company where account_id = v_d;
  v_x := public.conta_alta_erp10_codigo(v_d, v_prop, v_adm);
  if (v_x ->> 'hecho')::boolean or (v_x ->> 'freno')::int <> 2 or (v_x ->> 'company_id')::uuid <> v_c2 or v_x ->> 'texto' not like '%¿Es esta? Atarla al código TA99.' then
    raise exception 'PRUEBA ALT2 · d: debía frenar por el NIF: %', v_x; end if;
  if exists (select 1 from public.account_connector where company_id = v_c2) or exists (select 1 from public.conta_erp10_salida_empresa where company_id = v_c2)
     or exists (select 1 from public.conta_despacho_empresa where account_id = v_d and codigo = v_cod_d) then
    raise exception 'PRUEBA ALT2 · d: el freno 2 ha escrito.'; end if;
  -- atar una empresa que no es la del NIF: sigue el freno 2, no se ata a ciegas
  v_x := public.conta_alta_erp10_codigo(v_d, jsonb_set(v_prop, '{elegido,atar_empresa}', to_jsonb(v_c::text)), v_adm);
  if (v_x ->> 'hecho')::boolean or (v_x ->> 'freno')::int <> 2 then raise exception 'PRUEBA ALT2 · d: ató una empresa que no es la del NIF: %', v_x; end if;
  -- atar con un NIF que no está en ninguna empresa: se niega
  begin
    perform public.conta_alta_erp10_codigo(v_d, jsonb_set(jsonb_set(v_prop, '{ficha,tax_id}', '"X0000044D"'), '{elegido,atar_empresa}', to_jsonb(v_c2::text)), v_adm);
    raise exception 'PRUEBA ALT2 · d: ató con un NIF que no es el de la empresa.';
  exception when sqlstate '22023' then null; end;
  v_x := public.conta_alta_erp10_codigo(v_d, jsonb_set(v_prop, '{elegido,atar_empresa}', to_jsonb(v_c2::text)), v_adm);
  if (v_x ->> 'hecho')::boolean is not true or (v_x ->> 'atada')::boolean is not true or (v_x ->> 'company_id')::uuid <> v_c2 then raise exception 'PRUEBA ALT2 · d: no ha atado: %', v_x; end if;
  if (select count(*) from public.company where account_id = v_d) <> v_empresas_antes then raise exception 'PRUEBA ALT2 · d: atar ha creado una empresa.'; end if;
  if not exists (select 1 from public.company where id = v_c2 and legal_name = 'EMPRESA YA EXISTENTE' and setup_step = 'nif')
     or exists (select 1 from public.company_tax_profile where company_id = v_c2) or exists (select 1 from public.company_activity where company_id = v_c2) then
    raise exception 'PRUEBA ALT2 · d: atar ha tocado la ficha, el perfil o las actividades.'; end if;
  if not exists (select 1 from public.account_connector where company_id = v_c2 and external_account_id = v_cod_d and status = 'connected')
     or not exists (select 1 from public.conta_erp10_salida_empresa where company_id = v_c2 and codigo_erp10 = v_cod_d and encendida and not libro_sola)
     or not exists (select 1 from public.conta_despacho_empresa where account_id = v_d and codigo = v_cod_d and company_id = v_c2) then
    raise exception 'PRUEBA ALT2 · d: atar no ha completado conexión, salida y fila.'; end if;
  -- y otra vez: ya está
  v_x := public.conta_alta_erp10_codigo(v_d, jsonb_set(v_prop, '{elegido,atar_empresa}', to_jsonb(v_c2::text)), v_adm);
  if (v_x ->> 'freno')::int <> 1 then raise exception 'PRUEBA ALT2 · d: atar dos veces debía decir «Ya está»: %', v_x; end if;
  raise notice 'PRUEBA ALT2 · d OK';

  -- d2 · atar con la ficha vacía (como la devuelve ALT1 con un freno) y con DOS filas del despacho para la misma empresa
  insert into public.company (account_id, legal_name, tax_id, tax_id_type, entity_kind, fiscal_country, setup_step)
  values (v_d, 'EMPRESA DOS YA EXISTENTE', 'X0000033F', 'nif_es', 'self_employed', 'ES', 'nif') returning id into v_c2;
  insert into public.conta_despacho_empresa (account_id, origen, company_id) values (v_d, 'sumied', v_c2);   -- la de la empresa, sin código
  insert into public.conta_despacho_empresa (account_id, codigo, origen) values (v_d, 'TA33', 'erp10');     -- «Solo en ERP10» con el código
  v_x := public.conta_alta_erp10_codigo(v_d, jsonb_build_object('ok', true, 'ficha', null, 'elegido', jsonb_build_object('codigo', 'ta33', 'nif', 'x-0000033f', 'atar_empresa', v_c2::text)), v_adm);
  if (v_x ->> 'hecho')::boolean is not true or (v_x ->> 'atada')::boolean is not true then raise exception 'PRUEBA ALT2 · d2: no ató con la ficha vacía: %', v_x; end if;
  select count(*) into v_n from public.conta_despacho_empresa where account_id = v_d and (company_id = v_c2 or codigo = 'TA33');
  if v_n <> 1 or not exists (select 1 from public.conta_despacho_empresa where account_id = v_d and company_id = v_c2 and codigo = 'TA33') then
    raise exception 'PRUEBA ALT2 · d2: las dos filas no se han unido en una (%).', v_n; end if;
  -- atar con una propuesta con frenos (ok=false): no
  begin
    perform public.conta_alta_erp10_codigo(v_d, jsonb_build_object('ok', false, 'elegido', jsonb_build_object('codigo', 'ta34', 'nif', 'X0000033F', 'atar_empresa', v_c2::text)), v_adm);
    raise exception 'PRUEBA ALT2 · d2: ató con una propuesta con frenos.';
  exception when sqlstate '22023' then null; end;
  -- código elegido distinto del de la salida: no
  begin
    perform public.conta_alta_erp10_codigo(v_d, jsonb_set(jsonb_set(jsonb_set(v_prop, '{ficha,tax_id}', '"X0000066F"'), '{elegido,codigo}', '"TA66"'), '{salida,codigo_erp10}', '"OTRO1"'), v_adm);
    raise exception 'PRUEBA ALT2 · d2: dejó un código distinto del de la salida.';
  exception when sqlstate '22023' then null; end;
  raise notice 'PRUEBA ALT2 · d2 OK';

  -- d3 · freno 1 por la conexión de otra empresa (sin fila en el despacho) y con el código en minúsculas
  insert into public.company (account_id, legal_name, tax_id, tax_id_type, entity_kind, fiscal_country, setup_step)
  values (v_d, 'EMPRESA TRES YA ATADA', null, 'nif_es', 'self_employed', 'ES', 'nif') returning id into v_c2;
  insert into public.account_connector (account_id, connector_id, scope, company_id, external_account_id, status, config)
  values (v_d, (select id from public.connector where code = 'erp10'), 'company', v_c2, 'TA44', 'connected', '{}'::jsonb);
  v_x := public.conta_alta_erp10_codigo(v_d, jsonb_set(jsonb_set(jsonb_set(v_prop, '{ficha,tax_id}', '"X0000044D"'), '{elegido,codigo}', '"ta44"'), '{salida,codigo_erp10}', '"TA44"'), v_adm);
  if (v_x ->> 'hecho')::boolean or (v_x ->> 'freno')::int <> 1 or (v_x ->> 'company_id')::uuid <> v_c2 then raise exception 'PRUEBA ALT2 · d3: debía frenar por la conexión de otra empresa: %', v_x; end if;
  raise notice 'PRUEBA ALT2 · d3 OK';

  -- e · errores, sin escribir ───────────────────────────────────────────────────────────────────────────────────────────
  select count(*) into v_empresas_antes from public.company where account_id = v_d;
  v_prop := jsonb_set(jsonb_set(jsonb_set(jsonb_set(v_prop, '{ficha,tax_id}', '"X0000055E"'), '{elegido,codigo}', '"TA55"'), '{salida,codigo_erp10}', '"TA55"'), '{ficha,legal_name}', '"PRUEBA ALT, CINCO"');
  declare
    v_casos constant text[][] := array[
      ['encargada',  '42501'], ['simplificada_grande', '22023'], ['sin_territorio', '22023'], ['sin_modalidad', '22023'],
      ['iae_fuera', '22023'], ['modelo_raro', '22023'], ['sin_actividades', '22023'], ['codigo_malo', '22023'], ['con_frenos', '22023']];
    v_caso text[]; v_q uuid; v_pp jsonb;
  begin
    foreach v_caso slice 1 in array v_casos loop
      v_q := case when v_caso[1] = 'encargada' then v_enc else v_adm end;
      v_pp := case v_caso[1]
        when 'simplificada_grande' then jsonb_set(v_prop, '{perfil,puede_elegir_simplificada}', 'false')
        when 'sin_territorio'      then v_prop #- '{elegido,territorio}'
        when 'sin_modalidad'       then v_prop #- '{elegido,regimen}'
        when 'iae_fuera'           then jsonb_set(v_prop, '{actividades,0,iae_code}', '"9_0000"')
        when 'modelo_raro'         then jsonb_set(v_prop, '{elegido,modelos}', '["303","999"]')
        when 'sin_actividades'     then jsonb_set(v_prop, '{actividades}', '[]')
        when 'codigo_malo'         then jsonb_set(v_prop, '{elegido,codigo}', '"TA 55"')
        when 'con_frenos'          then jsonb_set(v_prop, '{ok}', 'false')
        else v_prop end;
      begin
        perform public.conta_alta_erp10_codigo(v_d, v_pp, v_q);
        raise exception 'PRUEBA ALT2 · e: el caso % no debía dar de alta.', v_caso[1];
      exception when others then
        get stacked diagnostics v_msg = message_text;
        if v_msg like 'PRUEBA ALT2%' or sqlstate <> v_caso[2] then raise exception 'PRUEBA ALT2 · e: el caso % dio % (%).', v_caso[1], sqlstate, v_msg; end if;
      end;
    end loop;
  end;
  if (select count(*) from public.company where account_id = v_d) <> v_empresas_antes
     or exists (select 1 from public.conta_despacho_empresa where account_id = v_d and codigo = 'TA55') then
    raise exception 'PRUEBA ALT2 · e: un error ha dejado algo escrito.'; end if;
  -- un administrador de otro despacho tampoco
  begin
    perform public.conta_alta_erp10_codigo(v_d, v_prop, 'c01a0000-0000-4000-8000-0000000000a1'::uuid);
    raise exception 'PRUEBA ALT2 · e: dejó dar de alta a quien no es del despacho.';
  exception when sqlstate '42501' then null; end;
  raise notice 'PRUEBA ALT2 · e OK';

  -- f ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  if has_function_privilege('authenticated', 'public.conta_alta_erp10_codigo(uuid,jsonb,uuid)', 'execute')
     or has_function_privilege('anon', 'public.conta_alta_erp10_codigo(uuid,jsonb,uuid)', 'execute')
     or not has_function_privilege('service_role', 'public.conta_alta_erp10_codigo(uuid,jsonb,uuid)', 'execute') then
    raise exception 'PRUEBA ALT2 · f: la función debe ser solo de service_role.'; end if;
  raise notice 'PRUEBA ALT2 · f OK';
end $$;

-- La vuelta atrás: la función se va y nada más cambia.
\i supabase/vuelta-atras/20261219T0100_euk90a_alt2_alta_erp10_codigo.down.sql
do $$ begin
  if to_regprocedure('public.conta_alta_erp10_codigo(uuid,jsonb,uuid)') is not null then raise exception 'PRUEBA ALT2: la vuelta atrás no quitó la función.'; end if;
end $$;
rollback;

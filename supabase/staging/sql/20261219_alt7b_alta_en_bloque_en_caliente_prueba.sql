-- supabase/staging/sql/20261219_alt7b_alta_en_bloque_en_caliente_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de ALT7b (20261219T2000_h5m0cn_alt7b_alta_en_bloque_en_caliente). Todo en una transacción con ROLLBACK.
-- Con la asesoría de la semilla P01 (…a0; administradora …a1, encargada …a2) y datos INVENTADOS (T11).
-- Nombra lo cambiado: public._conta_estimacion_empresa(uuid), public.conta_alta_erp10_codigo(uuid, jsonb, uuid),
-- public.conta_erp10_cuadre_pendientes(date), public.conta_erp10_cuadre_reservar(date, uuid); y lo nuevo: public.conta_alta_bloque_traer(uuid, text, jsonb).
-- (La prueba de ALT2 a–f, d2 y d3 se vuelve a pasar APARTE y sin tocarla: sin en_prueba_item, ALT2 es la de siempre.)
--
--   g · el pase: service_role sin pase, con el de OTRA empresa, o una persona con el pase puesto a mano → error como hoy; con el suyo, pasa
--   h · ALT2 con en_prueba_item: la salida nace apagada y con el ítem; ítem que no es, otro código o atar → 22023
--   i · conta_alta_bloque_traer: solo service_role, ítem en curso, empresa del ítem; trae recibidas, otros gastos, emitidas, otros ingresos y bienes
--       con la firma «Alta en bloque · OK de …»; las columnas de autoría por uid quedan nulas; otra vez, nada nuevo; el pase no queda puesto
--   j · el cuadre: pendientes y reservar eligen la salida en prueba cuando el ítem ya no está pendiente ni en curso; no la apagada que no está en prueba
--   k · las columnas de autoría que escriben las tres de traer admiten nulos (la consulta a information_schema, pegada)

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ALT7b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA ALT7b: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
  if to_regprocedure('public.conta_alta_erp10_codigo(uuid,jsonb,uuid)') is null or to_regprocedure('public.conta_erp10_cuadre_reservar(date,uuid)') is null then
    raise exception 'PRUEBA ALT7b: faltan ALT2 y CN2 delante.';
  end if;
end $$;

-- El semáforo (SEM1a), ALT7a y, por último, la que se prueba.
\i supabase/migrations/20261219T1200_nawpxz_sem1a_semaforo_autonomos.sql
\i supabase/migrations/20261219T1850_pehk3v_alt7a_alta_en_bloque.sql
\i supabase/migrations/20261219T2000_h5m0cn_alt7b_alta_en_bloque_en_caliente.sql
set local statement_timeout = '120s';

create temp table _t (k text primary key, v text);
grant all on _t to public;

insert into public.conta_semaforo_autonomo (account_id, codigo, nombre, nif, tipo_contabilidad, lectura, leido_en)
select 'd5ac0000-0000-4000-8000-0000000000a0', g::text, 'PRUEBA ALT7b ' || g, 'X00' || g || 'Z', 1,
       jsonb_build_object('actividad', jsonb_build_object('ejercicio', 2026, 'tramo', 2, 'movimientos', (g - 9200) * 10)), now() - interval '1 day'
  from generate_series(9201, 9203) g;

-- Los grupos de estimación 01 (gastos e ingresos), si la base no los trae (inventados, dentro de la transacción).
insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial)
  select t, '01', 'GRUPO DE PRUEBA ALT7b', 'Prueba' from (values ('gastos'), ('ingresos')) v(t)
   where not exists (select 1 from public.conta_grupo_estimacion g where g.tipo = v.t and g.codigo = '01');

-- El lote de 3, por la administradora; el servidor reserva el primero (9201).
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
do $$ declare v_x jsonb; begin
  v_x := public.conta_alta_bloque_crear('d5ac0000-0000-4000-8000-0000000000a0',
    '[{"codigo":"9201","regimen":"simplificada"},{"codigo":"9202","regimen":"simplificada"},{"codigo":"9203","regimen":"normal"}]', 'Dar de alta 3: 9201, 9202, 9203');
  insert into _t values ('lote', v_x ->> 'lote_id');
end $$;
set local request.jwt.claims = '{"role":"service_role"}';
do $$ declare v_r jsonb; begin
  v_r := public.conta_alta_bloque_reservar('2026-12-19 23:30:00+00');
  if v_r ->> 'codigo' <> '9201' then raise exception 'PRUEBA ALT7b · 0: reservó %', v_r; end if;
  insert into _t values ('item', v_r ->> 'item_id');
end $$;

-- h ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0';
  v_adm constant uuid := 'd5ac0000-0000-4000-8000-0000000000a1';
  v_it uuid := (select v::uuid from _t where k = 'item');
  v_prop jsonb; v_x jsonb; v_c uuid; v_otro uuid; v_msg text;
begin
  v_prop := jsonb_build_object('ok', true, 'frenos', '[]'::jsonb, 'avisos', '[]'::jsonb,
    'ficha', jsonb_build_object('legal_name', 'PRUEBA ALT7B, UNO', 'trade_name', 'Prueba Alt7b Uno', 'tax_id', 'X0009201Z', 'poblacion', 'Madrid', 'provincia', 'Madrid'),
    'perfil', jsonb_build_object('puede_elegir_simplificada', true),
    'actividades', jsonb_build_array(
      jsonb_build_object('erp10_number', 1, 'erp10_epigrafe', '844', 'description', 'Prueba de actividad uno', 'iae_code', '1_844', 'kind', 'business',
                         'started_on', '2018-01-01', 'ended_on', '2021-12-31', 'income_group', null, 'expense_group', null, 'vat_regime', null, 'is_main', false),
      jsonb_build_object('erp10_number', 2, 'erp10_epigrafe', '849.5', 'description', 'Prueba de actividad dos', 'iae_code', '1_8495', 'kind', 'business',
                         'started_on', '2022-01-01', 'ended_on', null, 'income_group', '01', 'expense_group', '01', 'vat_regime', null, 'is_main', true)),
    'salida', jsonb_build_object('codigo_erp10', '9201', 'encendida', true, 'libro_sola', false, 'largo_subcuenta', 8),
    'elegido', jsonb_build_object('codigo', '9201', 'regimen', 'simplificada', 'modelos', jsonb_build_array('303', '390', '130'), 'territorio', 'peninsula_baleares'));

  -- Un ítem que no existe, el de otro código y «atar» con el ítem: 22023, y no se escribe nada.
  begin perform public.conta_alta_erp10_codigo(v_d, jsonb_set(v_prop, '{elegido,en_prueba_item}', to_jsonb(gen_random_uuid()::text)), v_adm);
    raise exception 'PRUEBA ALT7b · h: pasó con un ítem que no existe.'; exception when sqlstate '22023' then null; end;
  begin perform public.conta_alta_erp10_codigo(v_d, jsonb_set(jsonb_set(v_prop, '{elegido,en_prueba_item}', to_jsonb(v_it::text)), '{elegido,codigo}', '"9202"'), v_adm);
    raise exception 'PRUEBA ALT7b · h: pasó con el ítem de otro código.'; exception when sqlstate '22023' then null; end;
  begin perform public.conta_alta_erp10_codigo(v_d, jsonb_set(jsonb_set(v_prop, '{elegido,en_prueba_item}', to_jsonb(v_it::text)), '{elegido,atar_empresa}', to_jsonb(gen_random_uuid()::text)), v_adm);
    raise exception 'PRUEBA ALT7b · h: ató en el alta en bloque.'; exception when sqlstate '22023' then null; end;
  -- El ítem de otro código (el 9202 sigue pendiente, no en curso): tampoco.
  begin perform public.conta_alta_erp10_codigo(v_d, jsonb_set(jsonb_set(v_prop, '{elegido,en_prueba_item}',
      to_jsonb((select id::text from public.conta_alta_bloque_item where codigo = '9202'))), '{elegido,codigo}', '"9202"'), v_adm);
    raise exception 'PRUEBA ALT7b · h: pasó con un ítem que no está en curso.'; exception when sqlstate '22023' then null; end;
  if exists (select 1 from public.company where account_id = v_d and tax_id = 'X0009201Z') then raise exception 'PRUEBA ALT7b · h: escribió algo antes de parar.'; end if;

  -- El bueno.
  v_x := public.conta_alta_erp10_codigo(v_d, jsonb_set(v_prop, '{elegido,en_prueba_item}', to_jsonb(v_it::text)), v_adm);
  if (v_x ->> 'hecho')::boolean is not true or (v_x ->> 'en_prueba')::boolean is not true then raise exception 'PRUEBA ALT7b · h: %', v_x; end if;
  v_c := (v_x ->> 'company_id')::uuid;
  if not exists (select 1 from public.conta_erp10_salida_empresa s where s.company_id = v_c and s.encendida = false and s.libro_sola = false
                    and s.en_prueba_item = v_it and s.codigo_erp10 = '9201') then
    raise exception 'PRUEBA ALT7b · h: la salida no nació apagada y en prueba.'; end if;
  if not exists (select 1 from public.account_connector ac join public.connector k on k.id = ac.connector_id where k.code = 'erp10' and ac.company_id = v_c and ac.external_account_id = '9201')
     or not exists (select 1 from public.conta_despacho_empresa where account_id = v_d and codigo = '9201' and company_id = v_c) then
    raise exception 'PRUEBA ALT7b · h: faltan la conexión o la fila del despacho.'; end if;
  insert into _t values ('company', v_c::text);
  if (select company_id from public.conta_alta_bloque_item where id = v_it) is distinct from v_c then raise exception 'PRUEBA ALT7b · h: ALT2 no apuntó la empresa en el ítem.'; end if;
  -- Otra vez el mismo ítem (ya tiene su empresa): no se repite el alta (22023) y nada se enciende.
  begin perform public.conta_alta_erp10_codigo(v_d, jsonb_set(v_prop, '{elegido,en_prueba_item}', to_jsonb(v_it::text)), v_adm);
    raise exception 'PRUEBA ALT7b · h: la segunda alta del mismo ítem pasó.'; exception when sqlstate '22023' then null; end;
  if exists (select 1 from public.conta_erp10_salida_empresa where company_id = v_c and encendida) then raise exception 'PRUEBA ALT7b · h: se encendió.'; end if;
  raise notice 'PRUEBA ALT7b · h OK: la salida nace apagada y en prueba; los malos paran sin escribir';
end $$;

-- g ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0';
  v_c uuid := (select v::uuid from _t where k = 'company');
  v_otra uuid; v_ajena uuid; v_a uuid;
begin
  select id into v_otra from public.company where account_id = v_d and id <> v_c limit 1;
  select id into v_ajena from public.company where account_id <> v_d limit 1;
  -- service_role SIN pase: error, como hoy (P0002).
  begin perform public._conta_estimacion_empresa(v_c); raise exception 'PRUEBA ALT7b · g: service_role sin pase pasó.'; exception when sqlstate 'P0002' then null; end;
  begin perform public.conta_estimacion_traer_erp10(v_c, '[]', '[]', '[]', false, 'x'); raise exception 'PRUEBA ALT7b · g: traer sin pase pasó.'; exception when sqlstate 'P0002' then null; end;
  begin perform public.conta_importar_empresa_erp10_bienes(v_c, '[]', '[]', '[]', '[]'); raise exception 'PRUEBA ALT7b · g: bienes sin pase pasó.'; exception when sqlstate 'P0002' then null; end;
  -- Con el pase de OTRA empresa: error.
  if v_otra is not null then
    perform set_config('sumied.alta_bloque_empresa', v_otra::text, true);
    begin perform public._conta_estimacion_empresa(v_c); raise exception 'PRUEBA ALT7b · g: el pase de otra empresa valió.'; exception when sqlstate 'P0002' then null; end;
  end if;
  -- Con el suyo: pasa y devuelve la cuenta.
  perform set_config('sumied.alta_bloque_empresa', v_c::text, true);
  v_a := public._conta_estimacion_empresa(v_c);
  if v_a is distinct from v_d then raise exception 'PRUEBA ALT7b · g: devolvió %', v_a; end if;
  perform set_config('sumied.alta_bloque_empresa', '', true);
  begin perform public._conta_estimacion_empresa(v_c); raise exception 'PRUEBA ALT7b · g: el pase quitado seguía valiendo.'; exception when sqlstate 'P0002' then null; end;
  -- Una persona con sesión, con el pase puesto a mano para una empresa ajena: como hoy (no es de su cuenta).
  if v_ajena is not null then
    perform set_config('sumied.alta_bloque_empresa', v_ajena::text, true);
    perform set_config('request.jwt.claims', '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
    begin perform public._conta_estimacion_empresa(v_ajena); raise exception 'PRUEBA ALT7b · g: una persona con el pase puesto a mano entró en una empresa ajena.';
    exception when sqlstate 'P0002' then null; end;
    perform set_config('sumied.alta_bloque_empresa', '', true);
  else raise notice 'g · (sin empresa de otra cuenta en la base: no se prueba la ajena)'; end if;
  -- Una persona con sesión, de su propia cuenta: como hoy (administradora sí).
  perform set_config('request.jwt.claims', '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  v_a := public._conta_estimacion_empresa(v_c);
  if v_a is distinct from v_d then raise exception 'PRUEBA ALT7b · g: la administradora no entra como siempre.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  raise notice 'PRUEBA ALT7b · g OK: sin pase, con el de otra empresa o a mano por una persona, error como hoy; con el suyo, pasa';
end $$;

-- i ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Una persona no llama a traer; ni una función que no es de las tres; ni con otra empresa; ni un ítem que no está en curso.
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
do $$ declare v_it uuid := (select v::uuid from _t where k = 'item'); v_c uuid := (select v::uuid from _t where k = 'company'); begin
  begin perform public.conta_alta_bloque_traer(v_it, 'traer_erp10', jsonb_build_object('p_company', v_c)); raise exception 'PRUEBA ALT7b · i: una persona trajo.';
  exception when sqlstate '42501' then null; end;
end $$;
set local request.jwt.claims = '{"role":"service_role"}';
do $$
declare
  v_it uuid := (select v::uuid from _t where k = 'item'); v_c uuid := (select v::uuid from _t where k = 'company');
  v_otro uuid := (select id from public.conta_alta_bloque_item where codigo = '9202');
  v_act jsonb; v_r jsonb; v_r2 jsonb; v_n int; v_firma text;
begin
  begin perform public.conta_alta_bloque_traer(v_it, 'conta_cerrar_mes', jsonb_build_object('p_company', v_c)); raise exception 'PRUEBA ALT7b · i: llamó a otra función.';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_alta_bloque_traer(v_it, 'traer_erp10', jsonb_build_object('p_company', gen_random_uuid())); raise exception 'PRUEBA ALT7b · i: otra empresa.';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_alta_bloque_traer(v_otro, 'traer_erp10', jsonb_build_object('p_company', v_c)); raise exception 'PRUEBA ALT7b · i: ítem que no está en curso.';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_alta_bloque_traer(gen_random_uuid(), 'traer_erp10', jsonb_build_object('p_company', v_c)); raise exception 'PRUEBA ALT7b · i: ítem que no existe.';
  exception when sqlstate 'P0002' then null; end;

  select jsonb_agg(jsonb_build_object('numero', erp10_number, 'actividad_id', id)) into v_act from public.company_activity where company_id = v_c;
  -- Recibidas y otros gastos (sin apuntar la empresa en el ítem todavía: vale la de su salida en prueba).
  v_r := public.conta_alta_bloque_traer(v_it, 'traer_erp10', jsonb_build_object('p_company', v_c, 'p_actividades', v_act,
    'p_recibidas', '[{"ejercicio":2026,"actividad":2,"numero":1,"fecha":"2026-03-02","proveedor":"PROVEEDOR DE PRUEBA 7B","nif":"B00000430","factura":"7B-R1","grupo":"01","tramos":[{"base":40,"pct":21,"cuota":8.4}],"recargo":0,"retencion":null,"total":48.4,"pagada":null,"importe_pagado":null}]'::jsonb,
    'p_otros', '[{"ejercicio":2026,"actividad":2,"numero":1,"fecha":"2026-04-01","proveedor":"","nif":"","grupo":"01","concepto":"Gasto de prueba 7B","importe":12,"pagada":null}]'::jsonb));
  if (v_r -> 'recibidas' ->> 'nuevas')::int <> 1 or (v_r -> 'otros' ->> 'nuevos')::int <> 1 then raise exception 'PRUEBA ALT7b · i: recibidas/otros %', v_r; end if;
  -- Emitidas y otros ingresos.
  v_r := public.conta_alta_bloque_traer(v_it, 'traer_erp10_ingresos', jsonb_build_object('p_company', v_c, 'p_actividades', v_act,
    'p_emitidas', '[{"ejercicio":2026,"actividad":2,"numero":7,"fecha":"2026-07-17","cliente":"CLIENTE DE PRUEBA 7B","nif":"A00000003","factura":"7B-A7","grupo":"01","concepto":"Una emitida","tramos":[{"base":100,"pct":21,"cuota":21}],"recargo":0,"retencion":null,"total":121,"cobrada":null,"importe_cobrado":null}]'::jsonb,
    'p_otros', '[{"ejercicio":2026,"actividad":2,"numero":3,"fecha":"2026-08-01","cliente":"","nif":"","grupo":"01","concepto":"Otro ingreso 7B","importe":9,"cobrada":null}]'::jsonb));
  if (v_r -> 'emitidas' ->> 'nuevas')::int <> 1 or (v_r -> 'otros' ->> 'nuevos')::int <> 1 then raise exception 'PRUEBA ALT7b · i: emitidas/otros ingresos %', v_r; end if;
  -- Bienes.
  v_r := public.conta_alta_bloque_traer(v_it, 'importar_empresa_erp10_bienes', jsonb_build_object('p_company', v_c,
    'p_bienes', '[{"codigo":1,"descripcion":"EQUIPO DE PRUEBA 7B","actividad":2,"fecha_funcionamiento":"2024-02-20","precio":1000,"valor_residual":0,"porcentaje":26,"grupo_tabla":5,"inmaterial":false,"erp10":{"TIP":1}}]'::jsonb));
  if (v_r ->> 'bienes')::int <> 1 then raise exception 'PRUEBA ALT7b · i: bienes %', v_r; end if;

  -- La firma: «Alta en bloque · OK de <nombre> <fecha>»; lo que va por uid, nulo; y el pase no queda puesto.
  v_firma := 'Alta en bloque · OK de Laura Ortega ' || to_char(now() at time zone 'Europe/Madrid', 'DD/MM/YYYY');
  select count(*) into v_n from public.conta_estimacion_grupo where company_id = v_c and cambiado_por is null and cambiado_por_nombre = v_firma;
  if v_n < 1 then raise exception 'PRUEBA ALT7b · i: la firma del grupo no es la de la noche (%).', v_n; end if;
  if exists (select 1 from public.conta_otro_movimiento where company_id = v_c and (creado_por is not null or creado_por_nombre <> v_firma)) then
    raise exception 'PRUEBA ALT7b · i: un otro movimiento sin la firma o con uid.'; end if;
  if exists (select 1 from public.conta_estimacion_bien where company_id = v_c and (creado_por_nombre is distinct from v_firma or cambiado_por_nombre is distinct from v_firma)) then
    raise exception 'PRUEBA ALT7b · i: un bien sin la firma de la noche.'; end if;
  if coalesce(current_setting('sumied.alta_bloque_empresa', true), '') <> '' then raise exception 'PRUEBA ALT7b · i: el pase quedó puesto.'; end if;
  begin perform public._conta_estimacion_empresa(v_c); raise exception 'PRUEBA ALT7b · i: el pase quedó valiendo.'; exception when sqlstate 'P0002' then null; end;

  -- Otra vez, lo mismo: nada nuevo (no duplica).
  v_r2 := public.conta_alta_bloque_traer(v_it, 'traer_erp10', jsonb_build_object('p_company', v_c, 'p_actividades', v_act,
    'p_recibidas', '[{"ejercicio":2026,"actividad":2,"numero":1,"fecha":"2026-03-02","proveedor":"PROVEEDOR DE PRUEBA 7B","nif":"B00000430","factura":"7B-R1","grupo":"01","tramos":[{"base":40,"pct":21,"cuota":8.4}],"recargo":0,"retencion":null,"total":48.4,"pagada":null,"importe_pagado":null}]'::jsonb));
  if (v_r2 -> 'recibidas' ->> 'nuevas')::int <> 0 then raise exception 'PRUEBA ALT7b · i: la segunda duplicó %', v_r2; end if;
  raise notice 'PRUEBA ALT7b · i OK: recibidas, otros gastos, emitidas, otros ingresos y bienes con la firma de la noche; otra vez, nada nuevo; el pase no queda';
end $$;

-- j ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  v_it uuid := (select v::uuid from _t where k = 'item'); v_c uuid := (select v::uuid from _t where k = 'company');
  v_noche date := '2026-12-20'; v_n int; v_apagada uuid; v_r jsonb;
begin
  -- Con el ítem EN CURSO (a medio traer): ni pendientes ni reservar (cuadrar ahora) la eligen.
  if exists (select 1 from public.conta_erp10_cuadre_pendientes(v_noche) p where p.company_id = v_c) then raise exception 'PRUEBA ALT7b · j: la cuadró a medio traer (pendientes).'; end if;
  if public.conta_erp10_cuadre_reservar(v_noche, v_c) is not null then raise exception 'PRUEBA ALT7b · j: la cuadró a medio traer (reservar).'; end if;
  -- Los cuatro pasos hechos: el ítem pasa a en_prueba; ahora sí.
  perform public.conta_alta_bloque_apuntar(v_it, jsonb_build_object('company_id', v_c, 'pasos',
    '{"alta":{"ok":true,"n":1},"recibidas":{"ok":true,"n":1},"ingresos":{"ok":true,"n":2},"bienes":{"ok":true,"n":1}}'::jsonb));
  if (select estado from public.conta_alta_bloque_item where id = v_it) <> 'en_prueba' then raise exception 'PRUEBA ALT7b · j: el ítem no está en prueba.'; end if;
  if not exists (select 1 from public.conta_erp10_cuadre_pendientes(v_noche) p where p.company_id = v_c) then raise exception 'PRUEBA ALT7b · j: pendientes no elige la salida en prueba.'; end if;
  v_r := public.conta_erp10_cuadre_reservar(v_noche, v_c);
  if v_r is null or (v_r ->> 'company_id')::uuid <> v_c then raise exception 'PRUEBA ALT7b · j: reservar no elige la salida en prueba: %', v_r; end if;
  -- Una salida APAGADA que no está en prueba (como las de siempre): no.
  select id into v_apagada from public.company where account_id = 'd5ac0000-0000-4000-8000-0000000000a0' and id <> v_c
     and not exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = company.id) limit 1;
  if v_apagada is not null then
    insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde)
      values (v_apagada, 'd5ac0000-0000-4000-8000-0000000000a0', false, '9299', 8, '2026-01-01');
    insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
      select 'd5ac0000-0000-4000-8000-0000000000a0', v_apagada, tipo, ejercicio, actividad, numero, documento_id, como from public.conta_estimacion_erp10 where company_id = v_c limit 1;
    if exists (select 1 from public.conta_erp10_cuadre_pendientes(v_noche) p where p.company_id = v_apagada) then raise exception 'PRUEBA ALT7b · j: eligió una salida apagada que no está en prueba.'; end if;
    if public.conta_erp10_cuadre_reservar(v_noche, v_apagada) is not null then raise exception 'PRUEBA ALT7b · j: reservar eligió una apagada que no está en prueba.'; end if;
  else raise notice 'j · (sin otra empresa libre del despacho: no se prueba la apagada)'; end if;
  raise notice 'PRUEBA ALT7b · j OK: el cuadre elige la salida en prueba (no a medio traer) y no la apagada que no lo está';
end $$;

-- l ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Sin en_prueba_item, ALT2 es la de siempre: la salida nace ENCENDIDA y sin marca.
do $$
declare v_x jsonb; v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0';
begin
  v_x := public.conta_alta_erp10_codigo(v_d, jsonb_build_object('ok', true, 'frenos', '[]'::jsonb, 'avisos', '[]'::jsonb,
    'ficha', jsonb_build_object('legal_name', 'PRUEBA ALT7B, DOS', 'tax_id', 'X0009202Z'),
    'perfil', jsonb_build_object('puede_elegir_simplificada', true),
    'actividades', jsonb_build_array(jsonb_build_object('erp10_number', 1, 'erp10_epigrafe', '844', 'description', 'Prueba', 'iae_code', '1_844', 'kind', 'business',
                         'started_on', '2022-01-01', 'ended_on', null, 'is_main', true)),
    'salida', jsonb_build_object('codigo_erp10', '9202', 'encendida', true, 'libro_sola', false, 'largo_subcuenta', 8),
    'elegido', jsonb_build_object('codigo', '9202', 'regimen', 'simplificada', 'modelos', jsonb_build_array('303'), 'territorio', 'peninsula_baleares')), 'd5ac0000-0000-4000-8000-0000000000a1');
  if (v_x ->> 'hecho')::boolean is not true or (v_x ->> 'en_prueba')::boolean is not false then raise exception 'PRUEBA ALT7b · l: %', v_x; end if;
  if not exists (select 1 from public.conta_erp10_salida_empresa s where s.company_id = (v_x ->> 'company_id')::uuid and s.encendida and s.en_prueba_item is null and not s.libro_sola) then
    raise exception 'PRUEBA ALT7b · l: sin ítem la salida no nació encendida y sin marca.'; end if;
  raise notice 'PRUEBA ALT7b · l OK: sin en_prueba_item, ALT2 enciende la salida como siempre';
end $$;

-- k ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
select table_name, column_name, is_nullable from information_schema.columns
 where table_schema = 'public' and ((table_name = 'conta_estimacion_grupo' and column_name in ('cambiado_por', 'cambiado_por_nombre'))
    or (table_name = 'conta_otro_movimiento' and column_name in ('creado_por', 'creado_por_nombre', 'cambiado_por_nombre'))
    or (table_name = 'conta_estimacion_emitida' and column_name in ('creado_por', 'creado_por_nombre'))
    or (table_name = 'conta_estimacion_bien' and column_name in ('creado_por_nombre', 'cambiado_por_nombre'))
    or (table_name = 'conta_estimacion_personal' and column_name = 'creado_por_nombre'))
 order by 1, 2;
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and is_nullable = 'NO'
      and ((table_name = 'conta_estimacion_grupo' and column_name = 'cambiado_por')
        or (table_name = 'conta_otro_movimiento' and column_name = 'creado_por')
        or (table_name = 'conta_estimacion_emitida' and column_name = 'creado_por'))) then
    raise exception 'PRUEBA ALT7b · k: una columna de autoría por uid no admite nulos.'; end if;
  raise notice 'PRUEBA ALT7b · k OK: las columnas de autoría admiten nulos';
end $$;

do $$ begin raise notice 'PRUEBA ALT7b: todo bien (se deshace).'; end $$;
rollback;

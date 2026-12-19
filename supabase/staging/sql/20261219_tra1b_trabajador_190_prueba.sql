-- supabase/staging/sql/20261219_tra1b_trabajador_190_prueba.sql
--
-- SOLO STAGING. Prueba del TRA1b (20261219T2100, rama claude/project-thread-bagk4s). Todo en una transacción con ROLLBACK.
-- Empresa de la gestoría de ejemplo, datos inventados (T11), año 2026. Comprueba: ficha (alta, NIF malo, NIF repetido), meses por
-- persona, el 190 con una línea clave A por persona (año de nacimiento, gastos = cotización, situación y contrato), lo que el
-- libro de personal declara y no está repartido queda «sin trabajador», y un 190 presentado cierra el año.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA TRA1b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_estimacion_trabajador_guardar(uuid,jsonb)') is null then raise exception 'PRUEBA TRA1b · 0: falta la 20261219T2100 delante.'; end if;
  if position('situacion_familiar' in pg_get_functiondef('public.conta_impuesto_190_fichero(uuid,uuid)'::regprocedure)) = 0 then
    raise exception 'PRUEBA TRA1b · 0: conta_impuesto_190_fichero no pasa la situación familiar y el contrato.'; end if;
  if to_regprocedure('public.conta_estimacion_personal_guardar(uuid,jsonb)') is null then raise exception 'PRUEBA TRA1b · 0: falta TRA1a (20261219T2000).'; end if;
end $$;
set local statement_timeout = '120s';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  act constant uuid := 'a2e20000-0000-4000-8000-0000000000a3';
  v jsonb; t1 uuid; t2 uuid; dec uuid; l jsonb; ok boolean; n int; b01 numeric; b02 numeric; b03 numeric;
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, vat_regime, income_group, expense_group)
  values (act, a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA TRA1B',
          not exists (select 1 from public.company_activity where company_id = emp and is_main), 'general', '01', '18');
  delete from public.tax_return where company_id = emp and form_code in ('111', '190');
  delete from public.tax_obligation where company_id = emp and form_code in ('111', '190');
  insert into public.tax_obligation (account_id, company_id, form_code, cadence, active, origin, why, reason, valid_from, payment_mode)
  select a, emp, f, case when f = '190' then 'annual' else 'quarterly' end, true, 'added', 'Prueba TRA1b', 'Prueba TRA1b', '2020-01-01', 'none'
    from unnest(array['111', '190']) f;
  delete from public.conta_estimacion_trabajador where company_id = emp;
  delete from public.conta_estimacion_personal where company_id = emp and ejercicio = 2026;
  delete from public.conta_modelo_fraccionado where company_id = emp and ejercicio = 2026 and modelo = '130';

  -- Lo de partida del 190.
  v := public.conta_impuesto_190_calcular(emp, 2026);
  b01 := (v#>>'{casillas,01}')::numeric; b02 := (v#>>'{casillas,02}')::numeric; b03 := (v#>>'{casillas,03}')::numeric;

  -- 1 · Fichas
  v := public.conta_estimacion_trabajador_guardar(emp, jsonb_build_object('nif', '12345678z', 'nombre', 'Trabajadora inventada Uno', 'anio_nacimiento', 1990,
        'provincia', '28', 'situacion_familiar', '1', 'contrato', '1'));
  t1 := (v->>'id')::uuid;
  v := public.conta_estimacion_trabajador_guardar(emp, jsonb_build_object('nif', '87654321X', 'nombre', 'Trabajador inventado Dos', 'anio_nacimiento', 1985, 'provincia', '28'));
  t2 := (v->>'id')::uuid;
  ok := false; begin perform public.conta_estimacion_trabajador_guardar(emp, jsonb_build_object('nif', '12345678Z', 'nombre', 'Otro', 'anio_nacimiento', 1990, 'provincia', '28'));
  exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA TRA1b · 1a: un NIF repetido debe fallar.'; end if;
  ok := false; begin perform public.conta_estimacion_trabajador_guardar(emp, jsonb_build_object('nif', '12345678A', 'nombre', 'Otro', 'anio_nacimiento', 1990, 'provincia', '28'));
  exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA TRA1b · 1b: un NIF con letra mala debe fallar.'; end if;

  -- 2 · Libro de personal (el agregado del 111): 2 personas, mayo y junio, base 3.000 y retención 200 cada mes.
  perform public.conta_estimacion_personal_guardar(emp, jsonb_build_object('actividad_id', act, 'ejercicio', 2026, 'mes', 5, 'trabajadores', 2,
        'sueldo', 3000, 'base_irpf', 3000, 'cuota_irpf', 200, 'seguridad_social', 900));
  perform public.conta_estimacion_personal_guardar(emp, jsonb_build_object('actividad_id', act, 'ejercicio', 2026, 'mes', 6, 'trabajadores', 2,
        'sueldo', 3000, 'base_irpf', 3000, 'cuota_irpf', 200, 'seguridad_social', 900));
  -- Y los meses por persona: la 1 cobra 2.000 con 150, el 2 cobra 1.000 con 50, en los dos meses; cotizan 130 y 65.
  v := public.conta_estimacion_trabajador_meses_guardar(emp, t1, 2026, jsonb_build_array(
        jsonb_build_object('mes', 5, 'bruto', 2000, 'retencion', 150, 'cotizacion', 130), jsonb_build_object('mes', 6, 'bruto', 2000, 'retencion', 150, 'cotizacion', 130)));
  v := public.conta_estimacion_trabajador_meses_guardar(emp, t2, 2026, jsonb_build_array(
        jsonb_build_object('mes', 5, 'bruto', 1000, 'retencion', 50, 'cotizacion', 65), jsonb_build_object('mes', 6, 'bruto', 1000, 'retencion', 50, 'cotizacion', 65)));
  if (v->>'repartido_base')::numeric <> 6000 or (v->>'libro_base')::numeric <> 6000 then raise exception 'PRUEBA TRA1b · 2a: lo repartido y el libro: %', v; end if;
  ok := false; begin perform public.conta_estimacion_trabajador_meses_guardar(emp, t1, 2026, jsonb_build_array(jsonb_build_object('mes', 7, 'bruto', 10, 'retencion', 20)));
  exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA TRA1b · 2b: retención mayor que lo percibido debe fallar.'; end if;

  -- 3 · El 190: dos líneas clave A más, nada sin trabajador.
  v := public.conta_impuesto_190_calcular(emp, 2026);
  dec := (v->>'declaracion')::uuid;
  if (v#>>'{casillas,01}')::numeric <> b01 + 2 or (v#>>'{casillas,02}')::numeric <> b02 + 6000 or (v#>>'{casillas,03}')::numeric <> b03 + 400 then
    raise exception 'PRUEBA TRA1b · 3a: el 190 sube 2 perceptores, 6.000 y 400: % (antes % % %)', v->'casillas', b01, b02, b03; end if;
  select frozen into l from public.tax_return_line where tax_return_id = dec and frozen->>'nif' = '12345678Z';
  if l is null or l->>'clave' <> 'A' or (l->>'integra')::numeric <> 4000 or (l->>'retenciones')::numeric <> 300 or (l->>'gastos')::numeric <> 260
     or (l->>'anio_nacimiento')::int <> 1990 or l->>'situacion_familiar' <> '1' or l->>'contrato' <> '1' or l->>'provincia' <> '28' then
    raise exception 'PRUEBA TRA1b · 3b: la línea de la persona 1: %', l; end if;
  select count(*) into n from public.tax_return_line where tax_return_id = dec and coalesce((frozen->>'sin_trabajador')::boolean, false) and frozen->>'clave' = 'A';
  if n <> 0 then raise exception 'PRUEBA TRA1b · 3c: no debe quedar nada sin trabajador (%).', n; end if;

  -- 4 · El libro declara 1.000 más en agosto sin repartir: queda «sin trabajador» y payroll_190 da error.
  perform public.conta_estimacion_personal_guardar(emp, jsonb_build_object('actividad_id', act, 'ejercicio', 2026, 'mes', 8, 'trabajadores', 1,
        'sueldo', 1000, 'base_irpf', 1000, 'cuota_irpf', 100));
  v := public.conta_impuesto_190_calcular(emp, 2026);
  dec := (v->>'declaracion')::uuid;
  select frozen into l from public.tax_return_line where tax_return_id = dec and coalesce((frozen->>'sin_trabajador')::boolean, false) and frozen->>'clave' = 'A';
  if l is null or (l->>'integra')::numeric <> 1000 or (l->>'retenciones')::numeric <> 100 then raise exception 'PRUEBA TRA1b · 4a: lo no repartido queda sin trabajador: %', l; end if;
  if not exists (select 1 from public.tax_return_check where tax_return_id = dec and check_key = 'payroll_190' and result = 'error') then
    raise exception 'PRUEBA TRA1b · 4b: payroll_190 debe dar error con lo sin repartir.'; end if;

  -- 5 · Un 190 presentado cierra el año.
  update public.tax_return set status = 'filed', filed_at = now(), filed_via = 'outside', aeat_csv = 'TRA1BPRUEBA' where id = dec;
  ok := false; begin perform public.conta_estimacion_trabajador_meses_guardar(emp, t1, 2026, jsonb_build_array(jsonb_build_object('mes', 9, 'bruto', 10)));
  exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA TRA1b · 5a: con el 190 presentado no se guardan meses.'; end if;
  ok := false; begin perform public.conta_estimacion_trabajador_borrar(emp, t1);
  exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA TRA1b · 5b: con el 190 presentado no se borra al trabajador.'; end if;
  raise notice 'PRUEBA TRA1b: comprobaciones en verde';
end $$;
rollback;

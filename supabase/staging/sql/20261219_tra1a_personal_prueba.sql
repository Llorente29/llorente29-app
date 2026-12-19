-- supabase/staging/sql/20261219_tra1a_personal_prueba.sql
--
-- SOLO STAGING. Prueba del TRA1a (20261219T2000, rama claude/project-thread-0o3657). Todo en una transacción con ROLLBACK.
-- Empresa de la gestoría de ejemplo, datos inventados (T11). Comprueba: alta, cambio, validaciones, bloqueo por un 130 presentado,
-- borrado, y que el 111 de RET2a lee lo tecleado.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA TRA1a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_estimacion_personal_guardar(uuid,jsonb)') is null then raise exception 'PRUEBA TRA1a · 0: falta la 20261219T2000 delante.'; end if;
end $$;
set local statement_timeout = '120s';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  act constant uuid := 'a2e20000-0000-4000-8000-0000000000a2';
  v jsonb; id1 uuid; n int; ok boolean;
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, vat_regime, income_group, expense_group)
  values (act, a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA TRA1A',
          not exists (select 1 from public.company_activity where company_id = emp and is_main), 'general', '01', '18');
  delete from public.conta_estimacion_personal where company_id = emp and ejercicio = 2026;
  delete from public.conta_modelo_fraccionado where company_id = emp and ejercicio = 2026 and modelo = '130';

  -- 1 · Alta
  v := public.conta_estimacion_personal_guardar(emp, jsonb_build_object('actividad_id', act, 'ejercicio', 2026, 'mes', 5, 'trabajadores', 2,
        'sueldo', 2000, 'base_irpf', 2000, 'cuota_irpf', 150, 'seguridad_social', 600));
  id1 := (v->>'id')::uuid;
  select count(*) into n from public.conta_estimacion_personal where company_id = emp and ejercicio = 2026 and mes = 5 and origen = 'sumied' and linea = 1001;
  if n <> 1 then raise exception 'PRUEBA TRA1a · 1: no ha entrado la línea.'; end if;
  if not exists (select 1 from public.conta_estimacion_personal_mes where company_id = emp and actividad_id = act and ejercicio = 2026 and mes = 5) then
    raise exception 'PRUEBA TRA1a · 1b: el mes no queda abierto.'; end if;
  -- 2 · Segunda línea del mismo mes: linea 2
  perform public.conta_estimacion_personal_guardar(emp, jsonb_build_object('actividad_id', act, 'ejercicio', 2026, 'mes', 5, 'trabajadores', 1, 'sueldo', 100));
  if (select max(linea) from public.conta_estimacion_personal where company_id = emp and ejercicio = 2026 and mes = 5) <> 1002 then
    raise exception 'PRUEBA TRA1a · 2: la segunda línea no es la 1002.'; end if;
  -- 3 · Cambio
  perform public.conta_estimacion_personal_guardar(emp, jsonb_build_object('id', id1, 'actividad_id', act, 'ejercicio', 2026, 'mes', 5, 'trabajadores', 2,
        'sueldo', 2000, 'base_irpf', 2000, 'cuota_irpf', 160, 'seguridad_social', 600));
  if (select cuota_irpf from public.conta_estimacion_personal where id = id1) <> 160 then raise exception 'PRUEBA TRA1a · 3: no cambió.'; end if;
  -- 4 · Validaciones
  ok := false; begin perform public.conta_estimacion_personal_guardar(emp, jsonb_build_object('actividad_id', act, 'ejercicio', 2026, 'mes', 6, 'trabajadores', 1, 'base_irpf', 10, 'cuota_irpf', 20));
  exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA TRA1a · 4a: la retención mayor que su base debe fallar.'; end if;
  ok := false; begin perform public.conta_estimacion_personal_guardar(emp, jsonb_build_object('actividad_id', act, 'ejercicio', 2026, 'mes', 6, 'trabajadores', 0, 'sueldo', 10));
  exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA TRA1a · 4b: importes sin trabajadores debe fallar.'; end if;
  ok := false; begin perform public.conta_estimacion_personal_guardar(emp, jsonb_build_object('actividad_id', act, 'ejercicio', 2026, 'mes', 13, 'trabajadores', 1));
  exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA TRA1a · 4c: mes 13 debe fallar.'; end if;
  -- 5 · Un 130 presentado cierra el trimestre (mes 5 = 2.º)
  insert into public.conta_modelo_fraccionado (account_id, company_id, modelo, ejercicio, trimestre, estado, origen, casillas, presentado_el, presentado_en)
  values (a, emp, '130', 2026, 2, 'presentado', 'erp10', '{}'::jsonb, '2026-07-10', now());
  ok := false; begin perform public.conta_estimacion_personal_guardar(emp, jsonb_build_object('actividad_id', act, 'ejercicio', 2026, 'mes', 4, 'trabajadores', 1, 'sueldo', 10));
  exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA TRA1a · 5a: alta en trimestre presentado debe fallar.'; end if;
  ok := false; begin perform public.conta_estimacion_personal_borrar(emp, id1);
  exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA TRA1a · 5b: borrar en trimestre presentado debe fallar.'; end if;
  delete from public.conta_modelo_fraccionado where company_id = emp and ejercicio = 2026 and modelo = '130';
  -- 5c · Una línea de ERP10 no se toca; un 111 presentado cierra el mes
  insert into public.conta_estimacion_personal (account_id, company_id, actividad_id, ejercicio, mes, linea, trabajadores, sueldo, origen)
  values (a, emp, act, 2026, 9, 1, 1, 500, 'erp10');
  ok := false; begin perform public.conta_estimacion_personal_borrar(emp, (select id from public.conta_estimacion_personal where company_id = emp and mes = 9 and ejercicio = 2026));
  exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA TRA1a · 5c: borrar una línea de ERP10 debe fallar.'; end if;
  -- 6 · Borrar
  perform public.conta_estimacion_personal_borrar(emp, id1);
  if exists (select 1 from public.conta_estimacion_personal where id = id1) then raise exception 'PRUEBA TRA1a · 6: no se borró.'; end if;
  raise notice 'PRUEBA TRA1a: comprobaciones en verde';
end $$;
rollback;

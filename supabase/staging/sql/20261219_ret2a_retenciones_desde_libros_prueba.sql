-- supabase/staging/sql/20261219_ret2a_retenciones_desde_libros_prueba.sql
--
-- SOLO STAGING. Prueba del RET2a (20261219T1600 y 1601, rama claude/project-thread-484e8g), que el ensayo pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK. Empresa de la gestoría de ejemplo, datos inventados (T11), en el 1T de
-- 2027 (un periodo sin nada suyo).
--   1. En estimación: recibidas guardadas en los libros con retención (dos de un profesional al 15 %, una de ellas un abono;
--      otra de un profesional que empieza al 7 %; un alquiler al 19 % sin base escrita: la base sale de lo retenido ÷ 19 %;
--      ), una sin guardar (no entra; sale en el aviso), una del trimestre siguiente (no entra) y el
--      libro de personal de enero y febrero. El lector da 'origen' libros y sus sumas, una a una.
--   2. El 111 y el 115 calculados: casillas [01]–[03], [07]–[09], [28], [30] y [01]–[03], [05], y lo comprobado.
--   3. La misma empresa en plan general: el lector vuelve al diario ('origen' diario).
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA RET2a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if position('RET2a' in pg_get_functiondef('public.conta_impuesto_retenciones_diario(uuid,integer,text)'::regprocedure)) = 0
     or position('RET2a' in pg_get_functiondef('public.conta_impuesto_retenciones_calcular(uuid,integer,text,text)'::regprocedure)) = 0 then
    raise exception 'PRUEBA RET2a · 0: faltan la 20261219T1600 y la 1601 delante.';
  end if;
end $$;
set local statement_timeout = '60s';
-- La persona de la gestoría de ejemplo (puede ver y calcular los impuestos de la empresa), como en la prueba del IVA1.
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  act constant uuid := 'a2e20000-0000-4000-8000-0000000000a1';
  r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); r3 uuid := gen_random_uuid(); r4 uuid := gen_random_uuid();
  r5 uuid := gen_random_uuid(); r6 uuid := gen_random_uuid(); r7 uuid := gen_random_uuid();
  w_pro uuid; w_ini uuid; w_alq uuid; d jsonb; s jsonb; v jsonb; dec uuid; caja jsonb; n int;
begin
  select id into w_pro from public.withholding_rate where code = 'profesional' and is_system;
  select id into w_ini from public.withholding_rate where code = 'profesional_inicio' and is_system;
  select id into w_alq from public.withholding_rate where code = 'alquiler' and is_system;
  if w_pro is null or w_ini is null or w_alq is null then raise exception 'PRUEBA RET2a · 0: faltan tipos de retención del sistema.'; end if;

  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, vat_regime, income_group, expense_group)
  values (act, a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA RET2A',
          not exists (select 1 from public.company_activity where company_id = emp and is_main), 'general', '01', '18');
  -- El 111 y el 115 en sus modelos, trimestrales (todo vuelve atrás con el ROLLBACK).
  delete from public.tax_return where company_id = emp and form_code in ('111', '115');
  delete from public.tax_obligation where company_id = emp and form_code in ('111', '115');
  insert into public.tax_obligation (account_id, company_id, form_code, cadence, active, origin, why, reason, valid_from, payment_mode)
  select a, emp, f, 'quarterly', true, 'added', 'Prueba RET2a', 'Prueba RET2a', '2020-01-01', 'none' from unnest(array['111', '115']) f;

  insert into public.supplier_invoice (id, account_id, company_id, doc_kind, status, invoice_number, invoice_date, issuer_name, issuer_tax_id,
                                       tax_base_total, tax_total, grand_total, withholding_rate_id, withholding_base, withholding_amount, created_at)
  values (r1, a, emp, 'invoice',     'aprobada', 'RET2A-R1', '2027-01-20', 'Profesional inventado uno', 'B00000011', 1000, 210, 1060, w_pro, 1000, 150, '2027-01-21'),
         (r2, a, emp, 'credit_note', 'aprobada', 'RET2A-R2', '2027-02-01', 'Profesional inventado uno', 'B00000011', 100, 21, 106, w_pro, 100, 15, '2027-02-02'),
         (r3, a, emp, 'invoice',     'aprobada', 'RET2A-R3', '2027-02-10', 'Profesional inventado dos', '00000012T', 500, 105, 570, w_ini, 500, 35, '2027-02-11'),
         (r4, a, emp, 'invoice',     'aprobada', 'RET2A-R4', '2027-03-01', 'Arrendador inventado', 'B00000013', 1000, 210, 1020, w_alq, null, 190, '2027-03-02'),
         (r6, a, emp, 'invoice',     'en_revision', 'RET2A-R6', '2027-03-10', 'Profesional sin guardar', 'B00000015', 300, 63, 318, w_pro, 300, 45, '2027-03-11'),
         (r7, a, emp, 'invoice',     'aprobada', 'RET2A-R7', '2027-03-28', 'Profesional que llega tarde', 'B00000016', 400, 84, 424, w_pro, 400, 60, '2027-04-03');
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo)
  select a, emp, 'recibida', x, '07' from unnest(array[r1, r2, r3, r4, r7]) x;
  insert into public.conta_estimacion_llegada (documento_id, account_id, company_id, llegada_en, medida)
  values (r1, a, emp, '2027-01-21 10:00+01', 'al_guardar'), (r2, a, emp, '2027-02-02 10:00+01', 'al_guardar'),
         (r3, a, emp, '2027-02-11 10:00+01', 'al_guardar'), (r4, a, emp, '2027-03-02 10:00+01', 'al_guardar'),
         (r7, a, emp, '2027-04-03 10:00+02', 'al_guardar')
  -- La recibida nace con su llegada (hoy): aquí se fija la de la prueba.
  on conflict (documento_id) do update set llegada_en = excluded.llegada_en, medida = excluded.medida;
  -- Libro de personal: enero 2 trabajadores, febrero 3 (marzo sin nómina con IRPF).
  insert into public.conta_estimacion_personal (account_id, company_id, actividad_id, ejercicio, mes, linea, trabajadores, sueldo, base_irpf, cuota_irpf)
  values (a, emp, act, 2027, 1, 1, 2, 3000, 3000, 300), (a, emp, act, 2027, 2, 1, 3, 4500, 4500, 420.50);

  -- 1 · El lector.
  d := public.conta_impuesto_retenciones_diario(emp, 2027, '1T');
  s := d->'sumas';
  if d->>'origen' <> 'libros' then raise exception 'PRUEBA RET2a · 1a: en estimación el lector lee los libros: %', d->>'origen'; end if;
  if (s#>>'{111_profesional,retenido}')::numeric <> 170 or (s#>>'{111_profesional,base}')::numeric <> 1400 or (s#>>'{111_profesional,perceptores}')::int <> 2 then
    raise exception 'PRUEBA RET2a · 1b: profesionales 150 − 15 + 35 = 170 de 1.000 − 100 + 500 = 1.400, 2 perceptores: %', s->'111_profesional'; end if;
  if (s#>>'{115,retenido}')::numeric <> 190 or (s#>>'{115,base}')::numeric <> 1000 or (s#>>'{115,perceptores}')::int <> 1 then
    raise exception 'PRUEBA RET2a · 1c: alquiler 190, base 190 ÷ 19 %% = 1.000, 1 arrendador: %', s->'115'; end if;
  if (s#>>'{111_nomina,retenido}')::numeric <> 720.50 or (s#>>'{111_nomina,base}')::numeric <> 7500 or (s#>>'{111_nomina,perceptores}')::int <> 3 then
    raise exception 'PRUEBA RET2a · 1d: nóminas 300 + 420,50 de 7.500, 3 trabajadores (el mes con más): %', s->'111_nomina'; end if;
  if (s#>>'{sin_modelo,asientos}')::int <> 0 then
    raise exception 'PRUEBA RET2a · 1e: ninguna sin tipo (la base no admite retención sin tipo): %', s->'sin_modelo'; end if;

  -- 2 · El 111 y el 115.
  v := public.conta_impuesto_retenciones_calcular(emp, 2027, '1T', '111');
  dec := (v->>'declaracion')::uuid; caja := v->'casillas';
  if v->>'origen' <> 'libros' or coalesce((v->>'falta_perceptores')::boolean, true) then raise exception 'PRUEBA RET2a · 2a: 111 desde los libros, sin falta de [01]: %', v; end if;
  if (caja->>'01')::numeric <> 3 or (caja->>'02')::numeric <> 7500 or (caja->>'03')::numeric <> 720.50 or (caja->>'07')::numeric <> 2
     or (caja->>'08')::numeric <> 1400 or (caja->>'09')::numeric <> 170 or (caja->>'28')::numeric <> 890.50 or (caja->>'30')::numeric <> 890.50 then
    raise exception 'PRUEBA RET2a · 2b: casillas del 111: %', caja; end if;
  select count(*) into n from public.tax_return_check where tax_return_id = dec and check_key = 'withholding_unclassified' and result = 'ok' and title like 'Cada factura con retención%';
  if n <> 1 then raise exception 'PRUEBA RET2a · 2c: cada factura con retención tiene su tipo (texto de los libros).'; end if;
  select count(*) into n from public.tax_return_check where tax_return_id = dec and check_key = 'mail_invoices_missing' and result = 'warning' and title like '1 factura recibida del periodo no está guardada%';
  if n <> 1 then raise exception 'PRUEBA RET2a · 2d: la recibida sin guardar sale en el aviso.'; end if;
  select count(*) into n from public.tax_return_line where tax_return_id = dec and frozen->>'origen' = 'libros';
  if n <> 5 then raise exception 'PRUEBA RET2a · 2e: 5 líneas del 111 desde los libros (3 recibidas + 2 meses): %', n; end if;
  v := public.conta_impuesto_retenciones_calcular(emp, 2027, '1T', '115');
  caja := v->'casillas';
  if (caja->>'01')::numeric <> 1 or (caja->>'02')::numeric <> 1000 or (caja->>'03')::numeric <> 190 or (caja->>'05')::numeric <> 190 or v->>'resultado' <> 'to_pay' then
    raise exception 'PRUEBA RET2a · 2f: casillas del 115: %', v; end if;

  -- 3 · En plan general, el diario de siempre.
  update public.company_tax_profile set tax_regime = null where company_id = emp;
  d := public.conta_impuesto_retenciones_diario(emp, 2027, '1T');
  if d->>'origen' <> 'diario' or (d#>>'{sumas,111_profesional,retenido}')::numeric <> 0 then
    raise exception 'PRUEBA RET2a · 3: en plan general, el diario (sin las recibidas de los libros): %', d->'sumas'; end if;
  raise notice 'PRUEBA RET2a: comprobaciones en verde';
end $$;
rollback;

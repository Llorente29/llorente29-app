-- supabase/staging/sql/20261219_ret2c_190_180_prueba.sql
--
-- SOLO STAGING. Prueba del RET2c (20261219T1900, rama claude/project-thread-ec3ly3), que el ensayo pone delante en la misma
-- sesión (y la 1600/1601 de RET2a ya están). Todo en una transacción con ROLLBACK. Empresa de la gestoría de ejemplo, datos
-- inventados (T11), en 2026 (el 190 y el 180 no admiten un año que no ha empezado): lo que ya hubiera se mide antes y se
-- compara la diferencia.
--   1. En estimación: dos recibidas de un profesional (una factura de 1.000 al 15 % y un abono de 100) y un alquiler al 19 %
--      sin base escrita, guardadas en los libros; cada proveedor con su ficha (NIF, nombre, código postal).
--   2. El 190: una línea clave G del profesional con su NIF, el nombre de su ficha, la provincia 08, 900 y 135, origen «libros».
--   3. El 180: una línea del arrendador con 1.000 de base, 190 retenidos, el 19 %, la provincia 28; sin inmueble, «lease_180» error.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA RET2c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if position('RET2c' in pg_get_functiondef('public.conta_impuesto_190_calcular(uuid,integer)'::regprocedure)) = 0
     or position('RET2c' in pg_get_functiondef('public.conta_impuesto_180_calcular(uuid,integer)'::regprocedure)) = 0 then
    raise exception 'PRUEBA RET2c · 0: falta la 20261219T1900 delante.';
  end if;
end $$;
set local statement_timeout = '120s';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  act constant uuid := 'a2e20000-0000-4000-8000-0000000000a1';
  r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); r4 uuid := gen_random_uuid();
  w_pro uuid; w_alq uuid; v jsonb; dec uuid; l jsonb; n0 int; n int; b02 numeric; b03 numeric; b01 numeric; x jsonb;
begin
  select id into w_pro from public.withholding_rate where code = 'profesional' and is_system;
  select id into w_alq from public.withholding_rate where code = 'alquiler' and is_system;
  if w_pro is null or w_alq is null then raise exception 'PRUEBA RET2c · 0: faltan tipos de retención del sistema.'; end if;

  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, vat_regime, income_group, expense_group)
  values (act, a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA RET2C',
          not exists (select 1 from public.company_activity where company_id = emp and is_main), 'general', '01', '18');
  delete from public.tax_return where company_id = emp and form_code in ('111', '115', '190', '180');
  delete from public.tax_obligation where company_id = emp and form_code in ('111', '115', '190', '180');
  insert into public.tax_obligation (account_id, company_id, form_code, cadence, active, origin, why, reason, valid_from, payment_mode)
  select a, emp, f, case when f in ('190', '180') then 'annual' else 'quarterly' end, true, 'added', 'Prueba RET2c', 'Prueba RET2c', '2020-01-01', 'none'
    from unnest(array['111', '115', '190', '180']) f;
  insert into public.supplier (account_id, name, legal_name, tax_id, country_code, fiscal_postal_code)
  values (a, 'Profesional inventado uno', 'Profesional inventado uno SL', 'B00000011', 'ES', '08001'),
         (a, 'Arrendador inventado', 'Arrendador inventado SL', 'B00000013', 'ES', '28001');

  -- Lo de partida (lo que ya hubiera en 2026): el 190 y el 180 antes de la prueba.
  v := public.conta_impuesto_190_calcular(emp, 2026);
  b01 := (v#>>'{casillas,01}')::numeric; b02 := (v#>>'{casillas,02}')::numeric; b03 := (v#>>'{casillas,03}')::numeric;
  n0 := (v->>'perceptores')::int;

  insert into public.supplier_invoice (id, account_id, company_id, doc_kind, status, invoice_number, invoice_date, issuer_name, issuer_tax_id,
                                       tax_base_total, tax_total, grand_total, withholding_rate_id, withholding_base, withholding_amount, created_at)
  values (r1, a, emp, 'invoice',     'aprobada', 'RET2C-R1', '2026-10-20', 'Profesional inventado uno', 'B00000011', 1000, 210, 1060, w_pro, 1000, 150, '2026-10-21'),
         (r2, a, emp, 'credit_note', 'aprobada', 'RET2C-R2', '2026-11-02', 'Profesional inventado uno', 'B00000011', 100, 21, 106, w_pro, 100, 15, '2026-11-03'),
         (r4, a, emp, 'invoice',     'aprobada', 'RET2C-R4', '2026-11-10', 'Arrendador inventado', 'B00000013', 1000, 210, 1020, w_alq, null, 190, '2026-11-11');
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo)
  select a, emp, 'recibida', x, '07' from unnest(array[r1, r2, r4]) x;
  insert into public.conta_estimacion_llegada (documento_id, account_id, company_id, llegada_en, medida)
  values (r1, a, emp, '2026-10-21 10:00+02', 'al_guardar'), (r2, a, emp, '2026-11-03 10:00+01', 'al_guardar'), (r4, a, emp, '2026-11-11 10:00+01', 'al_guardar')
  on conflict (documento_id) do update set llegada_en = excluded.llegada_en, medida = excluded.medida;

  -- 2 · El 190.
  v := public.conta_impuesto_190_calcular(emp, 2026);
  dec := (v->>'declaracion')::uuid;
  if (v#>>'{casillas,01}')::numeric <> b01 + 1 or (v#>>'{casillas,02}')::numeric <> b02 + 900 or (v#>>'{casillas,03}')::numeric <> b03 + 135 then
    raise exception 'PRUEBA RET2c · 2a: el 190 sube 1 perceptor, 900 y 135 (de 1.000 − 100 y 150 − 15): % (antes % % %)', v->'casillas', b01, b02, b03; end if;
  select frozen into l from public.tax_return_line where tax_return_id = dec and frozen->>'nif' = 'B00000011';
  if l is null then raise exception 'PRUEBA RET2c · 2b: la línea del profesional lleva su NIF (el perceptor de los libros).'; end if;
  if l->>'clave' <> 'G' or l->>'subclave' <> '01' or (l->>'integra')::numeric <> 900 or (l->>'retenciones')::numeric <> 135
     or l->>'nombre' <> 'Profesional inventado uno SL' or l->>'provincia' <> '08' or l->>'origen' <> 'libros' then
    raise exception 'PRUEBA RET2c · 2c: línea del 190 con nombre, provincia y origen de la ficha: %', l; end if;
  if jsonb_array_length(l->'asientos') <> 2 or (l->'asientos'->0->>'numero') is null then
    raise exception 'PRUEBA RET2c · 2d: la línea lleva sus dos facturas con su número: %', l->'asientos'; end if;
  select count(*) into n from public.tax_return_check where tax_return_id = dec and check_key = 'payees_190_province' and result = 'ok';
  if n <> 1 then
    -- Puede haber perceptores anteriores sin provincia en la base: lo nuestro, en concreto, sí la tiene.
    if exists (select 1 from public.tax_return_check c, jsonb_array_elements(c.detail->'perceptores') p
                where c.tax_return_id = dec and c.check_key = 'payees_190_province' and p->>'nif' = 'B00000011') then
      raise exception 'PRUEBA RET2c · 2e: el profesional de la prueba sin provincia.'; end if;
  end if;
  if exists (select 1 from public.tax_return_check c, jsonb_array_elements(c.detail->'perceptores') p
              where c.tax_return_id = dec and c.check_key = 'payees_190_nif' and p->>'nif' = 'B00000011' and coalesce(p->>'nombre', '') = '') then
    raise exception 'PRUEBA RET2c · 2f: sin nombre.'; end if;

  -- 3 · El 180.
  v := public.conta_impuesto_180_calcular(emp, 2026);
  dec := (v->>'declaracion')::uuid;
  select frozen into l from public.tax_return_line where tax_return_id = dec and frozen->>'nif' = 'B00000013';
  if l is null then raise exception 'PRUEBA RET2c · 3a: la línea del arrendador lleva su NIF.'; end if;
  if (l->>'base')::numeric <> 1000 or (l->>'retenciones')::numeric <> 190 or (l->>'porcentaje')::numeric <> 19
     or l->>'nombre' <> 'Arrendador inventado SL' or l->>'provincia' <> '28' or l->>'origen' <> 'libros' then
    raise exception 'PRUEBA RET2c · 3b: línea del 180: %', l; end if;
  if not exists (select 1 from public.tax_return_check c, jsonb_array_elements(c.detail->'perceptores') p
                  where c.tax_return_id = dec and c.check_key = 'lease_180' and c.result = 'error' and p->>'nif' = 'B00000013') then
    raise exception 'PRUEBA RET2c · 3c: sin inmueble, lease_180 da error para el arrendador.'; end if;

  -- 4 · En plan general, el diario de siempre: el perceptor no es un NIF y nada de lo de libros entra.
  update public.company_tax_profile set tax_regime = null where company_id = emp;
  v := public.conta_impuesto_180_calcular(emp, 2026);
  if exists (select 1 from public.tax_return_line where tax_return_id = (v->>'declaracion')::uuid and frozen->>'origen' = 'libros') then
    raise exception 'PRUEBA RET2c · 4: en plan general, ninguna línea de los libros.'; end if;
  raise notice 'PRUEBA RET2c: comprobaciones en verde';
end $$;
rollback;

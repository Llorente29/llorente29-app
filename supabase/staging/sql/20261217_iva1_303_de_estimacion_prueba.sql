-- supabase/staging/sql/20261217_iva1_303_de_estimacion_prueba.sql
--
-- SOLO STAGING. Prueba del IVA1 (20261217T0700_dndxdp_iva1_303_de_estimacion), que el ensayo pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK. Empresa de la gestoría de ejemplo, datos inventados (T11), en el 1T de 2027
-- (un periodo sin nada suyo). Lo que cambia: el 303 de una empresa en estimación lee también sus libros. Con la 0800
-- (IVA1b) delante: las recibidas autoliquidadas (de la UE, [10]/[11] y [36]/[37]; de fuera, [12]/[13] y [28]/[29]).
--   1. En estimación: una emitida traída de ERP10 con dos tramos (21 % y 10 %) y un abono al 21 %, una recibida guardada,
--      un abono de compra guardado, una recibida traída de ERP10 (por su fecha), la compra de un bien de inversión, una
--      recibida sin I.V.A. (sin casilla), una sin guardar (no entra; sale en el aviso) y una que llegó el trimestre siguiente
--      (no entra), y dos autoliquidadas: una de Francia y otra de fuera de la UE. Las casillas, una a una, y la [27], la [45]
--      y la [46] (las autoliquidadas no la mueven).
--   2. «De dónde sale» (conta_impuesto_303_desde_libro) da las mismas casillas.
--   3. La misma empresa en plan general: sin sus libros (como sociedades hasta hoy), el 303 sale vacío.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA IVA1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if position('IVA1' in pg_get_functiondef('public.conta_impuesto_303_calcular(uuid,integer,text)'::regprocedure)) = 0 then
    raise exception 'PRUEBA IVA1 · 0: falta la 20261217T0700 delante.';
  end if;
  if position('IVA1b' in pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure)) = 0 then
    raise exception 'PRUEBA IVA1 · 0: falta la 20261217T0800 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); r3 uuid := gen_random_uuid(); r4 uuid := gen_random_uuid();
  r5 uuid := gen_random_uuid(); r6 uuid := gen_random_uuid(); r7 uuid := gen_random_uuid(); r8 uuid := gen_random_uuid(); r9 uuid := gen_random_uuid();
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  if not exists (select 1 from public.tax_obligation where company_id = emp and form_code = '303' and valid_to is null and active) then
    raise exception 'PRUEBA IVA1: la empresa de ejemplo no tiene el 303 en sus modelos';
  end if;
  delete from public.tax_return where company_id = emp and form_code = '303' and fiscal_year = 2027;
  -- Emitidas traídas de ERP10: 1.000 al 21 % + 200 al 10 %, y un abono de −100 al 21 %.
  insert into public.conta_estimacion_emitida (account_id, company_id, ejercicio, numero, factura, fecha, actividad_erp10, grupo, tramos, base, iva, total)
  values (a, emp, 2027, 1, 'IVA1/1', '2027-02-10', 1, '01', '[{"pct":21,"base":1000,"cuota":210},{"pct":10,"base":200,"cuota":20}]', 1200, 230, 1430),
         (a, emp, 2027, 2, 'IVA1/2', '2027-03-05', 1, '01', '[{"pct":21,"base":-100,"cuota":-21}]', -100, -21, -121);
  -- Recibidas.
  insert into public.supplier_invoice (id, account_id, company_id, doc_kind, status, invoice_number, invoice_date, issuer_name, issuer_tax_id, tax_base_total, tax_total, grand_total, created_at)
  values (r1, a, emp, 'invoice',     'aprobada', 'IVA1-R1', '2027-01-20', 'Proveedor inventado uno', 'B00000001', 300, 63, 363, '2027-01-21'),
         (r2, a, emp, 'credit_note', 'aprobada', 'IVA1-R2', '2027-02-01', 'Proveedor inventado uno', 'B00000001', 10, 2.10, 12.10, '2027-02-02'),
         (r3, a, emp, 'invoice',     'aprobada', 'IVA1-R3', '2027-03-01', 'Proveedor inventado dos', 'B00000002', 100, 21, 121, '2027-05-01'),
         (r4, a, emp, 'invoice',     'aprobada', 'IVA1-R4', '2027-02-15', 'Tienda inventada', 'B00000003', 1000, 210, 1210, '2027-02-16'),
         (r5, a, emp, 'invoice',     'aprobada', 'IVA1-R5', '2027-02-20', 'Seguro inventado', 'B00000004', 80, 0, 80, '2027-02-21'),
         (r6, a, emp, 'invoice',     'en_revision', 'IVA1-R6', '2027-03-10', 'Proveedor sin guardar', 'B00000005', 50, 10.50, 60.50, '2027-03-11'),
         (r7, a, emp, 'invoice',     'aprobada', 'IVA1-R7', '2027-03-25', 'Proveedor que llega tarde', 'B00000006', 40, 8.40, 48.40, '2027-04-03'),
         -- Autoliquidadas: el total es la base (el proveedor no cobra el I.V.A.).
         (r8, a, emp, 'invoice',     'aprobada', 'IVA1-R8', '2027-03-02', 'Proveedor inventado de Francia', 'FR00000000000', 100, 21, 100, '2027-03-03'),
         (r9, a, emp, 'invoice',     'aprobada', 'IVA1-R9', '2027-03-04', 'Proveedor inventado de fuera', 'US000000000', 50, 10.50, 50, '2027-03-05');
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo)
  select a, emp, 'recibida', x, '07' from unnest(array[r1, r2, r3, r4, r5, r7, r8, r9]) x;
  -- Llegadas: r1, r2, r4 y r5 en el trimestre; r7 llegó en abril (va al 2T). r3 vino de ERP10: cuenta por su fecha (marzo).
  insert into public.conta_estimacion_llegada (documento_id, account_id, company_id, llegada_en, medida)
  values (r1, a, emp, '2027-01-21 10:00+01', 'al_guardar'), (r2, a, emp, '2027-02-02 10:00+01', 'al_guardar'),
         (r4, a, emp, '2027-02-16 10:00+01', 'al_guardar'), (r5, a, emp, '2027-02-21 10:00+01', 'al_guardar'),
         (r7, a, emp, '2027-04-03 10:00+02', 'al_guardar'), (r3, a, emp, '2027-05-01 10:00+02', 'al_guardar'),
         (r8, a, emp, '2027-03-03 10:00+01', 'al_guardar'), (r9, a, emp, '2027-03-05 10:00+01', 'al_guardar')
  on conflict (documento_id) do update set llegada_en = excluded.llegada_en;  -- guardar ya la apunta (hoy): se pone la inventada
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
  values (a, emp, 'recibida', 2027, 1, 1, r3, 'nueva');
  -- r4 es la compra de un bien de inversión.
  insert into public.conta_estimacion_bien (account_id, company_id, codigo, descripcion, fecha_funcionamiento, fecha_compra, factura_compra, precio)
  values (a, emp, 9027, 'Ordenador inventado', '2027-02-15', '2027-02-15', 'IVA1-R4', 1000);
end $$;
set constraints all immediate;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

-- 1 · El 303 del 1T de 2027, de los libros
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; c jsonb; esperado jsonb; k text; t text;
begin
  r := public.conta_impuesto_303_calcular(emp, 2027, '1T');
  c := r -> 'casillas';
  esperado := '{"07":900,"09":189,"04":200,"06":20,"10":100,"11":21,"36":100,"37":21,"12":50,"13":10.5,"28":440,"29":92.4,"30":1000,"31":210,"27":240.5,"45":323.4,"46":-82.9}';
  for k in select jsonb_object_keys(esperado) loop
    if (c ->> k)::numeric is distinct from (esperado ->> k)::numeric then raise exception 'PRUEBA IVA1 · 1: la [%] es % y debía ser % (%)', k, c ->> k, esperado ->> k, c; end if;
  end loop;
  if (r ->> 'apuntes')::int <> 9 then raise exception 'PRUEBA IVA1 · 1: % apuntes, y debían ser 9 (3 tramos de emitidas y 6 recibidas con I.V.A.)', r ->> 'apuntes'; end if;
  if jsonb_array_length(r -> 'no_sabe') <> 0 then raise exception 'PRUEBA IVA1 · 1: dice que no sabe: %', r -> 'no_sabe'; end if;
  select title into t from public.tax_return_check where tax_return_id = (r ->> 'declaracion')::uuid and check_key = 'mail_invoices_missing';
  if position('1 factura recibida con I.V.A. está sin guardar' in t) = 0 then raise exception 'PRUEBA IVA1 · 1: el aviso de las recibidas sin guardar dice «%»', t; end if;
  if (select count(*) from public.tax_return_line where tax_return_id = (r ->> 'declaracion')::uuid and supplier_invoice_id is not null) <> 6
     or (select count(*) from public.tax_return_line where tax_return_id = (r ->> 'declaracion')::uuid and frozen ->> 'origen' = 'emitida traída de ERP10') <> 3 then
    raise exception 'PRUEBA IVA1 · 1: las líneas no dicen de dónde salen';
  end if;
end $$;

-- 2 · «De dónde sale», lo mismo
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; d jsonb;
begin
  d := public.conta_impuesto_303_desde_libro(emp, 2027, '1T');
  if (d ->> '27')::numeric <> 240.5 or (d ->> '45')::numeric <> 323.4 or (d -> 'casillas' ->> '31')::numeric <> 210 or (d -> 'casillas' ->> '13')::numeric <> 10.5 or (d ->> 'apuntes')::int <> 9 then
    raise exception 'PRUEBA IVA1 · 2: %', d;
  end if;
end $$;

-- 3 · En plan general, sin sus libros (sociedades no cambia)
reset role;
update public.company_tax_profile set tax_regime = 'plan_general' where company_id = 'c0e20000-0000-4000-8000-0000000000e3';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; t text;
begin
  r := public.conta_impuesto_303_calcular(emp, 2027, '1T');
  if (r ->> 'apuntes')::int <> 0 then raise exception 'PRUEBA IVA1 · 3: en plan general lee % apuntes de los libros de estimación', r ->> 'apuntes'; end if;
  select title into t from public.tax_return_check where tax_return_id = (r ->> 'declaracion')::uuid and check_key = 'mail_invoices_missing';
  if position('sin guardar' in t) > 0 then raise exception 'PRUEBA IVA1 · 3: el aviso de plan general habla de guardar: «%»', t; end if;
end $$;
rollback;

-- supabase/staging/sql/20261217_ko45m7_abonos_restan_prueba.sql
--
-- SOLO STAGING O LOCAL. Prueba del ABO1 (20261217T2130_ko45m7_abonos_restan), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK. Empresa de la gestoría de ejemplo, datos inventados (T11), en el 1T de 2027.
-- Lo que cambia: en estimación, un abono de compra RESTA en el 303, venga como venga guardado.
--   1. Guardadas en los libros: una factura; un abono en positivo (como los traídos de ERP10); un abono en negativo (como
--      los leídos del PDF); una factura en negativo (no es abono: con su signo, como antes); y un abono autoliquidado de
--      Francia en negativo (como el de GoCardless de Anny). Las casillas, una a una: antes de la 2130, el abono en negativo
--      y el autoliquidado sumaban.
--   2. «De dónde sale» (conta_impuesto_303_desde_libro) da lo mismo.
--   3. El cuadre de un cargo con varias recibidas (conta_banco_est_procesar) resta el abono con su valor absoluto.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA ABO1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if position('ABO1' in pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure)) = 0 then
    raise exception 'PRUEBA ABO1 · 0: falta la 20261217T2130 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); r3 uuid := gen_random_uuid(); r4 uuid := gen_random_uuid(); r5 uuid := gen_random_uuid();
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  if not exists (select 1 from public.tax_obligation where company_id = emp and form_code = '303' and valid_to is null and active) then
    raise exception 'PRUEBA ABO1: la empresa de ejemplo no tiene el 303 en sus modelos';
  end if;
  delete from public.tax_return where company_id = emp and form_code = '303' and fiscal_year = 2027;
  insert into public.supplier_invoice (id, account_id, company_id, doc_kind, status, invoice_number, invoice_date, issuer_name, issuer_tax_id, tax_base_total, tax_total, grand_total, created_at)
  values (r1, a, emp, 'invoice',     'aprobada', 'ABO1-R1', '2027-01-20', 'Proveedor inventado uno', 'B00000001', 300, 63, 363, '2027-01-21'),
         -- Abono en positivo (como los traídos de ERP10).
         (r2, a, emp, 'credit_note', 'aprobada', 'ABO1-R2', '2027-02-01', 'Proveedor inventado uno', 'B00000001', 10, 2.10, 12.10, '2027-02-02'),
         -- Abono en negativo (como los leídos del PDF).
         (r3, a, emp, 'credit_note', 'aprobada', 'ABO1-R3', '2027-02-10', 'Proveedor inventado dos', 'B00000002', -20, -4.20, -24.20, '2027-02-11'),
         -- Una factura en negativo: no es un abono, va con su signo.
         (r4, a, emp, 'invoice',     'aprobada', 'ABO1-R4', '2027-02-20', 'Proveedor inventado tres', 'B00000003', -5, -1.05, -6.05, '2027-02-21'),
         -- Abono autoliquidado de Francia, en negativo (como el de GoCardless): el total es la base.
         (r5, a, emp, 'credit_note', 'aprobada', 'ABO1-R5', '2027-03-02', 'Cobros inventados de Francia', 'FR00000000000', -17.51, -3.68, -17.51, '2027-03-03');
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo)
  select a, emp, 'recibida', x, '07' from unnest(array[r1, r2, r3, r4, r5]) x;
  insert into public.conta_estimacion_llegada (documento_id, account_id, company_id, llegada_en, medida)
  values (r1, a, emp, '2027-01-21 10:00+01', 'al_guardar'), (r2, a, emp, '2027-02-02 10:00+01', 'al_guardar'),
         (r3, a, emp, '2027-02-11 10:00+01', 'al_guardar'), (r4, a, emp, '2027-02-21 10:00+01', 'al_guardar'),
         (r5, a, emp, '2027-03-03 10:00+01', 'al_guardar')
  on conflict (documento_id) do update set llegada_en = excluded.llegada_en;
end $$;
set constraints all immediate;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;   -- como la persona de la gestoría que pulsa «Calcular»

-- 1 · El 303 del 1T de 2027, de los libros
-- [28]/[29] = 300 − 10 − 20 − 5 = 265 / 63 − 2,10 − 4,20 − 1,05 = 55,65. El autoliquidado resta en [10]/[11] y [36]/[37].
-- [27] = −3,68 · [45] = 55,65 − 3,68 = 51,97 · [46] = −3,68 − 51,97 = −55,65.
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; c jsonb; esperado jsonb; k text;
begin
  r := public.conta_impuesto_303_calcular(emp, 2027, '1T');
  c := r -> 'casillas';
  esperado := '{"28":265,"29":55.65,"10":-17.51,"11":-3.68,"36":-17.51,"37":-3.68,"27":-3.68,"45":51.97,"46":-55.65}';
  for k in select jsonb_object_keys(esperado) loop
    if (c ->> k)::numeric is distinct from (esperado ->> k)::numeric then raise exception 'PRUEBA ABO1 · 1: la [%] es % y debía ser % (%)', k, c ->> k, esperado ->> k, c; end if;
  end loop;
  if (r ->> 'apuntes')::int <> 5 then raise exception 'PRUEBA ABO1 · 1: % apuntes, y debían ser 5', r ->> 'apuntes'; end if;
end $$;

-- 2 · «De dónde sale», lo mismo
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; d jsonb;
begin
  d := public.conta_impuesto_303_desde_libro(emp, 2027, '1T');
  if (d ->> '27')::numeric <> -3.68 or (d ->> '45')::numeric <> 51.97 or (d -> 'casillas' ->> '29')::numeric <> 55.65 or (d ->> 'apuntes')::int <> 5 then
    raise exception 'PRUEBA ABO1 · 2: %', d;
  end if;
end $$;

-- 3 · El cuadre del banco: el abono resta con su valor absoluto
reset role;
do $$
declare v text := pg_get_functiondef('public.conta_banco_est_procesar(uuid,jsonb,jsonb,text)'::regprocedure);
begin
  if position('then -abs(grand_total) else grand_total end' in v) = 0 or position('then -grand_total else grand_total end' in v) > 0 then
    raise exception 'PRUEBA ABO1 · 3: el cuadre del banco no resta el abono con su valor absoluto';
  end if;
end $$;
rollback;

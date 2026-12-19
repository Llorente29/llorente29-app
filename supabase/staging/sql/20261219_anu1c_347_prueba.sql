-- supabase/staging/sql/20261219_anu1c_347_prueba.sql
--
-- SOLO STAGING. Prueba de ANU1c (20261219T0120_8yr03l_anu1c_347_desde_los_libros), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia.
--
-- En la empresa de la gestoría de ejemplo (estimación directa), año 2027, con datos INVENTADOS (T11):
--   recibidas (actividad 2): R1 B00000010 3.000 + 630 de I.V.A. (3.630) · R2 B00000011 4.000 SIN I.V.A. (exenta: el 303 la deja fuera) ·
--     R3 B00000012 5.000 + 1.050 con 750 de RETENCIÓN (fuera por retención) · R3b B00000012 100 + 21 sin retención (no llega al umbral solo).
--   emitidas (actividad 2): E1 B00000020 3.000 + 630 (3.630) · E2 B00000021 5.000 + 1.050 con 750 de RETENCIÓN (fuera).
--   E3 B de la UE (NIF FR…) 4.000 (fuera: va al 349; las emitidas de ERP10 traen el país «ES» y se corrige por el NIF).
-- El 347 tiene que dar 3 declarados (A B00000010 3.630 · A B00000011 4.000 · B B00000020 3.630), 2 terceros fuera por retención (6.050 cada uno),
-- y con la marca No347 de ERP10 en R1, 2 declarados. El calcular da 3 declarados y [02] = 11.260,00 y cuenta los 2 de fuera por retención.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA ANU1c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_impuesto_347_calcular(uuid,integer)') is null then
    raise exception 'PRUEBA ANU1c · 0: falta la 20261219T0120 delante.';
  end if;
end $$;
set local statement_timeout = '120s';

do $$
declare v_acc constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_r1 uuid; v_r2 uuid; v_r3 uuid; v_r3b uuid; x jsonb; y jsonb; v_ob uuid; v_ob390 uuid;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);   -- conta_347_desde_los_libros pide servicio o cuenta
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (v_e, v_acc, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  delete from public.tax_return where company_id = v_e and form_code in ('347') and fiscal_year = 2027;
  select id into v_ob from public.tax_obligation where company_id = v_e and form_code = '347' and valid_to is null and active;
  if v_ob is null then
    select id into v_ob390 from public.tax_obligation where company_id = v_e and form_code = '390' and valid_to is null and active;
    if v_ob390 is null then raise exception 'PRUEBA ANU1c · 0: la empresa de ejemplo no tiene el 390 del que copiar la obligación del 347.'; end if;
    insert into public.tax_obligation (account_id, company_id, form_code, cadence, active, origin, valid_from)
    select account_id, company_id, '347', 'annual', true, origin, valid_from from public.tax_obligation where id = v_ob390
    returning id into v_ob;
  end if;

  -- Emitidas (traídas de ERP10).
  insert into public.conta_estimacion_emitida (account_id, company_id, ejercicio, numero, factura, fecha, actividad_erp10, grupo, cliente_nif, cliente_nombre,
                                               tramos, base, iva, retencion, total)
  values (v_acc, v_e, 2027, 1, '2027/1/1', '2027-02-10', 2, '01', 'B00000020', 'Cliente inventado 20', '[{"pct": 21, "base": 3000, "cuota": 630}]', 3000, 630, 0, 3630),
         (v_acc, v_e, 2027, 2, '2027/1/2', '2027-05-10', 2, '01', 'B00000021', 'Cliente inventado 21', '[{"pct": 21, "base": 5000, "cuota": 1050}]', 5000, 1050, 750, 5300),
         (v_acc, v_e, 2027, 3, '2027/1/3', '2027-06-10', 2, '01', 'FR12345678901', 'Cliente inventado UE', '[{"pct": 0, "base": 4000, "cuota": 0}]', 4000, 0, 0, 4000);
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
  select v_acc, v_e, 'emitida', 2027, 2, e.numero, e.id, 'nueva' from public.conta_estimacion_emitida e where e.company_id = v_e and e.ejercicio = 2027;
  -- Recibidas.
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, issuer_name, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (v_acc, v_e, 'ANU1C-1', '2027-02-01', 'B00000010', 'Proveedor inventado 10', 3000, 630, 3630, 'aprobada', 'invoice') returning id into v_r1;
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, issuer_name, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (v_acc, v_e, 'ANU1C-2', '2027-05-10', 'B00000011', 'Proveedor inventado 11', 4000, 0, 4000, 'aprobada', 'invoice') returning id into v_r2;
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, issuer_name, tax_base_total, tax_total, grand_total, withholding_amount, withholding_rate_id, status, doc_kind)
  values (v_acc, v_e, 'ANU1C-3', '2027-08-10', 'B00000012', 'Proveedor inventado 12', 5000, 1050, 5300, 750, (select id from public.withholding_rate order by id limit 1), 'aprobada', 'invoice') returning id into v_r3;
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, issuer_name, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (v_acc, v_e, 'ANU1C-4', '2027-09-10', 'B00000012', 'Proveedor inventado 12', 100, 21, 121, 'aprobada', 'invoice') returning id into v_r3b;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo)
  select v_acc, v_e, 'recibida', i, '01' from unnest(array[v_r1, v_r2, v_r3, v_r3b]) i;
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
  values (v_acc, v_e, 'recibida', 2027, 2, 1, v_r1, 'nueva'), (v_acc, v_e, 'recibida', 2027, 2, 2, v_r2, 'nueva'),
         (v_acc, v_e, 'recibida', 2027, 2, 3, v_r3, 'nueva'), (v_acc, v_e, 'recibida', 2027, 2, 4, v_r3b, 'nueva');

  -- a · El 347 desde los libros.
  x := public.conta_347_desde_los_libros(v_e, 2027);
  if jsonb_array_length(x -> 'terceros') <> 3 then raise exception 'PRUEBA ANU1c · a: debía haber 3 declarados: %', x -> 'terceros'; end if;
  if not exists (select 1 from jsonb_array_elements(x -> 'terceros') t where t ->> 'clave' = 'A' and t ->> 'nif' = 'B00000010' and (t ->> 'total')::numeric = 3630 and (t ->> 't1')::numeric = 3630)
     or not exists (select 1 from jsonb_array_elements(x -> 'terceros') t where t ->> 'clave' = 'A' and t ->> 'nif' = 'B00000011' and (t ->> 'total')::numeric = 4000 and (t ->> 't2')::numeric = 4000)
     or not exists (select 1 from jsonb_array_elements(x -> 'terceros') t where t ->> 'clave' = 'B' and t ->> 'nif' = 'B00000020' and (t ->> 'total')::numeric = 3630) then
    raise exception 'PRUEBA ANU1c · a: los declarados no son los esperados (la exenta cuenta, el total lleva I.V.A.): %', x -> 'terceros';
  end if;
  if (x -> 'fuera' ->> 'fuera_de_espana')::int <> 1 then raise exception 'PRUEBA ANU1c · a: el cliente de la UE (NIF FR) debía quedar fuera del 347: %', x -> 'fuera'; end if;
  if jsonb_array_length(x -> 'retenidos') <> 2 or (x -> 'fuera' ->> 'con_retencion')::int <> 2
     or exists (select 1 from jsonb_array_elements(x -> 'terceros') t where t ->> 'nif' in ('B00000012', 'B00000021')) then
    raise exception 'PRUEBA ANU1c · a: lo retenido debía quedar fuera (2 terceros): % %', x -> 'retenidos', x -> 'fuera';
  end if;
  if not exists (select 1 from jsonb_array_elements(x -> 'retenidos') t where t ->> 'nif' = 'B00000012' and (t ->> 'total')::numeric = 6050) then
    raise exception 'PRUEBA ANU1c · a: la retenida de B00000012 debía ser solo la factura con retención (6.050): %', x -> 'retenidos';
  end if;

  -- b · El calcular.
  y := public.conta_impuesto_347_calcular(v_e, 2027);
  if (y ->> 'declarados')::int <> 3 or (y -> 'casillas' ->> '01')::numeric <> 3 or (y -> 'casillas' ->> '02')::numeric <> 11260 or (y ->> 'fuera_por_retencion')::int <> 2 then
    raise exception 'PRUEBA ANU1c · b: el calcular no da 3 declarados, [02] = 11.260 y 2 fuera por retención: %', y;
  end if;
  if not exists (select 1 from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid and check_key = 'excluded_347' and result = 'ok' and strpos(title, '2 terceros') > 0)
     or not exists (select 1 from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid and check_key = 'sum_347_vs_book' and result = 'ok') then
    raise exception 'PRUEBA ANU1c · b: faltan las comprobaciones «excluded_347» (2 terceros) o «sum_347_vs_book» en verde.';
  end if;
  if (select count(*) from public.tax_return_line where tax_return_id = (y ->> 'declaracion')::uuid) <> 3 then raise exception 'PRUEBA ANU1c · b: debía haber 3 líneas.'; end if;

  -- c · La marca No347 de ERP10 saca un documento; y se puede volver a calcular.
  update public.conta_estimacion_erp10 set no347 = true where company_id = v_e and tipo = 'recibida' and documento_id = v_r1;
  x := public.conta_347_desde_los_libros(v_e, 2027);
  if jsonb_array_length(x -> 'terceros') <> 2 or (x -> 'fuera' ->> 'no347_erp10')::int <> 1 then raise exception 'PRUEBA ANU1c · c: la marca No347 debía sacar 1 documento: %', x; end if;
  y := public.conta_impuesto_347_calcular(v_e, 2027);
  if (y ->> 'declarados')::int <> 2 then raise exception 'PRUEBA ANU1c · c: al recalcular debían ser 2 declarados: %', y; end if;
  raise notice 'PRUEBA ANU1c: en verde (a, b y c).';
end $$;
rollback;

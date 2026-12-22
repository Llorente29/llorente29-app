-- supabase/staging/sql/20261218_anu1a_390_prueba.sql
--
-- SOLO STAGING. Prueba de ANU1a (20261218T2300_a4bld9_anu1a_390_desde_los_libros), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia.
--
-- En la empresa de la gestoría de ejemplo, puesta en estimación directa, en el año 2031 (sin nada suyo), con datos INVENTADOS (T11):
--   emitidas (actividad 2): n.º 1 21 % 1.000,00 · n.º 2 21 % 500,00 · n.º 3 10 % 100,00 · n.º 4 0 % 50,00 · n.º 5 21 % 300,00 (LLEGA TARDE).
--   recibidas (actividad 2): n.º 1 mixta 21 % 200,00 + 0 % 50,00 · n.º 2 10 % 100,00 · n.º 3 intracomunitaria (tipo 5) 100,00/21,00 y su repetida
--     n.º 6 · n.º 4 inversión del sujeto pasivo (tipo 7) 40,00/8,40 · n.º 5 bien de inversión 21 % 1.000,00 · n.º 7 21 % 100,00 (LLEGA TARDE).
-- Con el corte emitidas ≤ 4 y recibidas ≤ 6 (lo que había cuando se presentó el 4T), el 390 tiene que dar:
--   [05]/[06] 1.500,00/315,00 · [03]/[04] 100,00/10,00 · [700] 50,00 · [551]/[552] 100,00/21,00 · [27]/[28] 40,00/8,40
--   [33]/[34] 1.790,00/354,40 · [603]/[604] 100,00/10,00 · [605]/[606] 240,00/50,40 (la mixta sin su 0 % + la ISP) · [613]/[614] 1.000,00/210,00
--   [637]/[638] 100,00/21,00 · [598] 21,00 · [64] 291,40 · [65] = [86] 63,00 · [99] = [108] 1.650,00.
-- Contando las repetidas (como ERP10), [551]/[552] pasan a 200,00/42,00. Y el calcular, con los cuatro 303 presentados (40 + 20 + 3 + 0), lo da sin errores.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA ANU1a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_impuesto_390_casillas(uuid,integer,jsonb,boolean,jsonb)') is null then
    raise exception 'PRUEBA ANU1a · 0: falta la 20261218T2300 delante.';
  end if;
end $$;
set local statement_timeout = '120s';

do $$
declare v_acc constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_corte constant jsonb := '{"emitida": {"*": 4}, "recibida": {"*": 6}}';
  v_r1 uuid; v_r2 uuid; v_r3 uuid; v_r4 uuid; v_r5 uuid; v_r7 uuid; v_ob uuid; v_ob3 uuid; v_t uuid; x jsonb; y jsonb; v_per text; v_i int := 0;
  v_importes numeric[] := array[40, 20, 3, 0];
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (v_e, v_acc, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  delete from public.tax_return where company_id = v_e and form_code in ('303', '390') and fiscal_year = 2031;
  select id into v_ob3 from public.tax_obligation where company_id = v_e and form_code = '303' and valid_to is null and active;
  select id into v_ob from public.tax_obligation where company_id = v_e and form_code = '390' and valid_to is null and active;
  if v_ob3 is null or v_ob is null then raise exception 'PRUEBA ANU1a · 0: la empresa de ejemplo no presenta el 303 y el 390.'; end if;
  insert into public.tax_holiday_year (year, scope, source_key, provisional_reason)
  select 2031, s, 'boe-fiestas-laborales-2026', 'prueba' from unnest(array['ES', 'ES-MD']) s on conflict do nothing;

  -- Emitidas (traídas de ERP10); la n.º 5 llega después de presentar el 4T.
  insert into public.conta_estimacion_emitida (account_id, company_id, ejercicio, numero, factura, fecha, actividad_erp10, grupo, tramos, base, iva, total)
  values (v_acc, v_e, 2031, 1, '2031/1/1', '2031-02-10', 2, '01', '[{"pct": 21, "base": 1000, "cuota": 210}]', 1000, 210, 1210),
         (v_acc, v_e, 2031, 2, '2031/1/2', '2031-05-10', 2, '01', '[{"pct": 21, "base": 500, "cuota": 105}]', 500, 105, 605),
         (v_acc, v_e, 2031, 3, '2031/1/3', '2031-08-10', 2, '01', '[{"pct": 10, "base": 100, "cuota": 10}]', 100, 10, 110),
         (v_acc, v_e, 2031, 4, '2031/1/4', '2031-11-10', 2, '01', '[{"pct": 0, "base": 50, "cuota": 0}]', 50, 0, 50);
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
  select v_acc, v_e, 'emitida', 2031, 2, e.numero, e.id, 'nueva' from public.conta_estimacion_emitida e where e.company_id = v_e and e.ejercicio = 2031;
  -- Recibidas.
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (v_acc, v_e, 'ANU1-1', '2031-01-20', 'B00000001', 250, 42, 292, 'aprobada', 'invoice') returning id into v_r1;
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (v_acc, v_e, 'ANU1-2', '2031-04-20', 'B00000002', 100, 10, 110, 'aprobada', 'invoice') returning id into v_r2;
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (v_acc, v_e, 'ANU1-3', '2031-07-20', 'IE0000000X', 100, 21, 100, 'aprobada', 'invoice') returning id into v_r3;
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (v_acc, v_e, 'ANU1-4', '2031-08-20', 'IE0000000Y', 40, 8.4, 40, 'aprobada', 'invoice') returning id into v_r4;
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (v_acc, v_e, 'ANU1-5', '2031-09-20', 'B00000003', 1000, 210, 1210, 'aprobada', 'invoice') returning id into v_r5;
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (v_acc, v_e, 'ANU1-7', '2031-12-20', 'B00000004', 100, 21, 121, 'aprobada', 'invoice') returning id into v_r7;
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount) values
    (v_acc, v_r1, 21, 200, 42), (v_acc, v_r1, 0, 50, 0), (v_acc, v_r2, 10, 100, 10), (v_acc, v_r3, 21, 100, 21),
    (v_acc, v_r4, 21, 40, 8.4), (v_acc, v_r5, 21, 1000, 210), (v_acc, v_r7, 21, 100, 21);
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo)
  select v_acc, v_e, 'recibida', i, '01' from unnest(array[v_r1, v_r2, v_r3, v_r4, v_r5, v_r7]) i;
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
  values (v_acc, v_e, 'recibida', 2031, 2, 1, v_r1, 'nueva'), (v_acc, v_e, 'recibida', 2031, 2, 2, v_r2, 'nueva'), (v_acc, v_e, 'recibida', 2031, 2, 3, v_r3, 'nueva'),
         (v_acc, v_e, 'recibida', 2031, 2, 4, v_r4, 'nueva'), (v_acc, v_e, 'recibida', 2031, 2, 5, v_r5, 'nueva'),
         (v_acc, v_e, 'recibida', 2031, 2, 6, v_r3, 'nueva');   -- la repetida de ERP10
  insert into public.conta_estimacion_erp10_tipo (account_id, company_id, ejercicio, actividad, numero, tipo_factura)
  values (v_acc, v_e, 2031, 2, 3, 5), (v_acc, v_e, 2031, 2, 4, 7), (v_acc, v_e, 2031, 2, 6, 5);
  insert into public.conta_estimacion_bien (account_id, company_id, codigo, descripcion, fecha_funcionamiento, precio, fecha_compra, factura_compra)
  values (v_acc, v_e, 903100, 'Equipo de prueba', '2031-09-25', 1000, '2031-09-20', 'ANU1-5');

  -- a · Sin repetidas, con el corte.
  select jsonb_object_agg(box, value) into x from public.conta_impuesto_390_casillas(v_e, 2031, v_corte, false, null);
  if x is distinct from '{"05": 1500.00, "06": 315.00, "03": 100.00, "04": 10.00, "700": 50.00, "551": 100.00, "552": 21.00, "27": 40.00, "28": 8.40,
      "33": 1790.00, "34": 354.40, "47": 354.40, "603": 100.00, "604": 10.00, "605": 240.00, "606": 50.40, "48": 340.00, "49": 60.40, "613": 1000.00, "614": 210.00,
      "50": 1000.00, "51": 210.00, "637": 100.00, "638": 21.00, "597": 100.00, "598": 21.00, "64": 291.40, "65": 63.00, "84": 63.00, "86": 63.00, "99": 1650.00, "108": 1650.00}'::jsonb then
    raise exception 'PRUEBA ANU1a · a: las casillas del 390 no son las esperadas: %', x;
  end if;
  -- b · Con las repetidas de ERP10 (como el PDF de 2025): la intracomunitaria cuenta dos veces.
  select jsonb_object_agg(box, value) into x from public.conta_impuesto_390_casillas(v_e, 2031, v_corte, true, null);
  if (x ->> '551')::numeric <> 200 or (x ->> '552')::numeric <> 42 or (x ->> '598')::numeric <> 42 then
    raise exception 'PRUEBA ANU1a · b: con las repetidas, [551]/[552] deben ser 200/42: %', x;
  end if;
  -- c · Sin corte entra lo que llegó tarde: la emitida n.º 5 y la recibida n.º 7 (solo si están en el libro).
  insert into public.conta_estimacion_emitida (account_id, company_id, ejercicio, numero, factura, fecha, actividad_erp10, grupo, tramos, base, iva, total)
  values (v_acc, v_e, 2031, 5, '2031/1/5', '2031-12-15', 2, '01', '[{"pct": 21, "base": 300, "cuota": 63}]', 300, 63, 363);
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
  values (v_acc, v_e, 'recibida', 2031, 2, 7, v_r7, 'nueva');
  select jsonb_object_agg(box, value) into x from public.conta_impuesto_390_casillas(v_e, 2031, v_corte, false, null);
  if (x ->> '05')::numeric <> 1500 or (x ->> '605')::numeric <> 240 then raise exception 'PRUEBA ANU1a · c: el corte no deja fuera lo que llegó tarde: %', x; end if;
  select jsonb_object_agg(box, value) into y from public.conta_impuesto_390_casillas(v_e, 2031, null, false, null);
  if (y ->> '05')::numeric <> 1800 or (y ->> '605')::numeric <> 340 then raise exception 'PRUEBA ANU1a · c: sin corte debe llevar lo tardío: %', y; end if;

  -- d · El calcular. Sin los 303 presentados, errores en la comprobación; con ellos, y el corte que apunta el disparador, ninguno.
  -- (Los 303 se presentan ANTES de que lleguen las tardías al libro de ERP10: quitamos las dos filas de ERP10 y las ponemos después.)
  delete from public.conta_estimacion_erp10 where company_id = v_e and ejercicio = 2031 and ((tipo = 'recibida' and numero = 7) or (tipo = 'emitida' and numero = 5));
  delete from public.conta_estimacion_emitida where company_id = v_e and ejercicio = 2031 and numero = 5;
  y := public.conta_impuesto_390_calcular(v_e, 2031);
  if (y ->> 'errores')::int < 1 then raise exception 'PRUEBA ANU1a · d: sin los 303 presentados debía haber un error: %', y; end if;
  foreach v_per in array array['1T', '2T', '3T', '4T'] loop
    v_i := v_i + 1;
    insert into public.tax_return (account_id, company_id, obligation_id, form_code, fiscal_year, cadence, period, due_date, status)
    values (v_acc, v_e, v_ob3, '303', 2031, 'quarterly', v_per, '2031-12-31', 'draft') returning id into v_t;
    update public.tax_return set status = 'filed', result_kind = case when v_importes[v_i] = 0 then 'zero' else 'to_pay' end, amount = v_importes[v_i],
           filed_at = now(), filed_via = 'outside', aeat_csv = 'ANU1PRUEBA' where id = v_t;
  end loop;
  if (select count(*) from public.conta_impuesto_corte where company_id = v_e and fiscal_year = 2031) <> 2 then
    raise exception 'PRUEBA ANU1a · d: el 4T presentado no apuntó el corte (emitidas y recibidas).';
  end if;
  -- Ahora llegan las tardías a ERP10 (Numero mayor que el corte).
  insert into public.conta_estimacion_emitida (account_id, company_id, ejercicio, numero, factura, fecha, actividad_erp10, grupo, tramos, base, iva, total)
  values (v_acc, v_e, 2031, 5, '2031/1/5', '2031-12-15', 2, '01', '[{"pct": 21, "base": 300, "cuota": 63}]', 300, 63, 363);
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
  select v_acc, v_e, 'emitida', 2031, 2, 5, e.id, 'nueva' from public.conta_estimacion_emitida e where e.company_id = v_e and e.ejercicio = 2031 and e.numero = 5;
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
  values (v_acc, v_e, 'recibida', 2031, 2, 7, v_r7, 'nueva');
  y := public.conta_impuesto_390_calcular(v_e, 2031);
  if (y -> 'casillas' ->> '05')::numeric <> 1500 or (y -> 'casillas' ->> '605')::numeric <> 240 or (y -> 'casillas' ->> '86')::numeric <> 63 then
    raise exception 'PRUEBA ANU1a · d: el calcular no deja fuera lo tardío o no da 63,00: %', y -> 'casillas';
  end if;
  if (y ->> 'errores')::int <> 0 then
    raise exception 'PRUEBA ANU1a · d: con los cuatro 303 no debía haber errores: % %', y,
      (select jsonb_agg(jsonb_build_object(check_key, title)) from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid and result = 'error');
  end if;
  if (y -> 'casillas' ->> '95')::numeric <> 63 then raise exception 'PRUEBA ANU1a · d: [95] debe ser 63,00: %', y -> 'casillas'; end if;
  if not exists (select 1 from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid and check_key = 'cut_390' and result = 'warning'
                    and strpos(title, '2 documentos') > 0) then
    raise exception 'PRUEBA ANU1a · d: la comprobación del corte no cuenta los 2 documentos de fuera.';
  end if;
  -- e · Las claves nuevas caben en la lista de comprobaciones y se puede volver a calcular.
  y := public.conta_impuesto_390_calcular(v_e, 2031);
  raise notice 'PRUEBA ANU1a: en verde (a, b, c, d y e).';
end $$;
rollback;

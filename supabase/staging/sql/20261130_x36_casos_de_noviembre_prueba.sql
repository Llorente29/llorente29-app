-- supabase/staging/sql/20261130_x36_casos_de_noviembre_prueba.sql
--
-- SOLO STAGING. Prueba del X36, segunda pasada (20261130T2005), con la relación de cobros y facturas DE VERDAD
-- (conta_qbo_relacion_del_mes, R23f a R23n). Todo en una transacción con ROLLBACK. Nombra los objetos que cambian:
-- public._conta_erp10_factura_frenada, public.conta_erp10_facturas_fuera_del_mes, public._conta_x36_cobros_plan,
-- public._conta_x36_lo_del_mes, public._conta_x36_cuadra y public.conta_x36_del_mes.
--
-- En la gestoría del núcleo (semilla K02), con su usuario, todo inventado (T11), noviembre de 2026. Lo de la prueba de
-- la 1955 (dos facturas de Sumied de la serie X36, sus cobros por GoCardless, banco y tarjeta, el pago de una factura de
-- antes, el abono del TPV, un cobro sin factura y un pago con tarjeta sin cliente) y, además:
--   · una simplificada de la serie S (25,00, cobrada por el banco), a la 430 de «Clientes varios» (43000504);
--   · un suplido recibido de 1.000,00, con su asiento 572 / 55500024 (R23m);
--   · un pago a cuenta de dos facturas de antes (20,00 + 30,00);
--   · una factura de la serie 3 (12,10, cobrada por el banco);
--   · una factura de prueba (no sale nunca).
--   1. Preparar: cada caso con su asiento (simplificada 57200000 / 43000504; pago a cuenta 57200000 / 43000361 dos
--      veces, con «nº de factura-nombre»), y lo pendiente de la relación sin asiento, con su porqué.
--   2. No cuadra: dos cobros pendientes y una factura sin su PDF (dice cuál).
--   3. Resueltos y con el PDF: cuadra al céntimo con la relación (1.336,75 €; series X36, 3 y S) y sale todo: facturas,
--      simplificada, cobros y el suplido (como asiento, no como factura). La de prueba y la de Cegid, frenadas.
--   4. Cada serie con lo suyo: una factura de la 3 que la relación da en la 4 no cuadra. Un céntimo de más, tampoco.
--   5. La vuelta atrás: las funciones de la 1955, sin las nuevas.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA X36b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_x36_facturas(uuid,date)') is null then raise exception 'PRUEBA X36b · 0: falta la 20261130T2005.'; end if;
  if to_regprocedure('public.conta_qbo_relacion_del_mes(uuid,date)') is null then raise exception 'PRUEBA X36b · 0: falta la relación de cobros y facturas (R23f).'; end if;
end $$;
set local statement_timeout = '180s';
-- La persona de la gestoría desde el principio: al apuntar decisiones, la relación se mira con su cuenta.
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v_y uuid;
  v_430a uuid; v_430b uuid; v_705 uuid; v_477 uuid; v_521 uuid; v_t uuid := 'c0f36000-0000-4000-8000-0000000000a0'; v_s uuid := 'c0f36000-0000-4000-8000-0000000000a1';
begin
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-11-04' between starts_on and ends_on;
  if v_y is null then raise exception 'PRUEBA X36: la empresa del núcleo no tiene ejercicio 2026 (semilla K02).'; end if;
  insert into public.conta_erp10_facturas_fuera (company_id, account_id, encendido, cambiado_por_nombre) values (emp, a, true, 'prueba X36')
  on conflict (company_id) do update set encendido = true;
  insert into public.party (id, account_id, name) values
    ('c0f36000-0000-4000-8000-0000000000b1', a, 'Cliente de Prueba X36 Uno, S.L.'),
    ('c0f36000-0000-4000-8000-0000000000b2', a, 'Cliente de Prueba X36 Dos, S.L.'),
    ('c0f36000-0000-4000-8000-0000000000b3', a, 'Cliente de Prueba X36 Tres, S.L.');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, forma_cobro) values
    (emp, 'c0f36000-0000-4000-8000-0000000000b1', a, 361, 'gocardless'),
    (emp, 'c0f36000-0000-4000-8000-0000000000b2', a, 362, 'gocardless'),
    (emp, 'c0f36000-0000-4000-8000-0000000000b3', a, 363, 'gocardless');
  v_430a := public._conta_cobro_cuenta(emp, '43000361', 'Cliente de Prueba X36 Uno, S.L.', 'prueba X36');
  v_430b := public._conta_cobro_cuenta(emp, '43000362', 'Cliente de Prueba X36 Dos, S.L.', 'prueba X36');
  v_705 := public._conta_cobro_cuenta(emp, '70500000', 'Prestaciones de servicios', 'prueba X36');
  v_477 := public._conta_cobro_cuenta(emp, '47700021', 'IVA repercutido 21 %', 'prueba X36');
  v_521 := public._conta_cobro_cuenta(emp, '52100362', 'Suplidos Cliente de Prueba X36 Dos', 'prueba X36');

  -- 0 · Las facturas de Sumied, con su asiento de emisión (430 / 705 + 477, y la 521 del suplido), y la de Cegid.
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason) values
    ('c0f36000-0000-4000-8000-0000000000e1', a, emp, v_y, 1, '2026-11-29', 'X36/1-Cliente de Prueba X36 Uno, S.L.', 'customer_invoice', 'propuesto', 'seguro', 'Prueba X36'),
    ('c0f36000-0000-4000-8000-0000000000e2', a, emp, v_y, 1, '2026-11-29', 'X36/2-Cliente de Prueba X36 Dos, S.L.', 'customer_invoice', 'propuesto', 'seguro', 'Prueba X36'),
    ('c0f36000-0000-4000-8000-0000000000e3', a, emp, v_y, 1, '2026-11-10', 'C36/9-Cliente de Prueba X36 Tres, S.L.', 'customer_invoice', 'propuesto', 'seguro', 'Prueba X36');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
    (a, emp, 'c0f36000-0000-4000-8000-0000000000e1', 1, v_430a, 121, 0, 'X36/1'), (a, emp, 'c0f36000-0000-4000-8000-0000000000e1', 2, v_705, 0, 100, 'X36/1'),
    (a, emp, 'c0f36000-0000-4000-8000-0000000000e1', 3, v_477, 0, 21, 'X36/1'),
    (a, emp, 'c0f36000-0000-4000-8000-0000000000e2', 1, v_430b, 98.40, 0, 'X36/2'), (a, emp, 'c0f36000-0000-4000-8000-0000000000e2', 2, v_705, 0, 40, 'X36/2'),
    (a, emp, 'c0f36000-0000-4000-8000-0000000000e2', 3, v_477, 0, 8.40, 'X36/2'), (a, emp, 'c0f36000-0000-4000-8000-0000000000e2', 4, v_521, 0, 50, 'X36/2'),
    (a, emp, 'c0f36000-0000-4000-8000-0000000000e3', 1, v_430a, 12.10, 0, 'C36/9'), (a, emp, 'c0f36000-0000-4000-8000-0000000000e3', 2, v_705, 0, 10, 'C36/9'),
    (a, emp, 'c0f36000-0000-4000-8000-0000000000e3', 3, v_477, 0, 2.10, 'C36/9');
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text,
                                       issue_date, party_id, base, tax, total, entry_id) values
    ('c0f36000-0000-4000-8000-0000000000c1', a, emp, 'emitida', 'factura', 'automatica', 'X36', 2026, 1, 'X36/1', '2026-11-29', 'c0f36000-0000-4000-8000-0000000000b1', 100, 21, 121, 'c0f36000-0000-4000-8000-0000000000e1'),
    ('c0f36000-0000-4000-8000-0000000000c2', a, emp, 'emitida', 'factura', 'automatica', 'X36', 2026, 2, 'X36/2', '2026-11-29', 'c0f36000-0000-4000-8000-0000000000b2', 90, 8.40, 98.40, 'c0f36000-0000-4000-8000-0000000000e2'),
    ('c0f36000-0000-4000-8000-0000000000c3', a, emp, 'emitida', 'factura', 'automatica', 'C36', 2026, 9, 'C36/9', '2026-11-10', 'c0f36000-0000-4000-8000-0000000000b1', 10, 2.10, 12.10, 'c0f36000-0000-4000-8000-0000000000e3');

  -- El banco: una cuenta de caja inventada, su extracto y cinco movimientos de noviembre.
  insert into public.treasury_account (id, account_id, company_id, kind, name) values (v_t, a, emp, 'cash', 'Caja de prueba X36');
  insert into public.bank_statement (id, account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count,
                                     repeated_count, continuity, unchecked_reason)
  values (v_s, a, emp, v_t, 'fichero', 'n43', '2026-11-01', '2026-11-30', 5, 5, 0, 'sin_saldo', 'prueba X36');
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint) values
    ('c0f36000-0000-4000-8000-0000000000d1', a, emp, v_t, v_s, '2026-11-12', '2026-11-12', 60.50, 'x36-1', 'x36-1'),
    ('c0f36000-0000-4000-8000-0000000000d2', a, emp, v_t, v_s, '2026-11-13', '2026-11-13', 30.25, 'x36-2', 'x36-2'),
    ('c0f36000-0000-4000-8000-0000000000d3', a, emp, v_t, v_s, '2026-11-14', '2026-11-14', 10.00, 'x36-3', 'x36-3'),
    ('c0f36000-0000-4000-8000-0000000000d4', a, emp, v_t, v_s, '2026-11-20', '2026-11-20', 118.40, 'x36-4', 'x36-4'),
    ('c0f36000-0000-4000-8000-0000000000d5', a, emp, v_t, v_s, '2026-11-21', '2026-11-21', 15.00, 'x36-5', 'x36-5');
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, party_id, porque, cobro, mes, motor) values
    ('c0f36000-0000-4000-8000-0000000000d1', a, emp, '2026-11-12', 60.50, 'transferencia', 'casado', 'c0f36000-0000-4000-8000-0000000000b1', 'prueba X36', 60.50, '2026-11-01', 'prueba'),
    ('c0f36000-0000-4000-8000-0000000000d2', a, emp, '2026-11-13', 30.25, 'transferencia', 'por_confirmar', 'c0f36000-0000-4000-8000-0000000000b3', 'prueba X36', 0, '2026-11-01', 'prueba'),
    ('c0f36000-0000-4000-8000-0000000000d3', a, emp, '2026-11-14', 10.00, 'otra', 'sin_cliente', null, 'prueba X36', 0, '2026-11-01', 'prueba'),
    ('c0f36000-0000-4000-8000-0000000000d4', a, emp, '2026-11-20', 118.40, 'tarjeta', 'tarjeta', null, 'prueba X36', 0, '2026-11-01', 'prueba'),
    ('c0f36000-0000-4000-8000-0000000000d5', a, emp, '2026-11-21', 15.00, 'transferencia', 'casado', 'c0f36000-0000-4000-8000-0000000000b1', 'prueba X36', 15.00, '2026-11-01', 'prueba');
  -- El 13/11 paga una factura de antes (decidido); los dos pagos con tarjeta del 19/11: uno facturado, otro sin decidir.
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, factura, quien) values
    (emp, a, 'mov:c0f36000-0000-4000-8000-0000000000d2', 'paga_factura', '1/2745', 'prueba X36');
  insert into public.conta_banco_cobro_tarjeta (company_id, pagado_en, importe, account_id, movement_id, estado, porque) values
    (emp, timestamptz '2026-11-19 12:41:55+00', 98.40, a, 'c0f36000-0000-4000-8000-0000000000d4', 'sin_negociacion', 'prueba X36'),
    (emp, timestamptz '2026-11-19 15:00:00+00', 20.00, a, 'c0f36000-0000-4000-8000-0000000000d4', 'sin_negociacion', 'prueba X36');
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, quien) values
    (emp, a, 'tpv:2026-11-19T12:41:55Z|98.40', 'facturar', '0022', 362, 'prueba X36');
  -- Las líneas de Cegid de donde salen las facturas (retiradas al emitir) y su atadura a la factura (conta_gc_cobro_factura).
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, origen_clave, parte, retirada_at) values
    (emp, a, 'PM0X36A', '2026-11', 361, '0001', 'X36', 'prueba X36', 50, 60.50, 'mandada', null, null, now()),
    (emp, a, 'mov:c0f36000-0000-4000-8000-0000000000d1', '2026-11', 361, '0001', 'X36', 'prueba X36', 50, 60.50, 'mandada', 'mov:c0f36000-0000-4000-8000-0000000000d1', 'decision', now()),
    (emp, a, 'tpv:2026-11-19T12:41:55Z|98.40', '2026-11', 362, '0022', 'X36', 'prueba X36', 40, 98.40, 'mandada', 'tpv:2026-11-19T12:41:55Z|98.40', 'decision', now());
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values
    (emp, a, 'PM0X36A', 'c0f36000-0000-4000-8000-0000000000c1'),
    (emp, a, 'mov:c0f36000-0000-4000-8000-0000000000d1', 'c0f36000-0000-4000-8000-0000000000c1'),
    (emp, a, 'tpv:2026-11-19T12:41:55Z|98.40', 'c0f36000-0000-4000-8000-0000000000c2');
  -- GoCardless: el cobro de la Uno (noviembre) y uno de diciembre de la Uno, de un mes que factura Cegid.
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, party_id) values (emp, 'CU0X36A', a, 'Cliente de Prueba X36 Uno, S.L.', 'c0f36000-0000-4000-8000-0000000000b1');
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id) values (emp, 'MD0X36A', a, 'CU0X36A');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe) values
    (emp, 'PM0X36A', a, 'MD0X36A', 'paid_out', '2026-11-04', 60.50);
  -- Lo emitido, al final del bloque: desde el R23r, apuntar una línea de Cegid de una factura ya emitida para (_conta_qbo_ya_emitida).
  insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, emitida_por) values
    (emp, a, '2026-11', 'X36', 361, 'c0f36000-0000-4000-8000-0000000000c1', 'prueba X36'),
    (emp, a, '2026-11', 'X36', 362, 'c0f36000-0000-4000-8000-0000000000c2', 'prueba X36');
end $$;

-- Lo nuevo de noviembre.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v_y uuid;
  v_t uuid := 'c0f36000-0000-4000-8000-0000000000a0'; v_s uuid := 'c0f36000-0000-4000-8000-0000000000a1';
  v_504 uuid; v_430a uuid; v_430c uuid; v_705 uuid; v_477 uuid; v_572 uuid; v_555 uuid;
begin
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-11-04' between starts_on and ends_on;
  insert into public.party (id, account_id, name) values ('c0f36000-0000-4000-8000-0000000000b4', a, 'Clientes varios');
  v_504 := public._conta_cobro_cuenta(emp, '43000504', 'Clientes varios', 'prueba X36');
  v_430a := public._conta_cobro_cuenta(emp, '43000361', 'Cliente de Prueba X36 Uno, S.L.', 'prueba X36');
  v_430c := public._conta_cobro_cuenta(emp, '43000363', 'Cliente de Prueba X36 Tres, S.L.', 'prueba X36');
  v_705 := public._conta_cobro_cuenta(emp, '70500000', 'Prestaciones de servicios', 'prueba X36');
  v_477 := public._conta_cobro_cuenta(emp, '47700021', 'IVA repercutido 21 %', 'prueba X36');
  v_572 := public._conta_cobro_cuenta(emp, '57200000', 'Banco', 'prueba X36');
  v_555 := public._conta_cobro_cuenta(emp, '55500024', 'Suplidos Titular de Prueba X36', 'prueba X36');
  update public.customer_invoice set pdf_path = 'prueba-x36/X36-1.pdf' where id = 'c0f36000-0000-4000-8000-0000000000c1';
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint) values
    ('c0f36000-0000-4000-8000-0000000000d6', a, emp, v_t, v_s, '2026-11-22', '2026-11-22', 25.00, 'x36-6', 'x36-6'),
    ('c0f36000-0000-4000-8000-0000000000d7', a, emp, v_t, v_s, '2026-11-23', '2026-11-23', 1000.00, 'x36-7', 'x36-7'),
    ('c0f36000-0000-4000-8000-0000000000d8', a, emp, v_t, v_s, '2026-11-24', '2026-11-24', 50.00, 'x36-8', 'x36-8'),
    ('c0f36000-0000-4000-8000-0000000000d9', a, emp, v_t, v_s, '2026-11-25', '2026-11-25', 12.10, 'x36-9', 'x36-9');
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, party_id, porque, cobro, mes, motor) values
    ('c0f36000-0000-4000-8000-0000000000d6', a, emp, '2026-11-22', 25.00, 'transferencia', 'sin_cliente', null, 'prueba X36', 0, '2026-11-01', 'prueba'),
    ('c0f36000-0000-4000-8000-0000000000d7', a, emp, '2026-11-23', 1000.00, 'transferencia', 'por_confirmar', null, 'prueba X36', 0, '2026-11-01', 'prueba'),
    ('c0f36000-0000-4000-8000-0000000000d8', a, emp, '2026-11-24', 50.00, 'transferencia', 'casado', 'c0f36000-0000-4000-8000-0000000000b1', 'prueba X36', 50.00, '2026-11-01', 'prueba'),
    ('c0f36000-0000-4000-8000-0000000000d9', a, emp, '2026-11-25', 12.10, 'transferencia', 'casado', 'c0f36000-0000-4000-8000-0000000000b1', 'prueba X36', 12.10, '2026-11-01', 'prueba');
  -- La simplificada (serie S), con su asiento como lo deja conta_venta_emitir (430 de «Clientes varios»).
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason) values
    ('c0f36000-0000-4000-8000-0000000000e4', a, emp, v_y, 1, '2026-11-30', '2026/S/1-Clientes varios', 'customer_invoice', 'propuesto', 'seguro', 'Prueba X36'),
    ('c0f36000-0000-4000-8000-0000000000e5', a, emp, v_y, 4, '2026-11-23', 'Suplido recibido · Titular de Prueba X36', 'customer_payment', 'propuesto', 'seguro', 'Prueba X36'),
    ('c0f36000-0000-4000-8000-0000000000e6', a, emp, v_y, 1, '2026-11-29', '2026/3/1-Cliente de Prueba X36 Uno, S.L.', 'customer_invoice', 'propuesto', 'seguro', 'Prueba X36'),
    ('c0f36000-0000-4000-8000-0000000000e7', a, emp, v_y, 1, '2026-11-29', 'X36/3-Cliente de Prueba X36 Tres, S.L.', 'customer_invoice', 'propuesto', 'seguro', 'Prueba X36');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
    (a, emp, 'c0f36000-0000-4000-8000-0000000000e4', 1, v_504, 25, 0, '2026/S/1'), (a, emp, 'c0f36000-0000-4000-8000-0000000000e4', 2, v_705, 0, 20.66, '2026/S/1'),
    (a, emp, 'c0f36000-0000-4000-8000-0000000000e4', 3, v_477, 0, 4.34, '2026/S/1'),
    (a, emp, 'c0f36000-0000-4000-8000-0000000000e5', 1, v_572, 1000, 0, 'Suplido recibido'), (a, emp, 'c0f36000-0000-4000-8000-0000000000e5', 2, v_555, 0, 1000, 'Suplido recibido'),
    (a, emp, 'c0f36000-0000-4000-8000-0000000000e6', 1, v_430a, 12.10, 0, '2026/3/1'), (a, emp, 'c0f36000-0000-4000-8000-0000000000e6', 2, v_705, 0, 10, '2026/3/1'),
    (a, emp, 'c0f36000-0000-4000-8000-0000000000e6', 3, v_477, 0, 2.10, '2026/3/1'),
    (a, emp, 'c0f36000-0000-4000-8000-0000000000e7', 1, v_430c, 6.05, 0, 'X36/3'), (a, emp, 'c0f36000-0000-4000-8000-0000000000e7', 2, v_705, 0, 5, 'X36/3'),
    (a, emp, 'c0f36000-0000-4000-8000-0000000000e7', 3, v_477, 0, 1.05, 'X36/3');
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text,
                                       issue_date, party_id, base, tax, total, entry_id, pdf_path) values
    ('c0f36000-0000-4000-8000-0000000000c4', a, emp, 'emitida', 'factura', 'automatica', 'S', 2026, 1, '2026/S/1', '2026-11-30', 'c0f36000-0000-4000-8000-0000000000b4', 20.66, 4.34, 25, 'c0f36000-0000-4000-8000-0000000000e4', 'prueba-x36/S-1.pdf'),
    ('c0f36000-0000-4000-8000-0000000000c5', a, emp, 'emitida', 'factura', 'automatica', '3', 2026, 1, '2026/3/1', '2026-11-29', 'c0f36000-0000-4000-8000-0000000000b1', 10, 2.10, 12.10, 'c0f36000-0000-4000-8000-0000000000e6', 'prueba-x36/3-1.pdf'),
    ('c0f36000-0000-4000-8000-0000000000c6', a, emp, 'emitida', 'factura', 'automatica', 'X36', 2026, 3, 'X36/3', '2026-11-29', 'c0f36000-0000-4000-8000-0000000000b3', 5, 1.05, 6.05, 'c0f36000-0000-4000-8000-0000000000e7', null);
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, texto, quien) values
    (emp, a, 'mov:c0f36000-0000-4000-8000-0000000000d6', 'simplificada', 'Venta de prueba X36', 'prueba X36');
  insert into public.conta_qbo_simplificada_emitida (company_id, account_id, clave, mes, invoice_id, cent, pdf_datos, emitida_por) values
    (emp, a, 'mov:c0f36000-0000-4000-8000-0000000000d6', '2026-11', 'c0f36000-0000-4000-8000-0000000000c4', 2500, '{}'::jsonb, 'prueba X36');
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, cuenta_id, titular, asiento_id, quien) values
    (emp, a, 'mov:c0f36000-0000-4000-8000-0000000000d7', 'suplido_recibido', v_555, 'Titular de Prueba X36', 'c0f36000-0000-4000-8000-0000000000e5', 'prueba X36');
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, cliente, quien) values
    (emp, a, 'mov:c0f36000-0000-4000-8000-0000000000d8', 'paga_factura', 361, 'prueba X36');
  insert into public.conta_banco_decision_parte (company_id, account_id, clave, factura, cent, quien) values
    (emp, a, 'mov:c0f36000-0000-4000-8000-0000000000d8', '1/2800', 2000, 'prueba X36'),
    (emp, a, 'mov:c0f36000-0000-4000-8000-0000000000d8', '1/2801', 3000, 'prueba X36');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, origen_clave, parte, retirada_at) values
    (emp, a, 'mov:c0f36000-0000-4000-8000-0000000000d9', '2026-11', 361, '0003', '3', 'prueba X36', 10, 12.10, 'mandada', 'mov:c0f36000-0000-4000-8000-0000000000d9', 'decision', now());
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values
    (emp, a, 'mov:c0f36000-0000-4000-8000-0000000000d9', 'c0f36000-0000-4000-8000-0000000000c5');
  -- Lo emitido, al final del bloque: desde el R23r, apuntar una línea de Cegid de una factura ya emitida para (_conta_qbo_ya_emitida).
  insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, emitida_por, prueba) values
    (emp, a, '2026-11', '3', 361, 'c0f36000-0000-4000-8000-0000000000c5', 'prueba X36', false),
    (emp, a, '2026-11', 'X36', 363, 'c0f36000-0000-4000-8000-0000000000c6', 'prueba X36', true);
end $$;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 1 · Preparar ----------------------------------------------------------------------------------------------------------
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb; r record;
begin
  perform public.conta_gc_asientos_preparar(emp, '2026-11-01', 'Persona de Prueba X36');
  v := public.conta_x36_cobros_preparar(emp, '2026-11-01', 'Persona de Prueba X36');
  raise notice 'PRUEBA X36b · 1: %', v->>'texto';
  -- La simplificada: banco / la 430 de su factura (43000504).
  select a.entry_id, (select string_agg(ca.code || ':' || l.debit || ':' || l.credit, ' ' order by l.position) from public.journal_line l
                       join public.company_account ca on ca.id = l.company_account_id where l.entry_id = a.entry_id) as lineas into r
    from public.conta_erp10_cobro_asiento a where a.company_id = emp and a.clave = 'simpl:mov:c0f36000-0000-4000-8000-0000000000d6';
  if r.lineas is distinct from '57200000:25.00:0.00 43000504:0.00:25.00' then raise exception 'PRUEBA X36b · 1: la simplificada, banco / 43000504: %', r.lineas; end if;
  -- El pago a cuenta de dos facturas de antes: una línea por factura, con «nº de factura-nombre».
  select (select string_agg(ca.code || ':' || l.debit || ':' || l.credit || ':' || l.concept, ' | ' order by l.position) from public.journal_line l
           join public.company_account ca on ca.id = l.company_account_id where l.entry_id = a.entry_id) as lineas into r
    from public.conta_erp10_cobro_asiento a where a.company_id = emp and a.clave = 'antes:mov:c0f36000-0000-4000-8000-0000000000d8';
  if r.lineas is distinct from '57200000:50.00:0.00:1/2800-Cliente de Prueba X36 Uno, S.L. | 43000361:0.00:20.00:1/2800-Cliente de Prueba X36 Uno, S.L. | 43000361:0.00:30.00:1/2801-Cliente de Prueba X36 Uno, S.L.' then
    raise exception 'PRUEBA X36b · 1: el pago a cuenta, una línea por factura: %', r.lineas;
  end if;
  -- La factura de la serie 3, cobrada por el banco.
  if not exists (select 1 from public.conta_erp10_cobro_asiento where company_id = emp and clave = 'cobro:mov:c0f36000-0000-4000-8000-0000000000d9' and entry_id is not null and cuenta = '43000361') then
    raise exception 'PRUEBA X36b · 1: el cobro de la factura de la serie 3.';
  end if;
  -- El suplido recibido no lleva otro asiento ni factura: solo el suyo.
  if exists (select 1 from public.conta_erp10_cobro_asiento where company_id = emp and clave like '%d7') then raise exception 'PRUEBA X36b · 1: el suplido recibido no lleva otro asiento.'; end if;
  -- Lo pendiente de la relación, sin asiento y con su porqué.
  if (select count(*) from public.conta_erp10_cobro_asiento where company_id = emp and entry_id is null and cardinality(pendiente) > 0
       and clave in ('sin_factura:mov:c0f36000-0000-4000-8000-0000000000d5', 'sin_cliente:tpv:2026-11-19T15:00:00Z|20.00')) <> 2 then
    raise exception 'PRUEBA X36b · 1: los dos cobros pendientes de la relación, sin asiento: %',
      (select jsonb_agg(jsonb_build_object('c', clave, 'p', pendiente)) from public.conta_erp10_cobro_asiento where company_id = emp and cardinality(pendiente) > 0);
  end if;
  raise notice 'PRUEBA X36b · 1: simplificada, pago a cuenta (una línea por factura), serie 3 y lo pendiente con su porqué.';
end $$;

-- 2 · No cuadra: cobros pendientes y una factura sin PDF -----------------------------------------------------------------
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb;
begin
  v := public.conta_x36_del_mes(emp, '2026-11-01');
  if (v->>'cuadra')::boolean then raise exception 'PRUEBA X36b · 2: con pendientes y sin un PDF no cuadra.'; end if;
  if v->'lo_del_mes'->'sin_pdf' <> '["X36/2"]'::jsonb or (v->'lo_del_mes'->>'facturas_con_pdf')::int <> 3 then
    raise exception 'PRUEBA X36b · 2: dice qué factura no tiene su PDF: %', v->'lo_del_mes';
  end if;
  if public._conta_erp10_factura_frenada(emp, 'c0f36000-0000-4000-8000-0000000000e1') then null; else raise exception 'PRUEBA X36b · 2: sin cuadrar, frenada.'; end if;
  raise notice 'PRUEBA X36b · 2: no cuadra (2 cobros pendientes; X36/2 sin su PDF) y no sale nada.';
end $$;

-- 3 · Resueltos y con el PDF: cuadra al céntimo y sale -------------------------------------------------------------------
reset role;
insert into public.conta_banco_decision (company_id, account_id, clave, decision, quien) values
  ('c0e20000-0000-4000-8000-0000000000e2', 'c0e20000-0000-4000-8000-0000000000e0', 'mov:c0f36000-0000-4000-8000-0000000000d5', 'no_es_cobro', 'prueba X36'),
  ('c0e20000-0000-4000-8000-0000000000e2', 'c0e20000-0000-4000-8000-0000000000e0', 'tpv:2026-11-19T15:00:00Z|20.00', 'no_es_cobro', 'prueba X36');
update public.customer_invoice set pdf_path = 'prueba-x36/X36-2.pdf' where id = 'c0f36000-0000-4000-8000-0000000000c2';
set local role authenticated;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb; e uuid;
begin
  perform public.conta_x36_cobros_preparar(emp, '2026-11-01', 'Persona de Prueba X36');
  v := public.conta_x36_del_mes(emp, '2026-11-01');
  if not (v->>'cuadra')::boolean then raise exception 'PRUEBA X36b · 3: resuelto y con el PDF tiene que cuadrar: % · relación %', v->'lo_del_mes', v->'relacion'; end if;
  if (v->'lo_del_mes'->>'cobros_cent')::bigint <> 133675 or (v->'relacion'->>'cobrado_cent')::bigint <> 133675 then
    raise exception 'PRUEBA X36b · 3: lo cobrado, al céntimo (1.336,75): % · %', v->'lo_del_mes'->>'cobros_cent', v->'relacion'->>'cobrado_cent';
  end if;
  if v->'lo_del_mes'->'por_serie' <> '{"3": {"n": 1, "cent": 1210}, "S": {"n": 1, "cent": 2500}, "X36": {"n": 2, "cent": 21940}}'::jsonb then
    raise exception 'PRUEBA X36b · 3: cada serie con lo suyo: %', v->'lo_del_mes'->'por_serie';
  end if;
  foreach e in array array['c0f36000-0000-4000-8000-0000000000e1', 'c0f36000-0000-4000-8000-0000000000e2', 'c0f36000-0000-4000-8000-0000000000e4',
                           'c0f36000-0000-4000-8000-0000000000e5', 'c0f36000-0000-4000-8000-0000000000e6']::uuid[] loop
    if public._conta_erp10_factura_frenada(emp, e) then raise exception 'PRUEBA X36b · 3: con el mes cuadrado, % sale.', e; end if;
  end loop;
  if exists (select 1 from public.customer_invoice where entry_id = 'c0f36000-0000-4000-8000-0000000000e5') then raise exception 'PRUEBA X36b · 3: el suplido no es una factura.'; end if;
  if not public._conta_erp10_factura_frenada(emp, 'c0f36000-0000-4000-8000-0000000000e7') then raise exception 'PRUEBA X36b · 3: la factura de prueba no sale nunca.'; end if;
  if not public._conta_erp10_factura_frenada(emp, 'c0f36000-0000-4000-8000-0000000000e3') then raise exception 'PRUEBA X36b · 3: la de Cegid sigue frenada por el ajuste.'; end if;
  raise notice 'PRUEBA X36b · 3: cuadra al céntimo (133675 = 133675; X36, 3 y S) y salen facturas, simplificada, cobros y el suplido; la de prueba y la de Cegid, no.';
end $$;

-- 4 · Cada serie con lo suyo, y un céntimo -------------------------------------------------------------------------------
reset role;
update public.conta_factura_sumied_emitida set serie = '4' where invoice_id = 'c0f36000-0000-4000-8000-0000000000c5';
set local role authenticated;
do $$ begin
  if (public.conta_x36_del_mes('c0e20000-0000-4000-8000-0000000000e2', '2026-11-01')->>'cuadra')::boolean then
    raise exception 'PRUEBA X36b · 4: una factura de la serie 3 que la relación da en la 4 no cuadra.';
  end if;
end $$;
reset role;
update public.conta_factura_sumied_emitida set serie = '3' where invoice_id = 'c0f36000-0000-4000-8000-0000000000c5';
update public.journal_line set debit = case when debit > 0 then 1000.01 else 0 end, credit = case when credit > 0 then 1000.01 else 0 end
 where entry_id = 'c0f36000-0000-4000-8000-0000000000e5';
set local role authenticated;
do $$ begin
  if (public.conta_x36_del_mes('c0e20000-0000-4000-8000-0000000000e2', '2026-11-01')->>'cuadra')::boolean then
    raise exception 'PRUEBA X36b · 4: un céntimo de más no cuadra.';
  end if;
  raise notice 'PRUEBA X36b · 4: la serie cambiada no cuadra; un céntimo de más, tampoco.';
end $$;

-- 5 · La vuelta atrás ----------------------------------------------------------------------------------------------------
reset role;
\i supabase/vuelta-atras/20261130T2005_x36_casos_de_noviembre.down.sql
do $$ begin
  if to_regprocedure('public._conta_x36_facturas(uuid,date)') is not null or to_regprocedure('public._conta_x36_suplidos(uuid,date)') is not null
     or strpos(pg_get_functiondef('public._conta_erp10_factura_frenada(uuid,uuid)'::regprocedure), 'conta_qbo_simplificada_emitida') > 0
     or strpos(pg_get_functiondef('public._conta_x36_cobros_plan(uuid,date)'::regprocedure), 'simpl:') > 0 then
    raise exception 'PRUEBA X36b · 5: la vuelta atrás tiene que dejar las funciones de la 1955.';
  end if;
  raise notice 'PRUEBA X36b · 5: vuelta atrás: las funciones de la 1955, sin las nuevas.';
end $$;

rollback;

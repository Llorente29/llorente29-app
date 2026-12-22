-- supabase/staging/sql/20261222_oh4kyy_cobros_a_erp10_al_dia_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261222T2350 (ESP7 · los cobros a ERP10 cada día, cobro a cobro), con \i dentro de la transacción y ROLLBACK:
-- staging no cambia. Nombra los objetos que cambian: public._conta_erp10_factura_frenada, public._conta_x36_cuenta_cliente,
-- public.conta_x36_cobros_preparar, public.conta_gc_asientos_preparar y public.conta_erp10_facturas_al_emitir_poner.
--
-- En la gestoría del núcleo (semilla K02), con el noviembre inventado de la prueba del X36 (20261130_x36_casos_de_noviembre) y, además, un
-- movimiento del que solo se sabe una parte, un cliente sin código y GoCardless con sus casos (T11: todo inventado).
--   1. Apagado: la pasada no hace nada, y el freno es el de siempre.
--   2. Banco y tarjeta: sale lo casado (validado y sin freno, con el mes sin cuadrar); esperan, con su porqué, lo que no se sabe de quién es, el
--      movimiento a medias, el que sumaría dos veces y el abono del TPV sin todos sus pagos. El suplido sigue frenado.
--   2b y 4b. Lo que encontró la revisión, cada caso en su punto de vuelta: un asiento anulado o descartado no se rehace; uno preparado a mano que ya
--      no dice lo mismo no sale; ni uno casado en Bancos con otro; ni una devolución a otra cuenta; ni el cobro de una factura de prueba.
--   4c. Lo de la segunda revisión: lo que ya fue a ERP10 y se anuló no vuelve a salir, tampoco pulsando «Preparar»; lo descartado no apunta otro cobro;
--      lo facturado al cobrarse (C5) no se repite y deja salir su devolución; un recibo devuelto que paga el banco; un movimiento con un suplido o
--      facturado entre dos meses; un cobro corregido después de salir; el abono ya casado; y el aviso del segundo cobro, que se apaga.
--   3. Cuando se resuelve lo que faltaba, sale. Otra pasada: nada dos veces.
--   4. GoCardless: sale el cobro con factura, y la devolución de uno que salió; esperan los que no tienen cliente; lo devuelto sin facturar y el
--      ingreso de la liquidación no salen por aquí. Si la 430 no es la de la factura, espera.
--   5. Los dos «Preparar» a mano, con el resto: siguen haciendo lo suyo, y lo preparado a mano espera al mes. Al apagar, vuelve el freno.
--   6. El interruptor (administrador, con la salida encendida) y la pasada de todas: un fallo avisa y no para.
--   7. La vuelta atrás: las cinco funciones como estaban, y fuera lo nuevo.
-- sin usuario: lo nuevo lo llama el cron, sin sesión de pantalla; quién puede y quién no se mira con has_function_privilege y con otra persona (1 y 6).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ESP7: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '180s';
-- Staging no tiene la tabla de las devoluciones (A20o) ni el plan de la A20q: aquí dentro, como en producción.
create table if not exists public.conta_gc_devolucion (
  company_id uuid not null references public.company(id) on delete cascade, account_id uuid not null references public.accounts(id) on delete cascade,
  gc_id text not null, fecha date not null, payout_gc_id text, origen text not null, creado_en timestamptz not null default now(), primary key (company_id, gc_id));
\i supabase/migrations/20261209T1700_a20q_cobro_cliente_de_la_factura.sql
create temp table _esp7_antes on commit drop as
  select p.oid::regprocedure::text as f, md5(p.prosrc) as m from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('_conta_erp10_factura_frenada', '_conta_x36_cuenta_cliente', 'conta_x36_cobros_preparar', 'conta_gc_asientos_preparar', 'conta_erp10_facturas_al_emitir_poner');
\i supabase/migrations/20261222T2350_oh4kyy_cobros_a_erp10_al_dia.sql
\i supabase/migrations/20261222T2350_oh4kyy_cobros_a_erp10_al_dia.sql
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

-- Lo de esta prueba: la salida encendida; un movimiento de 40,00 del que se saben 30,00 (de un cliente sin código, con su factura en la 43000364); y
-- los casos de GoCardless.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v_y uuid; v_430d uuid; v_705 uuid;
  v_t uuid := 'c0f36000-0000-4000-8000-0000000000a0'; v_s uuid := 'c0f36000-0000-4000-8000-0000000000a1';
begin
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-11-04' between starts_on and ends_on;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, codigo_erp10, largo_subcuenta, encendida, desde, facturas_al_emitir)
  values (emp, a, '7788', 8, true, '2026-11-01', true) on conflict (company_id) do update set encendida = true, desde = '2026-11-01', facturas_al_emitir = true;
  insert into public.party (id, account_id, name) values ('c0f36000-0000-4000-8000-0000000000b5', a, 'Cliente de Prueba ESP7 Sin Código, S.L.');
  v_430d := public._conta_cobro_cuenta(emp, '43000364', 'Cliente de Prueba ESP7 Sin Código, S.L.', 'prueba ESP7');
  v_705 := public._conta_cobro_cuenta(emp, '70500000', 'Prestaciones de servicios', 'prueba ESP7');
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason) values
    ('c0f36000-0000-4000-8000-0000000000e8', a, emp, v_y, 1, '2026-11-29', 'X36/8-Cliente de Prueba ESP7', 'customer_invoice', 'propuesto', 'seguro', 'Prueba ESP7'),
    ('c0f36000-0000-4000-8000-0000000000e9', a, emp, v_y, 1, '2026-11-29', 'X36/9-Cliente de Prueba X36 Tres, S.L.', 'customer_invoice', 'propuesto', 'seguro', 'Prueba ESP7');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
    (a, emp, 'c0f36000-0000-4000-8000-0000000000e8', 1, v_430d, 30, 0, 'X36/8'), (a, emp, 'c0f36000-0000-4000-8000-0000000000e8', 2, v_705, 0, 30, 'X36/8'),
    (a, emp, 'c0f36000-0000-4000-8000-0000000000e9', 1, public._conta_cobro_cuenta(emp, '43000363', 'Cliente de Prueba X36 Tres, S.L.', 'prueba ESP7'), 22, 0, 'X36/9'),
    (a, emp, 'c0f36000-0000-4000-8000-0000000000e9', 2, v_705, 0, 22, 'X36/9');
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, base, tax, total, entry_id, pdf_path) values
    ('c0f36000-0000-4000-8000-0000000000c8', a, emp, 'emitida', 'factura', 'automatica', 'X36', 2026, 8, 'X36/8', '2026-11-29', 'c0f36000-0000-4000-8000-0000000000b5', 30, 0, 30, 'c0f36000-0000-4000-8000-0000000000e8', 'prueba/8.pdf'),
    ('c0f36000-0000-4000-8000-0000000000c9', a, emp, 'emitida', 'factura', 'automatica', 'X36', 2026, 9, 'X36/9', '2026-11-29', 'c0f36000-0000-4000-8000-0000000000b3', 22, 0, 22, 'c0f36000-0000-4000-8000-0000000000e9', 'prueba/9.pdf');
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint) values
    ('c0f36000-0000-4000-8000-0000000000da', a, emp, v_t, v_s, '2026-11-26', '2026-11-26', 40.00, 'esp7-10', 'esp7-10');
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, party_id, porque, cobro, mes, motor) values
    ('c0f36000-0000-4000-8000-0000000000da', a, emp, '2026-11-26', 40.00, 'transferencia', 'casado', 'c0f36000-0000-4000-8000-0000000000b5', 'prueba ESP7', 40.00, '2026-11-01', 'prueba');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, origen_clave, parte, retirada_at) values
    (emp, a, 'mov:c0f36000-0000-4000-8000-0000000000da', '2026-11', 364, '0001', 'X36', 'prueba ESP7', 30, 30, 'mandada', 'mov:c0f36000-0000-4000-8000-0000000000da', 'decision', now()),
    (emp, a, 'PM0ESP7DEV', '2026-11', 363, '0001', 'X36', 'prueba ESP7', 22, 22, 'mandada', null, null, now());
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values
    (emp, a, 'mov:c0f36000-0000-4000-8000-0000000000da', 'c0f36000-0000-4000-8000-0000000000c8'), (emp, a, 'PM0ESP7DEV', 'c0f36000-0000-4000-8000-0000000000c9');
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, party_id) values
    (emp, 'CU0ESP7C', a, 'Cliente de Prueba X36 Tres, S.L.', 'c0f36000-0000-4000-8000-0000000000b3'), (emp, 'CU0ESP7N', a, 'Nadie de Prueba ESP7', null);
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id) values (emp, 'MD0ESP7C', a, 'CU0ESP7C'), (emp, 'MD0ESP7N', a, 'CU0ESP7N');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe) values
    (emp, 'PM0ESP7DEV', a, 'MD0ESP7C', 'charged_back', '2026-11-05', 22),   -- facturado y devuelto el 09
    (emp, 'PM0ESP7NOF', a, 'MD0ESP7C', 'charged_back', '2026-11-06', 33),   -- devuelto sin facturar
    (emp, 'PM0ESP7NAD', a, 'MD0ESP7N', 'paid_out', '2026-11-07', 44),       -- no se sabe de quién es
    (emp, 'PM0ESP7OCT', a, 'MD0ESP7C', 'charged_back', '2026-10-05', 55);   -- cobrado en octubre (solo está en ERP10), devuelto en noviembre
  insert into public.conta_gc_devolucion (company_id, account_id, gc_id, fecha, origen) values
    (emp, a, 'PM0ESP7DEV', '2026-11-09', 'prueba'), (emp, a, 'PM0ESP7NOF', '2026-11-10', 'prueba'), (emp, a, 'PM0ESP7OCT', '2026-11-11', 'prueba')
  on conflict (company_id, gc_id) do update set fecha = excluded.fecha;
  update public.conta_gc_cobro set devuelto_el = null where company_id = emp and gc_id like 'PM0ESP7%';
  insert into public.conta_gc_payout (company_id, gc_id, account_id, estado, importe, llegada) values (emp, 'PO0ESP7', a, 'paid', 60.50, '2026-11-08');
  insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, emitida_por, prueba) values
    (emp, a, '2026-11', 'X36', 364, 'c0f36000-0000-4000-8000-0000000000c8', 'prueba ESP7', false), (emp, a, '2026-11', 'X36', 365, 'c0f36000-0000-4000-8000-0000000000c9', 'prueba ESP7', false);
end $$;

-- Lo que dicen las dos tablas, a la vista.
create function pg_temp.como(p_clave text) returns text language sql as $$
  select coalesce((select format('%s %s%s%s', case when a.al_dia then 'suelto' else 'quieto' end, coalesce(e.status, 'sin asiento'),
                     case when e.id is not null then case when public._conta_erp10_factura_frenada(a.company_id, e.id) then ' frenado' else ' sale' end else '' end,
                     case when cardinality(a.pendiente) > 0 then ' · ' || a.pendiente[1] else '' end)
     from (select company_id, clave, entry_id, al_dia, pendiente from public.conta_erp10_cobro_asiento union all
           select company_id, clase || ':' || gc_id, entry_id, al_dia, pendiente from public.conta_gc_asiento) a
     left join public.journal_entry e on e.id = a.entry_id
    where a.company_id = 'c0e20000-0000-4000-8000-0000000000e2' and a.clave = p_clave), 'no está') $$;
create function pg_temp.es(p_caso text, p_clave text, p_como text) returns void language plpgsql as $$
declare v text := pg_temp.como(p_clave);
begin if v not like p_como then raise exception 'PRUEBA ESP7 · %: % tenía que estar «%» y está «%».', p_caso, p_clave, p_como, v; end if; end $$;

-- 1 · Apagado -----------------------------------------------------------------------------------------------------------
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb;
begin
  v := public.conta_erp10_cobros_al_dia(emp);
  if (v->>'hecho')::boolean or exists (select 1 from public.conta_erp10_cobro_asiento where company_id = emp and clave like '%c0f36000%') then raise exception 'PRUEBA ESP7 · 1: apagado no hace nada: %', v; end if;
  if has_function_privilege('authenticated', 'public.conta_erp10_cobros_al_dia(uuid,numeric)', 'execute') or has_function_privilege('authenticated', 'public._conta_x36_cobro_soltar(uuid,jsonb,text)', 'execute')
     or has_function_privilege('anon', 'public.conta_erp10_cobros_al_dia_poner(uuid,boolean,text)', 'execute') or has_function_privilege('authenticated', 'public._conta_gc_asiento_preparar_uno(uuid,jsonb,text)', 'execute') then
    raise exception 'PRUEBA ESP7 · 1: la pasada y lo de dentro no se llaman desde la pantalla.'; end if;
  raise notice 'PRUEBA ESP7 · 1: apagado, nada. OK';
end $$;

-- 2b · Lo preparado a mano antes de encender ------------------------------------------------------------------------------
create function pg_temp.fallo(p_caso text, v jsonb, p_como text) returns void language plpgsql as $$
begin if not exists (select 1 from jsonb_array_elements(v->'fallos') f where f->>'porque' like p_como) then raise exception 'PRUEBA ESP7 · %: falta el fallo «%»: %', p_caso, p_como, v; end if; end $$;
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb; m constant text := 'mov:c0f36000-0000-4000-8000-0000000000'; v_e uuid;
begin
  update public.conta_erp10_salida_empresa set cobros_al_dia = true, cobros_al_dia_desde = '2026-11-01', cobros_al_dia_por = 'c0e20000-0000-4000-8000-0000000000e1' where company_id = emp;
  -- a · Preparado con un trozo (20,00 de 50,00); otro, a un cliente que luego se corrige.
  begin
    delete from public.conta_banco_decision_parte where company_id = emp and clave = m || 'd8' and factura = '1/2801';
    perform public.conta_x36_cobros_preparar(emp, '2026-11-01', 'A mano');
    perform pg_temp.es('2b', 'antes:' || m || 'd8', 'quieto propuesto frenado');
    insert into public.conta_banco_decision_parte (company_id, account_id, clave, factura, cent, quien) values (emp, a, m || 'd8', '1/2801', 3000, 'prueba');
    update public.conta_banco_cobro set party_id = 'c0f36000-0000-4000-8000-0000000000b2' where movement_id = 'c0f36000-0000-4000-8000-0000000000d2';
    update public.conta_banco_decision set cliente = 362 where company_id = emp and clave = m || 'd2';
    v := public._conta_x36_cobros_al_dia(emp, '2026-11-01', 'prueba ESP7', 60);
    perform pg_temp.fallo('2b', v, 'Ya tiene un asiento con otra cuenta%');
    if jsonb_array_length(v->'fallos') <> 2 then raise exception 'PRUEBA ESP7 · 2b: dos no dicen lo mismo: %', v; end if;
    perform pg_temp.es('2b', 'antes:' || m || 'd8', 'quieto propuesto frenado');
    perform pg_temp.es('2b', 'antes:' || m || 'd2', 'quieto propuesto frenado');
    perform pg_temp.es('2b', 'cobro:' || m || 'd1', 'suelto validado sale');
    -- Lo preparado a mano que no se suelta cuenta entre lo que espera.
    if (select count(*) from public._conta_cobros_que_esperan(emp, '2026-11-01') w where w.clave in ('antes:' || m || 'd8', 'antes:' || m || 'd2', 'cobro:' || m || 'da')) <> 3 then raise exception 'PRUEBA ESP7 · 2b: lo quieto a mano también espera.'; end if;
    raise exception 'deshacer' using errcode = 'ESP7T';
  exception when sqlstate 'ESP7T' then null; end;
  -- b · Casado en Bancos con otro asiento: no sale. Con el suyo, sí.
  begin
    perform public.conta_x36_cobros_preparar(emp, '2026-11-01', 'A mano');
    insert into public.bank_match (account_id, company_id, movement_id, kind, journal_entry_id, entry_created, amount, confidence, reason, by_who, status)
    values (a, emp, 'c0f36000-0000-4000-8000-0000000000d2', 'asiento', 'c0f36000-0000-4000-8000-0000000000e5', false, 30.25, 'seguro', 'prueba', 'persona', 'vivo') returning id into v_e;
    v := public._conta_x36_cobros_al_dia(emp, '2026-11-01', 'prueba ESP7', 60);
    perform pg_temp.fallo('2b', v, 'Este movimiento está casado en Bancos con otro%');
    perform pg_temp.es('2b', 'antes:' || m || 'd2', 'quieto propuesto frenado');
    update public.bank_match set journal_entry_id = (select entry_id from public.conta_erp10_cobro_asiento where company_id = emp and clave = 'antes:' || m || 'd2') where id = v_e;
    v := public._conta_x36_cobros_al_dia(emp, '2026-11-01', 'prueba ESP7', 60);
    perform pg_temp.es('2b', 'antes:' || m || 'd2', 'suelto validado sale');
    raise exception 'deshacer' using errcode = 'ESP7T';
  exception when sqlstate 'ESP7T' then null; end;
  -- c · Una devolución de diciembre de un cobro de noviembre que no ha salido.
  begin
    perform public.conta_gc_asientos_preparar(emp, '2026-11-01', 'A mano');
    delete from public.conta_gc_asiento where company_id = emp and clase = 'devolucion' and gc_id = 'PM0ESP7DEV';
    update public.conta_gc_devolucion set fecha = '2026-12-03' where company_id = emp and gc_id = 'PM0ESP7DEV';
    v := public._conta_gc_cobros_al_dia(emp, '2026-12-01', 'prueba ESP7', 60);
    perform pg_temp.es('2b', 'devolucion:PM0ESP7DEV', 'quieto sin asiento · Su cobro todavía no ha salido%');
    raise exception 'deshacer' using errcode = 'ESP7T';
  exception when sqlstate 'ESP7T' then null; end;
  -- d · Una propuesta de GoCardless descartada: ni asiento ni cobro en la factura. Y el cobro de una factura de prueba.
  begin
    insert into public.journal_dismissal (account_id, company_id, source_type, source_key, reason) values (a, emp, 'customer_payment', md5(emp::text || ':cobro:PM0X36A')::uuid::text, 'prueba');
    v := public._conta_gc_cobros_al_dia(emp, '2026-11-01', 'prueba ESP7', 60);
    perform pg_temp.fallo('2b', v, 'Alguien descartó%');
    if exists (select 1 from public.customer_invoice_payment where note = 'GoCardless PM0X36A') then raise exception 'PRUEBA ESP7 · 2b: descartado y apuntado como cobrado.'; end if;
    raise exception 'deshacer' using errcode = 'ESP7T';
  exception when sqlstate 'ESP7T' then null; end;
  begin
    update public.conta_factura_sumied_emitida set prueba = true where company_id = emp and invoice_id = 'c0f36000-0000-4000-8000-0000000000c1';
    v := public._conta_gc_cobros_al_dia(emp, '2026-11-01', 'prueba ESP7', 60);
    perform pg_temp.es('2b', 'cobro:PM0X36A', 'quieto sin asiento · Su factura es de prueba%');
    raise exception 'deshacer' using errcode = 'ESP7T';
  exception when sqlstate 'ESP7T' then null; end;
  -- e · La devolución, a la misma cuenta que su cobro; y el reparto, a la 430 de su factura.
  begin
    update public.conta_gc_cobro set estado = 'paid_out', devuelto_el = null where company_id = emp and gc_id = 'PM0ESP7DEV';
    delete from public.conta_gc_devolucion where company_id = emp and gc_id = 'PM0ESP7DEV';
    insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (emp, a, 'PM0X36A:reparto', 'c0f36000-0000-4000-8000-0000000000c5');
    update public.customer_invoice set party_id = 'c0f36000-0000-4000-8000-0000000000b2' where id = 'c0f36000-0000-4000-8000-0000000000c5';
    v := public._conta_gc_cobros_al_dia(emp, '2026-11-01', 'prueba ESP7', 60);
    perform pg_temp.es('2b', 'cobro:PM0ESP7DEV', 'suelto validado sale');
    perform pg_temp.es('2b', 'cobro:PM0X36A', 'quieto sin asiento · La 430 del cliente no es la de su factura');
    update public.conta_cobro_cliente set codigo_cliente = 9777 where company_id = emp and party_id = 'c0f36000-0000-4000-8000-0000000000b3';
    update public.conta_gc_cobro set estado = 'charged_back' where company_id = emp and gc_id = 'PM0ESP7DEV';
    insert into public.conta_gc_devolucion (company_id, account_id, gc_id, fecha, origen) values (emp, a, 'PM0ESP7DEV', '2026-11-09', 'prueba');
    v := public._conta_gc_cobros_al_dia(emp, '2026-11-01', 'prueba ESP7', 60);
    perform pg_temp.es('2b', 'devolucion:PM0ESP7DEV', 'quieto sin asiento · Su cobro fue a otra cuenta%');
    raise exception 'deshacer' using errcode = 'ESP7T';
  exception when sqlstate 'ESP7T' then null; end;
  update public.conta_erp10_salida_empresa set cobros_al_dia = false where company_id = emp;
  raise notice 'PRUEBA ESP7 · 2b: lo preparado a mano, lo casado en Bancos, lo descartado, la factura de prueba y la devolución. OK';
end $$;

-- 2 · Banco y tarjeta ---------------------------------------------------------------------------------------------------
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb; m constant text := 'mov:c0f36000-0000-4000-8000-0000000000';
begin
  update public.conta_erp10_salida_empresa set cobros_al_dia = true, cobros_al_dia_desde = '2026-11-01', cobros_al_dia_por = 'c0e20000-0000-4000-8000-0000000000e1' where company_id = emp;
  -- El mismo movimiento (12,10), ya apuntado por otro lado en otro mes: no puede salir dos veces.
  insert into public.conta_erp10_cobro_asiento (company_id, account_id, clave, clase, fecha, importe, entry_id, pendiente)
  values (emp, a, 'antes:' || m || 'd9', 'factura_de_antes', '2026-12-01', 12.10, 'c0f36000-0000-4000-8000-0000000000e5', '{}');
  v := public._conta_x36_cobros_al_dia(emp, '2026-11-01', 'prueba ESP7', 60);
  if jsonb_array_length(v->'fallos') <> 0 or (v->>'sigue')::boolean then raise exception 'PRUEBA ESP7 · 2: %', v; end if;
  perform pg_temp.es('2', 'cobro:' || m || 'd1', 'suelto validado sale');
  perform pg_temp.es('2', 'antes:' || m || 'd2', 'suelto validado sale');
  perform pg_temp.es('2', 'antes:' || m || 'd8', 'suelto validado sale');
  perform pg_temp.es('2', 'simpl:' || m || 'd6', 'suelto validado sale');
  perform pg_temp.es('2', 'cobro:tpv:2026-11-19T12:41:55Z|98.40', 'suelto validado sale');
  perform pg_temp.es('2', 'sin_cliente:tpv:2026-11-19T15:00:00Z|20.00', 'quieto sin asiento · %');
  perform pg_temp.es('2', 'sin_factura:' || m || 'd5', 'quieto sin asiento · %');
  perform pg_temp.es('2', 'cobro:' || m || 'd9', 'quieto sin asiento · Entraron 12,10 € y se sabe de quién son 24,20%');
  perform pg_temp.es('2', 'cobro:' || m || 'da', 'quieto sin asiento · Entraron 40,00 € y se sabe de quién son 30,00%');
  perform pg_temp.es('2', 'abono:c0f36000-0000-4000-8000-0000000000d4', 'quieto sin asiento · Falta saber qué pagos con tarjeta%');
  if (v->>'n')::int <> 5 or (v->>'importe')::numeric <> 60.50 + 30.25 + 50 + 25 + 98.40 then raise exception 'PRUEBA ESP7 · 2: lo soltado no suma lo que ha salido: %', v; end if;
  if not public._conta_erp10_factura_frenada(emp, 'c0f36000-0000-4000-8000-0000000000e5') then raise exception 'PRUEBA ESP7 · 2: el suplido recibido sigue esperando al mes.'; end if;
  if exists (select 1 from public.customer_invoice_payment where invoice_id = 'c0f36000-0000-4000-8000-0000000000c8') then raise exception 'PRUEBA ESP7 · 2: lo que espera no se apunta en su factura.'; end if;
  raise notice 'PRUEBA ESP7 · 2: %', v;
end $$;

-- 3 · Se resuelve lo que faltaba ------------------------------------------------------------------------------------------
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb; m constant text := 'mov:c0f36000-0000-4000-8000-0000000000';
begin
  delete from public.conta_erp10_cobro_asiento where company_id = emp and clave = 'antes:' || m || 'd9';
  update public.bank_movement set amount = 30 where id = 'c0f36000-0000-4000-8000-0000000000da';
  update public.conta_banco_cobro set importe = 30, cobro = 30 where movement_id = 'c0f36000-0000-4000-8000-0000000000da';
  -- El otro pago con tarjeta no era de este abono.
  delete from public.conta_banco_cobro_tarjeta where company_id = emp and pagado_en = timestamptz '2026-11-19 15:00:00+00';
  update public.conta_banco_cobro set importe = 98.40 where movement_id = 'c0f36000-0000-4000-8000-0000000000d4';
  v := public._conta_x36_cobros_al_dia(emp, '2026-11-01', 'prueba ESP7', 60);
  perform pg_temp.es('3', 'cobro:' || m || 'd9', 'suelto validado sale');
  perform pg_temp.es('3', 'cobro:' || m || 'da', 'suelto validado sale');
  perform pg_temp.es('3', 'abono:c0f36000-0000-4000-8000-0000000000d4', 'suelto validado sale');
  if (v->>'n')::int <> 3 then raise exception 'PRUEBA ESP7 · 3: tenían que ser tres: %', v; end if;
  if (select string_agg(ca.code, ' ' order by l.position) from public.conta_erp10_cobro_asiento x join public.journal_line l on l.entry_id = x.entry_id join public.company_account ca on ca.id = l.company_account_id
       where x.company_id = emp and x.clave = 'cobro:' || m || 'da') <> '57200000 43000364' then raise exception 'PRUEBA ESP7 · 3: el cliente sin código cobra en la 430 de su factura.'; end if;
  v := public._conta_x36_cobros_al_dia(emp, '2026-11-01', 'prueba ESP7', 60);
  if (v->>'n')::int <> 0 or jsonb_array_length(v->'fallos') <> 0 then raise exception 'PRUEBA ESP7 · 3: otra pasada, nada: %', v; end if;
  v := public._conta_x36_cobros_al_dia(emp, '2026-11-01', 'prueba ESP7', -1);
  if not (v->>'sigue')::boolean then raise exception 'PRUEBA ESP7 · 3: sin tiempo, lo dice.'; end if;
  if exists (select 1 from public.journal_entry where company_id = emp and source_type = 'customer_payment' and status in ('propuesto', 'borrador', 'validado') group by source_id having count(*) > 1) then
    raise exception 'PRUEBA ESP7 · 3: un cobro con dos asientos.'; end if;
  raise notice 'PRUEBA ESP7 · 3: lo resuelto sale, y nada dos veces. OK';
end $$;

-- 4 · GoCardless ----------------------------------------------------------------------------------------------------------
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb;
begin
  update public.conta_cobro_cliente set codigo_cliente = 9961 where company_id = emp and party_id = 'c0f36000-0000-4000-8000-0000000000b1';
  v := public._conta_gc_cobros_al_dia(emp, '2026-11-01', 'prueba ESP7', 60);
  if jsonb_array_length(v->'fallos') <> 0 then raise exception 'PRUEBA ESP7 · 4: %', v; end if;
  perform pg_temp.es('4', 'cobro:PM0X36A', 'quieto sin asiento · La 430 del cliente no es la de su factura');
  perform pg_temp.es('4', 'cobro:PM0ESP7DEV', 'suelto validado sale');
  perform pg_temp.es('4', 'devolucion:PM0ESP7DEV', 'suelto validado sale');
  perform pg_temp.es('4', 'cobro:PM0ESP7NOF', 'no está');
  perform pg_temp.es('4', 'devolucion:PM0ESP7NOF', 'no está');
  perform pg_temp.es('4', 'cobro:PM0ESP7NAD', 'quieto sin asiento · El cobro no está atado a ningún cliente%');
  perform pg_temp.es('4', 'devolucion:PM0ESP7OCT', 'quieto sin asiento · Su cobro es de antes de noviembre%');
  perform pg_temp.es('4', 'ingreso:PO0ESP7', 'no está');
  if (v->>'n')::int <> 2 or (v->>'importe')::numeric <> 0 then raise exception 'PRUEBA ESP7 · 4: el cobro y su devolución, en total cero: %', v; end if;
  if (select sum(amount) from public.customer_invoice_payment where invoice_id = 'c0f36000-0000-4000-8000-0000000000c9') <> 0 then raise exception 'PRUEBA ESP7 · 4: la factura devuelta vuelve a «Por cobrar».'; end if;
  update public.conta_cobro_cliente set codigo_cliente = 361 where company_id = emp and party_id = 'c0f36000-0000-4000-8000-0000000000b1';
  v := public._conta_gc_cobros_al_dia(emp, '2026-11-01', 'prueba ESP7', 60);
  perform pg_temp.es('4', 'cobro:PM0X36A', 'suelto validado sale');
  if (v->>'n')::int <> 1 or (v->>'importe')::numeric <> 60.50 then raise exception 'PRUEBA ESP7 · 4: solo el que faltaba: %', v; end if;
  raise notice 'PRUEBA ESP7 · 4: GoCardless. OK';
end $$;

-- 4b · Lo que ya salió y se toca después -----------------------------------------------------------------------------------
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb; m constant text := 'mov:c0f36000-0000-4000-8000-0000000000'; v_e uuid; n int;
begin
  -- a · Anulado en Sumied: no se rehace, y se dice.
  begin
    perform public.journal_entry_anular((select entry_id from public.conta_erp10_cobro_asiento where company_id = emp and clave = 'cobro:' || m || 'd1'), 'prueba', null, 'prueba');
    perform public.journal_entry_anular((select entry_id from public.conta_gc_asiento where company_id = emp and clase = 'cobro' and gc_id = 'PM0X36A'), 'prueba', null, 'prueba');
    for n in 1..2 loop
      v := public._conta_x36_cobros_al_dia(emp, '2026-11-01', 'prueba ESP7', 60); perform pg_temp.fallo('4b', v, 'Alguien anuló%');
      if (v->>'n')::int <> 0 then raise exception 'PRUEBA ESP7 · 4b: nada se rehace: %', v; end if;
      v := public._conta_gc_cobros_al_dia(emp, '2026-11-01', 'prueba ESP7', 60); perform pg_temp.fallo('4b', v, 'Alguien anuló%');
      if (v->>'n')::int <> 0 then raise exception 'PRUEBA ESP7 · 4b: nada se rehace: %', v; end if;
    end loop;
    perform pg_temp.es('4b', 'cobro:' || m || 'd1', '% anulado %');
    perform pg_temp.es('4b', 'cobro:PM0X36A', '% anulado %');
    if (select count(*) from public._conta_cobros_que_esperan(emp, '2026-11-01') w where w.clave in ('cobro:' || m || 'd1', 'cobro:PM0X36A')) <> 2 then raise exception 'PRUEBA ESP7 · 4b: lo anulado espera a que alguien diga.'; end if;
    raise exception 'deshacer' using errcode = 'ESP7T';
  exception when sqlstate 'ESP7T' then null; end;
  -- b · GoCardless lo vuelve a cobrar después de devolverlo.
  begin
    update public.conta_gc_cobro set estado = 'paid_out', devuelto_el = null where company_id = emp and gc_id = 'PM0ESP7DEV';
    v := public.conta_erp10_cobros_al_dia(emp, 60);
    perform pg_temp.fallo('4b', v, 'GoCardless lo devolvió y lo ha vuelto a cobrar%');
    v := public.conta_erp10_cobros_al_dia(emp, -1);
    if not (v->>'sigue')::boolean then raise exception 'PRUEBA ESP7 · 4b: sin tiempo, lo dice: %', v; end if;
    raise exception 'deshacer' using errcode = 'ESP7T';
  exception when sqlstate 'ESP7T' then null; end;
  raise notice 'PRUEBA ESP7 · 4b: lo anulado no se rehace, y el segundo cobro se dice. OK';
end $$;

-- 4c · Lo de la segunda revisión ---------------------------------------------------------------------------------------------
-- Como si el asiento de un cobro ya hubiera ido a ERP10.
create function pg_temp.fue(p_entry uuid) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  insert into public.conta_erp10_salida_partida (company_id, account_id, entry_id, estado, lote_id, clase, huella)
  select e.company_id, e.account_id, e.id, 'salida', gen_random_uuid(), 'asiento', 'prueba ESP7' from public.journal_entry e where e.id = p_entry;
  set local session_replication_role = origin;
end $$;
create function pg_temp.limpio(p_caso text, v jsonb) returns void language plpgsql as $$
begin if jsonb_array_length(v->'fallos') <> 0 then raise exception 'PRUEBA ESP7 · %: no tenía que avisar: %', p_caso, v; end if; end $$;
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb; v_e uuid; v_p uuid; n int;
  m constant text := 'mov:c0f36000-0000-4000-8000-0000000000'; nov constant date := '2026-11-01'; v_l jsonb;
begin
  -- a · Ya fue a ERP10 y se anuló: ni la pasada ni «Preparar» hacen otro, y el cobro no vuelve a su factura. A los tres días deja de mandar correo, pero espera.
  begin
    for v_e in select entry_id from public.conta_erp10_cobro_asiento where company_id = emp and clave = 'cobro:' || m || 'd1'
               union all select entry_id from public.conta_gc_asiento where company_id = emp and clase = 'cobro' and gc_id = 'PM0X36A' loop
      perform pg_temp.fue(v_e); perform public.journal_entry_anular(v_e, 'prueba', null, 'prueba');
    end loop;
    perform public.conta_x36_cobros_preparar(emp, nov, 'A mano'); perform public.conta_gc_asientos_preparar(emp, nov, 'A mano');
    v := public._conta_x36_cobros_al_dia(emp, nov, 'prueba ESP7', 60); perform pg_temp.fallo('4c', v, 'Este cobro ya fue a ERP10%');
    v := public._conta_gc_cobros_al_dia(emp, nov, 'prueba ESP7', 60); perform pg_temp.fallo('4c', v, 'Este cobro ya fue a ERP10%');
    perform pg_temp.es('4c', 'cobro:' || m || 'd1', '% anulado % · Este cobro ya fue%'); perform pg_temp.es('4c', 'cobro:PM0X36A', '% anulado % · Este cobro ya fue%');
    if exists (select 1 from public.customer_invoice_payment where note in ('GoCardless PM0X36A', 'X36 cobro:' || m || 'd1')) then raise exception 'PRUEBA ESP7 · 4c: no se vuelve a cobrar.'; end if;
    set local session_replication_role = replica;
    update public.journal_entry set voided_at = now() - interval '4 days' where company_id = emp and status = 'anulado';
    set local session_replication_role = origin;
    perform pg_temp.limpio('4c', public._conta_x36_cobros_al_dia(emp, nov, 'prueba ESP7', 60)); perform pg_temp.limpio('4c', public._conta_gc_cobros_al_dia(emp, nov, 'prueba ESP7', 60));
    if (select count(*) from public._conta_cobros_que_esperan(emp, nov) w where w.clave in ('cobro:' || m || 'd1', 'cobro:PM0X36A')) <> 2 then raise exception 'PRUEBA ESP7 · 4c: sin correo, pero espera.'; end if;
    raise exception 'deshacer' using errcode = 'ESP7T';
  exception when sqlstate 'ESP7T' then null; end;
  -- b · Anulado sin haber salido: con «Preparar» vuelve, sin la marca del anterior, y sale en la pasada.
  begin
    perform public.journal_entry_anular((select entry_id from public.conta_gc_asiento where company_id = emp and clase = 'cobro' and gc_id = 'PM0X36A'), 'prueba', null, 'prueba');
    perform public.conta_gc_asientos_preparar(emp, nov, 'A mano');
    perform pg_temp.es('4c', 'cobro:PM0X36A', 'quieto propuesto frenado');
    perform pg_temp.limpio('4c', public._conta_gc_cobros_al_dia(emp, nov, 'prueba ESP7', 60));
    perform pg_temp.es('4c', 'cobro:PM0X36A', 'suelto validado sale');
    raise exception 'deshacer' using errcode = 'ESP7T';
  exception when sqlstate 'ESP7T' then null; end;
  -- c · Corregido de quién es después de salir: se dice.
  begin
    update public.conta_banco_cobro set party_id = 'c0f36000-0000-4000-8000-0000000000b2' where movement_id = 'c0f36000-0000-4000-8000-0000000000d2';
    update public.conta_banco_decision set cliente = 362 where company_id = emp and clave = m || 'd2';
    v := public._conta_x36_cobros_al_dia(emp, nov, 'prueba ESP7', 60); perform pg_temp.fallo('4c', v, 'Ya tiene un asiento con otra cuenta%');
    perform pg_temp.fue((select entry_id from public.conta_erp10_cobro_asiento where company_id = emp and clave = 'antes:' || m || 'd2'));
    v := public._conta_x36_cobros_al_dia(emp, nov, 'prueba ESP7', 60); perform pg_temp.fallo('4c', v, 'Ya está en ERP10 con otra cuenta%');
    raise exception 'deshacer' using errcode = 'ESP7T';
  exception when sqlstate 'ESP7T' then null; end;
  -- d · El segundo cobro de GoCardless: apuntado a mano, deja de avisar.
  begin
    update public.conta_gc_cobro set estado = 'paid_out', devuelto_el = null where company_id = emp and gc_id = 'PM0ESP7DEV';
    perform pg_temp.fallo('4c', public.conta_erp10_cobros_al_dia(emp, 60), 'GoCardless lo devolvió%');
    perform public.conta_venta_cobrar('c0f36000-0000-4000-8000-0000000000c9', '2026-11-20', 22, 'GoCardless', 'Segundo cobro, a mano', 'prueba');
    perform pg_temp.limpio('4c', public.conta_erp10_cobros_al_dia(emp, 60));
    raise exception 'deshacer' using errcode = 'ESP7T';
  exception when sqlstate 'ESP7T' then null; end;

  -- Desde aquí, con el mes por hacer.
  begin
    set local session_replication_role = replica;
    delete from public.customer_invoice_payment p where p.company_id = emp and p.entry_id in (select entry_id from public.conta_erp10_cobro_asiento where company_id = emp union select entry_id from public.conta_gc_asiento where company_id = emp);
    delete from public.journal_line l where l.entry_id in (select entry_id from public.conta_erp10_cobro_asiento where company_id = emp union select entry_id from public.conta_gc_asiento where company_id = emp);
    delete from public.journal_entry e where e.id in (select entry_id from public.conta_erp10_cobro_asiento where company_id = emp union select entry_id from public.conta_gc_asiento where company_id = emp);
    delete from public.conta_erp10_cobro_asiento where company_id = emp; delete from public.conta_gc_asiento where company_id = emp;
    set local session_replication_role = origin;
    -- e · Preparado y descartado: ni otro asiento ni otro cobro en su factura, y cuenta entre los que esperan.
    begin
      perform public.conta_x36_cobros_preparar(emp, nov, 'A mano'); perform public.conta_gc_asientos_preparar(emp, nov, 'A mano');
      perform public.journal_entry_descartar((select entry_id from public.conta_erp10_cobro_asiento where company_id = emp and clave = 'cobro:' || m || 'd1'), 'prueba', 'prueba');
      perform public.journal_entry_descartar((select entry_id from public.conta_gc_asiento where company_id = emp and clase = 'cobro' and gc_id = 'PM0X36A'), 'prueba', 'prueba');
      perform public._conta_x36_cobros_al_dia(emp, nov, 'prueba ESP7', 60); perform public._conta_gc_cobros_al_dia(emp, nov, 'prueba ESP7', 60);
      perform public.conta_x36_cobros_preparar(emp, nov, 'A mano'); perform public.conta_gc_asientos_preparar(emp, nov, 'A mano');
      perform pg_temp.es('4c', 'cobro:' || m || 'd1', '% sin asiento · Alguien descartó%'); perform pg_temp.es('4c', 'cobro:PM0X36A', '% sin asiento · Alguien descartó%');
      if (select count(*) from public.customer_invoice_payment where note in ('GoCardless PM0X36A', 'X36 cobro:' || m || 'd1')) > 2 then raise exception 'PRUEBA ESP7 · 4c: descartado, y otro cobro en la factura.'; end if;
      if (select count(*) from public._conta_cobros_que_esperan(emp, nov) w where w.clave in ('cobro:' || m || 'd1', 'cobro:PM0X36A')) <> 2 then raise exception 'PRUEBA ESP7 · 4c: lo descartado espera.'; end if;
      raise exception 'deshacer' using errcode = 'ESP7T';
    exception when sqlstate 'ESP7T' then null; end;
    -- f · Facturado al cobrarse (C5): el cobro ya lleva su asiento; no se escribe otro, y su devolución sale. Con la nota de la C5 y con la del G05.
    for n in 1..2 loop
      begin
        perform public._conta_cobro_cuenta(emp, '57200002', 'Plataforma GoCardless', 'prueba');
        insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note)
        values (a, emp, 'c0f36000-0000-4000-8000-0000000000c9', '2026-11-05', 22, 'GoCardless', 'Domiciliación SEPA PM0ESP7DEV' || case n when 1 then ' · NC-1' else '' end) returning id into v_p;
        v_e := public._conta_cobro_asiento(emp, '2026-11-05', 'X36/9-Tres', 'X36/9', 'c0f36000-0000-4000-8000-0000000000b3', v_p,
          '[{"cuenta":"57200002","debe":22,"haber":0,"concepto":"x"},{"cuenta":"43000363","tercero_id":"c0f36000-0000-4000-8000-0000000000b3","debe":0,"haber":22,"concepto":"x"}]'::jsonb, 'prueba', 'c0e20000-0000-4000-8000-0000000000e1');
        update public.customer_invoice_payment set entry_id = v_e where id = v_p;
        perform pg_temp.limpio('4c', public._conta_gc_cobros_al_dia(emp, nov, 'prueba ESP7', 60));
        if (select entry_id from public.conta_gc_asiento where company_id = emp and clase = 'cobro' and gc_id = 'PM0ESP7DEV') is distinct from v_e then raise exception 'PRUEBA ESP7 · 4c: el cobro de la C5 ya tiene su asiento.'; end if;
        perform pg_temp.es('4c', 'cobro:PM0ESP7DEV', 'suelto validado sale'); perform pg_temp.es('4c', 'devolucion:PM0ESP7DEV', 'suelto validado sale');
        if (select sum(amount) from public.customer_invoice_payment where invoice_id = 'c0f36000-0000-4000-8000-0000000000c9') <> 0 then raise exception 'PRUEBA ESP7 · 4c: devuelto, la factura vuelve a deberse.'; end if;
        raise exception 'deshacer' using errcode = 'ESP7T';
      exception when sqlstate 'ESP7T' then null; end;
    end loop;
    -- g · El banco paga un recibo devuelto (la factura lleva la clave del recibo): sale lo del banco; del recibo, nada que apuntar.
    begin
      insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint) values
        ('c0f36000-0000-4000-8000-0000000000db', a, emp, 'c0f36000-0000-4000-8000-0000000000a0', 'c0f36000-0000-4000-8000-0000000000a1', '2026-11-27', '2026-11-27', 22, 'esp7-11', 'esp7-11');
      insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, party_id, porque, cobro, mes, motor) values
        ('c0f36000-0000-4000-8000-0000000000db', a, emp, '2026-11-27', 22, 'transferencia', 'casado', 'c0f36000-0000-4000-8000-0000000000b3', 'prueba ESP7', 22, nov, 'prueba');
      insert into public.conta_banco_cobro_recibo (company_id, account_id, movement_id, gc_id, importe) values (emp, a, 'c0f36000-0000-4000-8000-0000000000db', 'PM0ESP7DEV', 22);
      update public.conta_cegid_incidencia set origen_clave = m || 'db' where company_id = emp and gc_cobro_id = 'PM0ESP7DEV';
      perform pg_temp.limpio('4c', public._conta_x36_cobros_al_dia(emp, nov, 'prueba ESP7', 60)); perform pg_temp.limpio('4c', public._conta_gc_cobros_al_dia(emp, nov, 'prueba ESP7', 60));
      if (select count(*) from public.conta_gc_asiento where company_id = emp and gc_id = 'PM0ESP7DEV') <> 0 then raise exception 'PRUEBA ESP7 · 4c: del recibo devuelto no queda nada esperando.'; end if;
      perform pg_temp.es('4c', 'cobro:PM0ESP7DEV', 'suelto validado sale');   -- el del banco, con la clave del recibo
      raise exception 'deshacer' using errcode = 'ESP7T';
    exception when sqlstate 'ESP7T' then null; end;
    -- h · Un movimiento con una parte que es un suplido: sale la de la factura.
    begin
      update public.bank_movement set amount = 40 where id = 'c0f36000-0000-4000-8000-0000000000da';
      update public.conta_banco_cobro set importe = 40, cobro = 40 where movement_id = 'c0f36000-0000-4000-8000-0000000000da';
      insert into public.conta_banco_decision (company_id, account_id, clave, decision, cuenta_id, titular, quien)
      select emp, a, m || 'da', 'suplido_recibido', cuenta_id, titular, 'prueba' from public.conta_banco_decision where company_id = emp and decision = 'suplido_recibido' limit 1;
      perform pg_temp.limpio('4c', public._conta_x36_cobros_al_dia(emp, nov, 'prueba ESP7', 60));
      perform pg_temp.es('4c', 'cobro:' || m || 'da', 'suelto validado sale');
      raise exception 'deshacer' using errcode = 'ESP7T';
    exception when sqlstate 'ESP7T' then null; end;
    -- i · Un movimiento facturado entre dos meses: salen los dos trozos, una vez.
    begin
      update public.bank_movement set amount = 40 where id = 'c0f36000-0000-4000-8000-0000000000da';
      update public.conta_banco_cobro set importe = 40, cobro = 40 where movement_id = 'c0f36000-0000-4000-8000-0000000000da';
      insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason)
      select 'c0f36000-0000-4000-8000-0000000000ea', a, emp, fiscal_year_id, 1, '2026-12-10', 'X36/10', 'customer_invoice', 'propuesto', 'seguro', 'Prueba ESP7' from public.journal_entry where id = 'c0f36000-0000-4000-8000-0000000000e8';
      insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept)
      select a, emp, 'c0f36000-0000-4000-8000-0000000000ea', position, company_account_id, debit / 3, credit / 3, concept from public.journal_line where entry_id = 'c0f36000-0000-4000-8000-0000000000e8';
      insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, base, tax, total, entry_id, pdf_path) values
        ('c0f36000-0000-4000-8000-0000000000ca', a, emp, 'emitida', 'factura', 'automatica', 'X36', 2026, 10, 'X36/10', '2026-12-10', 'c0f36000-0000-4000-8000-0000000000b5', 10, 0, 10, 'c0f36000-0000-4000-8000-0000000000ea', 'prueba/10.pdf');
      insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, origen_clave, parte, retirada_at) values
        (emp, a, m || 'da:l2', '2026-12', 364, '0001', 'X36', 'prueba ESP7', 10, 10, 'mandada', m || 'da', 'decision', now());
      insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (emp, a, m || 'da:l2', 'c0f36000-0000-4000-8000-0000000000ca');
      insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, emitida_por, prueba) values (emp, a, '2026-12', 'X36', 364, 'c0f36000-0000-4000-8000-0000000000ca', 'prueba ESP7', false);
      for n in 1..2 loop
        perform pg_temp.limpio('4c', public._conta_x36_cobros_al_dia(emp, nov, 'prueba ESP7', 60));
        v := public._conta_x36_cobros_al_dia(emp, '2026-12-01', 'prueba ESP7', 60); perform pg_temp.limpio('4c', v);
        if (v->>'n')::int <> 2 - n then raise exception 'PRUEBA ESP7 · 4c: el trozo de diciembre sale una vez: %', v; end if;
      end loop;
      perform pg_temp.es('4c', 'cobro:' || m || 'da', 'suelto validado sale'); perform pg_temp.es('4c', 'cobro:' || m || 'da:l2', 'suelto validado sale');
      raise exception 'deshacer' using errcode = 'ESP7T';
    exception when sqlstate 'ESP7T' then null; end;
    -- j · El abono del TPV preparado a mano y casado en Bancos con ese asiento: sale con sus pagos.
    begin
      delete from public.conta_banco_cobro_tarjeta where company_id = emp and pagado_en = timestamptz '2026-11-19 15:00:00+00';
      update public.bank_movement set amount = 98.40 where id = 'c0f36000-0000-4000-8000-0000000000d4';
      update public.conta_banco_cobro set importe = 98.40 where movement_id = 'c0f36000-0000-4000-8000-0000000000d4';
      perform public.conta_x36_cobros_preparar(emp, nov, 'A mano');
      insert into public.bank_match (account_id, company_id, movement_id, kind, journal_entry_id, entry_created, amount, confidence, reason, by_who, status)
      select a, emp, 'c0f36000-0000-4000-8000-0000000000d4', 'asiento', entry_id, false, 98.40, 'seguro', 'prueba', 'persona', 'vivo' from public.conta_erp10_cobro_asiento where company_id = emp and clave = 'abono:' || substring(m from 5) || 'd4';
      perform pg_temp.limpio('4c', public._conta_x36_cobros_al_dia(emp, nov, 'prueba ESP7', 60));
      perform pg_temp.es('4c', 'abono:' || substring(m from 5) || 'd4', 'suelto validado sale');
      raise exception 'deshacer' using errcode = 'ESP7T';
    exception when sqlstate 'ESP7T' then null; end;
    -- k · Una devolución sin su día que GoCardless vuelve a cobrar: no se queda esperando.
    begin
      delete from public.conta_gc_devolucion where company_id = emp and gc_id = 'PM0ESP7DEV';
      perform public._conta_gc_cobros_al_dia(emp, nov, 'prueba ESP7', 60);
      perform pg_temp.es('4c', 'devolucion:PM0ESP7DEV', 'quieto sin asiento · Falta el día%');
      update public.conta_gc_cobro set estado = 'paid_out' where company_id = emp and gc_id = 'PM0ESP7DEV';
      perform public._conta_gc_cobros_al_dia(emp, nov, 'prueba ESP7', 60);
      perform pg_temp.es('4c', 'devolucion:PM0ESP7DEV', 'no está');
      raise exception 'deshacer' using errcode = 'ESP7T';
    exception when sqlstate 'ESP7T' then null; end;
    raise exception 'deshacer' using errcode = 'ESP7T';
  exception when sqlstate 'ESP7T' then null; end;
  raise notice 'PRUEBA ESP7 · 4c: lo de la segunda revisión. OK';
end $$;

-- 5 · A mano, y al apagar ----------------------------------------------------------------------------------------------------
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb; m constant text := 'mov:c0f36000-0000-4000-8000-0000000000';
begin
  v := public.conta_x36_cobros_preparar(emp, '2026-11-01', 'Persona de Prueba ESP7');
  if (v->>'preparados')::int <> 0 or (v->>'ya_estaban')::int <> 8 or (v->>'pendientes')::int <> 2 then raise exception 'PRUEBA ESP7 · 5: «Preparar» no repite lo que ya salió: %', v; end if;
  v := public.conta_gc_asientos_preparar(emp, '2026-11-01', 'Persona de Prueba ESP7');
  perform pg_temp.es('5', 'cobro:PM0ESP7NOF', 'quieto propuesto frenado');
  perform pg_temp.es('5', 'ingreso:PO0ESP7', 'quieto propuesto frenado');
  perform public.conta_x36_cobros_validar(emp, '2026-11-01', 'gocardless', 'Persona de Prueba ESP7');
  perform pg_temp.es('5', 'ingreso:PO0ESP7', 'quieto validado frenado');
  perform pg_temp.es('5', 'cobro:' || m || 'd1', 'suelto validado sale');
  update public.conta_erp10_salida_empresa set cobros_al_dia = false where company_id = emp;
  perform pg_temp.es('5', 'cobro:' || m || 'd1', 'suelto validado frenado');
  raise notice 'PRUEBA ESP7 · 5: a mano, como siempre; apagado, vuelve el freno. OK';
end $$;

-- 6 · El interruptor y la pasada de todas ------------------------------------------------------------------------------------
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb; v_z public.conta_erp10_salida_empresa; v_claims text; v_n int;
begin
  update public.conta_erp10_salida_empresa set cobros_al_dia_desde = null, cobros_al_dia_por = null, encendida = false where company_id = emp;
  begin
    perform public.conta_erp10_cobros_al_dia_poner(emp, true, 'Persona de Prueba ESP7'); raise exception 'PRUEBA ESP7 · 6: con la salida apagada no se enciende.';
  exception when sqlstate '23514' then null; end;
  update public.conta_erp10_salida_empresa set encendida = true where company_id = emp;
  if public.conta_erp10_facturas_al_emitir_poner(emp, true, 'x')->>'texto' not like '%Los cobros siguen esperando%' then raise exception 'PRUEBA ESP7 · 6: apagado, los cobros esperan al mes.'; end if;
  v := public.conta_erp10_cobros_al_dia_poner(emp, true, 'Persona de Prueba ESP7');
  if public.conta_erp10_facturas_al_emitir_poner(emp, true, 'x')->>'texto' like '%siguen esperando%' then raise exception 'PRUEBA ESP7 · 6: encendido, ya no lo dice.'; end if;
  select * into v_z from public.conta_erp10_salida_empresa where company_id = emp;
  if not v_z.cobros_al_dia or v_z.cobros_al_dia_por <> 'c0e20000-0000-4000-8000-0000000000e1' or v_z.cobros_al_dia_desde <> date_trunc('month', now() at time zone 'Europe/Madrid')::date then
    raise exception 'PRUEBA ESP7 · 6: encendido desde el día 1 de este mes, a nombre de quien lo enciende: %', to_jsonb(v_z); end if;
  -- Otra persona, sin permiso.
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000fffff","role":"authenticated"}', true);
  begin
    perform public.conta_erp10_cobros_al_dia_poner(emp, false, 'x'); raise exception 'PRUEBA ESP7 · 6: sin permiso no se toca.';
  exception when sqlstate 'P0002' or sqlstate '42501' then null; end;
  -- La pasada sin nadie en la sesión, como el cron: se pone en nombre de quien lo encendió, y al acabar lo quita.
  perform set_config('request.jwt.claims', '', true);
  v := public.conta_erp10_cobros_al_dia_siguiente();
  if not (v->>'hecho')::boolean or (select cobros_al_dia_visto_en from public.conta_erp10_salida_empresa where company_id = emp) is null then raise exception 'PRUEBA ESP7 · 6: la pasada: %', v; end if;
  -- Lo que espera, cada euro una vez: 15,00 sin factura y 44,00 de GoCardless sin cliente (está en las dos listas).
  update public.conta_erp10_salida_empresa set cobros_al_dia_desde = '2026-11-01' where company_id = emp;
  v := public.conta_erp10_cobros_al_dia(emp);
  if (v->>'esperan')::int <> 2 or (v->>'importe_esperan')::numeric <> 59 or (v->>'soltados')::int <> 0 then raise exception 'PRUEBA ESP7 · 6: lo que espera no suma: %', v; end if;
  if coalesce(current_setting('request.jwt.claims', true), '') <> '' then raise exception 'PRUEBA ESP7 · 6: la pasada deja la sesión como estaba.'; end if;
  -- Quien lo encendió ya no está: se para y se avisa, sin romper la pasada de las demás.
  update public.conta_erp10_salida_empresa set cobros_al_dia_por = 'c0e20000-0000-4000-8000-0000000fffff', cobros_al_dia_visto_en = null where company_id = emp;
  v := public.conta_erp10_cobros_al_dia_siguiente();
  if (v->>'hecho')::boolean then raise exception 'PRUEBA ESP7 · 6: sin administrador no se hace: %', v; end if;
  select count(*) into v_n from public.system_alert_queue where kind = 'cobros_sin_salir_erp10';
  if v_n <> 1 then raise exception 'PRUEBA ESP7 · 6: un aviso, y hay %.', v_n; end if;
  -- Recién mirada, no vuelve a tocarle; y si lleva tres horas parada, lo dice la que vigila.
  if (public.conta_erp10_cobros_al_dia_siguiente()->>'motivo') <> 'no toca ninguna' then raise exception 'PRUEBA ESP7 · 6: una vez por hora.'; end if;
  if public.conta_erp10_cobros_al_dia_vigilar() <> 0 then raise exception 'PRUEBA ESP7 · 6: no está parada.'; end if;
  update public.conta_erp10_salida_empresa set cobros_al_dia_visto_en = now() - interval '4 hours', cambiado_en = now() - interval '1 day' where company_id = emp;
  if public.conta_erp10_cobros_al_dia_vigilar() <> 1 then raise exception 'PRUEBA ESP7 · 6: parada, y no avisa.'; end if;
  raise notice 'PRUEBA ESP7 · 6: el interruptor y la pasada. OK';
end $$;

-- 7 · La vuelta atrás ----------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261222T2350_oh4kyy_cobros_a_erp10_al_dia.down.sql
do $$ begin
  if exists (select 1 from _esp7_antes a where md5((select prosrc from pg_proc where oid = a.f::regprocedure)) <> a.m) or (select count(*) from _esp7_antes) <> 5 then
    raise exception 'PRUEBA ESP7 · 7: las cinco funciones no han vuelto a como estaban.'; end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and column_name in ('cobros_al_dia', 'al_dia') and table_name in ('conta_erp10_salida_empresa', 'conta_gc_asiento', 'conta_erp10_cobro_asiento'))
     or to_regprocedure('public.conta_erp10_cobros_al_dia(uuid,numeric)') is not null then raise exception 'PRUEBA ESP7 · 7: queda algo de lo nuevo.'; end if;
  raise notice 'PRUEBA ESP7 · 7: la vuelta atrás. OK';
end $$;
rollback;

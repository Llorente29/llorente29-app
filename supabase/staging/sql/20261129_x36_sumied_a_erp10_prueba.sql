-- supabase/staging/sql/20261129_x36_sumied_a_erp10_prueba.sql
--
-- SOLO STAGING. Prueba del X36 (20261129T1955): la contabilidad de noviembre de QBO, de Sumied a ERP10. Todo en una
-- transacción con ROLLBACK. Nombra los objetos que cambian: public._conta_erp10_factura_frenada y
-- public.conta_erp10_facturas_fuera_del_mes.
--
-- En la gestoría del núcleo (semilla K02), con su usuario, todo inventado (T11), noviembre de 2026, con «Las facturas
-- las emite Cegid» encendido (como en QBO):
--   0. Dos facturas de Sumied de «Facturar el mes» (con su asiento de emisión): la Uno, 121,00 (100 + 21 % de IVA),
--      cobrada por GoCardless (60,50) y por transferencia (60,50); y la Dos, 98,40 con un suplido de 50,00 a su 521,
--      cobrada con tarjeta. Una factura de Cegid traída (sin Sumied) y un mes de octubre.
--   1. Preparar: el cobro por banco (57200000 / 43000361), el de tarjeta (57200003 / 43000362), el pago de una factura
--      de antes (57200000 / 43000363, «1/2745-…»), el abono del TPV (57200000 / 57200003); SIN ASIENTO y en «Pendiente de
--      revisar» (no hay «pendientes de aplicar», Julio 29/11): el cobro sin cliente, el pago con tarjeta sin decidir y el
--      cobro casado que no está en ninguna factura. Los cobros, apuntados en sus facturas. Octubre: no se prepara nada.
--   2. Otra vez: nada dos veces, y ningún asiento contra una cuenta temporal (ni la 438 ni la 555).
--   3. El freno: sin relación de cobros y facturas no sale nada de noviembre de Sumied (factura, cobros ni GoCardless);
--      con cobros sin resolver o una relación que no cuadra (1 céntimo), tampoco; resueltos y con la que cuadra
--      (cobrado = facturado: las nuevas y la de antes), sale, y la factura con suplido sale con
--      su asiento tal cual (sus 4 líneas, la 521 incluida). La factura de Cegid sigue frenada por el ajuste, y un
--      cobro de GoCardless de un mes sin facturas de Sumied (Cegid factura) sale como en el X33.
--   4. La vuelta atrás: el freno de antes, sin lo nuevo.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA X36: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_x36_cobros_preparar(uuid,date,text)') is null then
    raise exception 'PRUEBA X36 · 0: falta la 20261129T1955.';
  end if;
end $$;
-- La persona de la gestoría desde el principio: al apuntar decisiones, la relación de verdad (R23f) se mira con su cuenta.
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local statement_timeout = '120s';

-- La relación de cobros y facturas de prueba (la de verdad la hace otra sesión): lo que diga _x36_relacion_prueba.
create temp table _x36_relacion_prueba (facturas int, total_facturas numeric, total_cobros numeric) on commit drop;
grant all on _x36_relacion_prueba to authenticated;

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

-- Desde el R23f (#886) la relación de cobros y facturas está en main: esta prueba (la de la 1955) pone la suya, con la forma
-- que leía la 1955, y aparta la de verdad mientras tanto (la 2005 lee la de verdad: su prueba es la de la 2005).
do $$ begin
  if to_regprocedure('public.conta_qbo_relacion_del_mes(uuid,date)') is not null then
    alter function public.conta_qbo_relacion_del_mes(uuid, date) rename to conta_qbo_relacion_del_mes_r23;
  end if;
end $$;
-- La relación de prueba: la función que leerá el X36 cuando la haga la otra sesión, con lo de la tabla temporal.
create function public.conta_qbo_relacion_del_mes(p_company uuid, p_mes date) returns jsonb language sql stable as $$
  select jsonb_build_object('facturas', facturas, 'total_facturas', total_facturas, 'total_cobros', total_cobros) from _x36_relacion_prueba limit 1 $$;
grant execute on function public.conta_qbo_relacion_del_mes(uuid, date) to authenticated;
-- Hasta que la haya, como hoy en main: sin la función.
alter function public.conta_qbo_relacion_del_mes(uuid, date) rename to conta_qbo_relacion_del_mes_espera;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb; r record; n int;
begin
  -- 1 · Octubre: nada.
  begin
    perform public.conta_x36_cobros_preparar(emp, '2026-10-01', 'Persona de Prueba X36');
    raise exception 'PRUEBA X36 · 1: octubre no se prepara (hasta el 31/10 manda ERP10).';
  exception when sqlstate '23514' then null;
  end;
  if not (public.conta_x36_del_mes(emp, '2026-10-01')->>'antes_de_noviembre')::boolean then raise exception 'PRUEBA X36 · 1: octubre no se mira.'; end if;
  -- 1 · Noviembre.
  v := public.conta_x36_cobros_preparar(emp, '2026-11-01', 'Persona de Prueba X36');
  if (v->>'preparados')::int <> 4 or (v->>'ya_estaban')::int <> 0 or (v->>'pendientes')::int <> 3 then
    raise exception 'PRUEBA X36 · 1: tenían que ser 4 preparados y 3 pendientes: %', v;
  end if;
  for r in
    select a.clase, a.clave, a.concepto, e.status, e.series,
           (select string_agg(ca.code || ':' || l.debit || '/' || l.credit, ' ' order by l.debit desc, ca.code) from public.journal_line l
              join public.company_account ca on ca.id = l.company_account_id where l.entry_id = a.entry_id) as lineas
      from public.conta_erp10_cobro_asiento a left join public.journal_entry e on e.id = a.entry_id where a.company_id = emp order by a.clave
  loop
    if (r.clase, coalesce(r.lineas, '')) not in (
         ('banco', '57200000:60.50/0.00 43000361:0.00/60.50'),
         ('tarjeta', '57200003:98.40/0.00 43000362:0.00/98.40'),
         ('factura_de_antes', '57200000:30.25/0.00 43000363:0.00/30.25'),
         ('abono_tpv', '57200000:118.40/0.00 57200003:0.00/118.40'),
         ('sin_cliente', ''), ('sin_factura', '')) then
      raise exception 'PRUEBA X36 · 1: el asiento % (%) no es el esperado: %', r.clave, r.clase, r.lineas;
    end if;
    if r.lineas is not null and (r.status <> 'propuesto' or r.series <> 4) then raise exception 'PRUEBA X36 · 1: % tiene que quedar por revisar, en la serie 4.', r.clave; end if;
  end loop;
  if (select concepto from public.conta_erp10_cobro_asiento where company_id = emp and clase = 'banco') <> 'X36/1-Cliente de Prueba X36 Uno, S.L.'
     or (select concepto from public.conta_erp10_cobro_asiento where company_id = emp and clase = 'factura_de_antes') <> '1/2745-Cliente de Prueba X36 Tres, S.L.' then
    raise exception 'PRUEBA X36 · 1: el concepto es «nº de factura-nombre».';
  end if;
  if (select fecha from public.conta_erp10_cobro_asiento where company_id = emp and clase = 'tarjeta') <> date '2026-11-19'
     or (select fecha from public.conta_erp10_cobro_asiento where company_id = emp and clase = 'banco') <> date '2026-11-12' then
    raise exception 'PRUEBA X36 · 1: cada cobro, con el día en que entró.';
  end if;
  if (select count(*) from public.conta_erp10_cobro_asiento where company_id = emp and clase = 'sin_cliente' and entry_id is null
       and 'No se sabe de quién es este cobro: dilo en «Facturas del mes»' = any(pendiente)) <> 2
     or not exists (select 1 from public.conta_erp10_cobro_asiento where company_id = emp and clase = 'sin_factura' and cardinality(pendiente) = 1) then
    raise exception 'PRUEBA X36 · 1: los dos cobros sin cliente, sin asiento y en «Pendiente de revisar»; el cobro sin factura, también.';
  end if;
  if not exists (select 1 from public.customer_invoice_payment p join public.conta_erp10_cobro_asiento a on a.entry_id = p.entry_id
                  where p.invoice_id = 'c0f36000-0000-4000-8000-0000000000c1' and p.amount = 60.50 and p.method = 'Banco')
     or not exists (select 1 from public.customer_invoice_payment p where p.invoice_id = 'c0f36000-0000-4000-8000-0000000000c2' and p.amount = 98.40 and p.method = 'Tarjeta' and p.entry_id is not null) then
    raise exception 'PRUEBA X36 · 1: cada cobro, apuntado en su factura con su asiento.';
  end if;
  -- El de GoCardless, con el X33 (ahora con el número de la factura de Sumied).
  v := public.conta_gc_asientos_preparar(emp, '2026-11-01', 'Persona de Prueba X36');
  if (select e.concept from public.conta_gc_asiento g join public.journal_entry e on e.id = g.entry_id where g.company_id = emp and g.gc_id = 'PM0X36A')
     <> 'X36/1-Cliente de Prueba X36 Uno, S.L.' then
    raise exception 'PRUEBA X36 · 1: el cobro de GoCardless lleva «nº de factura-nombre» de la factura de Sumied: %', v;
  end if;
  raise notice 'PRUEBA X36 · 1: banco, tarjeta, factura de antes y abono del TPV con su asiento; sin cliente y sin factura, sin asiento y en «Pendiente de revisar»; octubre, nada.';
end $$;

do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb; n int;
begin
  -- 2 · Ningún asiento contra una cuenta temporal.
  if exists (select 1 from public.journal_line l join public.company_account ca on ca.id = l.company_account_id join public.journal_entry e on e.id = l.entry_id
              where e.company_id = emp and (ca.code like '438%' or ca.code like '555%')) then
    raise exception 'PRUEBA X36 · 2: no hay «pendientes de aplicar»: ningún asiento a la 438 ni a la 555.';
  end if;
  -- Otra vez: nada dos veces.
  v := public.conta_x36_cobros_preparar(emp, '2026-11-01', 'Persona de Prueba X36');
  if (v->>'preparados')::int <> 0 or (v->>'ya_estaban')::int <> 4 or (v->>'pendientes')::int <> 3 then raise exception 'PRUEBA X36 · 2: la segunda vez, nada nuevo: %', v; end if;
  select max(c) into n from (select count(*) c from public.journal_entry e where e.company_id = emp and e.source_type = 'customer_payment'
                              and e.status in ('propuesto', 'borrador', 'validado') group by e.source_id) z;
  if n <> 1 then raise exception 'PRUEBA X36 · 2: un cobro con dos asientos.'; end if;
  if (select sum(amount) from public.customer_invoice_payment where invoice_id = 'c0f36000-0000-4000-8000-0000000000c1') <> 121 then
    raise exception 'PRUEBA X36 · 2: la Uno, cobrada entera una sola vez (GoCardless + banco = 121,00).';
  end if;
  raise notice 'PRUEBA X36 · 2: ningún asiento a una cuenta temporal; la segunda vez, nada nuevo.';
end $$;

do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb; v_cobro uuid; v_gc uuid; v_dic uuid;
begin
  -- 3 · El freno. Sin relación (como hoy en main): no sale nada de noviembre de Sumied.
  select entry_id into v_cobro from public.conta_erp10_cobro_asiento where company_id = emp and clase = 'banco';
  select entry_id into v_gc from public.conta_gc_asiento where company_id = emp and gc_id = 'PM0X36A';
  if not public._conta_erp10_factura_frenada(emp, 'c0f36000-0000-4000-8000-0000000000e1') or not public._conta_erp10_factura_frenada(emp, v_cobro)
     or not public._conta_erp10_factura_frenada(emp, v_gc) then
    raise exception 'PRUEBA X36 · 3: sin relación de cobros y facturas no sale nada del mes.';
  end if;
  v := public.conta_x36_del_mes(emp, '2026-11-01');
  if (v->>'hay_relacion')::boolean or (v->>'cuadra')::boolean or not (v->>'factura_sumied')::boolean
     or (v->'lo_del_mes'->>'pendientes')::int <> 3 or (v->'lo_del_mes'->>'importe_pendientes')::numeric <> 45.00 then
    raise exception 'PRUEBA X36 · 3: lo del mes sin relación, con 3 cobros por resolver (45,00 €): %', v;
  end if;
  raise notice 'PRUEBA X36 · 3: sin relación, todo frenado: %', v->'lo_del_mes';
end $$;

reset role;
alter function public.conta_qbo_relacion_del_mes_espera(uuid, date) rename to conta_qbo_relacion_del_mes;
-- Una relación con un céntimo de diferencia y el cobro sin factura aún por mirar.
insert into _x36_relacion_prueba values (2, 219.40, 249.64);
set local role authenticated;

do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb;
begin
  if (public.conta_x36_del_mes(emp, '2026-11-01')->>'cuadra')::boolean then raise exception 'PRUEBA X36 · 3: con un pendiente y un céntimo de diferencia no cuadra.'; end if;
end $$;

reset role;
-- Lo deciden los de QBO en el momento: el del 14/11, el del 21/11 y el pago con tarjeta de 20,00 € no son cobros. Y la relación buena: 2 facturas (121,00 + 98,40) y lo cobrado
-- (GoCardless 60,50 + banco 60,50 + tarjeta 98,40 + factura de antes 30,25).
insert into public.conta_banco_decision (company_id, account_id, clave, decision, quien) values
  ('c0e20000-0000-4000-8000-0000000000e2', 'c0e20000-0000-4000-8000-0000000000e0', 'mov:c0f36000-0000-4000-8000-0000000000d5', 'no_es_cobro', 'prueba X36'),
  ('c0e20000-0000-4000-8000-0000000000e2', 'c0e20000-0000-4000-8000-0000000000e0', 'mov:c0f36000-0000-4000-8000-0000000000d3', 'no_es_cobro', 'prueba X36'),
  ('c0e20000-0000-4000-8000-0000000000e2', 'c0e20000-0000-4000-8000-0000000000e0', 'tpv:2026-11-19T15:00:00Z|20.00', 'no_es_cobro', 'prueba X36');
update _x36_relacion_prueba set total_cobros = 249.65;
set local role authenticated;

do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v jsonb; v_cobro uuid; v_gc uuid; v_dic uuid;
begin
  v := public.conta_x36_cobros_preparar(emp, '2026-11-01', 'Persona de Prueba X36');
  if exists (select 1 from public.conta_erp10_cobro_asiento where company_id = emp and clase in ('sin_factura', 'sin_cliente')) then
    raise exception 'PRUEBA X36 · 3: lo que ya no es un cobro sale de la lista.';
  end if;
  v := public.conta_x36_del_mes(emp, '2026-11-01');
  if not (v->>'cuadra')::boolean then raise exception 'PRUEBA X36 · 3: con la relación buena tiene que cuadrar: %', v; end if;
  if (v->'lo_del_mes'->>'asientos')::int <> 7 or (v->'lo_del_mes'->>'importe')::numeric <> 587.45 then
    raise exception 'PRUEBA X36 · 3: «Noviembre: 7 asientos, 587,45 €» (2 facturas, 1 de GoCardless y 4 de cobro, el abono del TPV incluido): %', v->'lo_del_mes';
  end if;
  select entry_id into v_cobro from public.conta_erp10_cobro_asiento where company_id = emp and clase = 'tarjeta';
  select entry_id into v_gc from public.conta_gc_asiento where company_id = emp and gc_id = 'PM0X36A';
  if public._conta_erp10_factura_frenada(emp, 'c0f36000-0000-4000-8000-0000000000e1') or public._conta_erp10_factura_frenada(emp, 'c0f36000-0000-4000-8000-0000000000e2')
     or public._conta_erp10_factura_frenada(emp, v_cobro) or public._conta_erp10_factura_frenada(emp, v_gc) then
    raise exception 'PRUEBA X36 · 3: con el mes cuadrado salen las facturas de Sumied y sus cobros.';
  end if;
  -- La del suplido sale tal cual: su asiento de emisión, con sus 4 líneas (la 521 incluida), no uno rehecho.
  if (select count(*) from public.journal_line where entry_id = 'c0f36000-0000-4000-8000-0000000000e2') <> 4 then raise exception 'PRUEBA X36 · 3: la del suplido, con sus 4 líneas.'; end if;
  -- La de Cegid, frenada como antes por «Las facturas las emite Cegid».
  if not public._conta_erp10_factura_frenada(emp, 'c0f36000-0000-4000-8000-0000000000e3') then raise exception 'PRUEBA X36 · 3: la factura que no es de Sumied sigue frenada por el ajuste.'; end if;
  v := public.conta_erp10_facturas_fuera_del_mes(emp, '2026-11-01');
  if not (v ? 'de_sumied') then raise exception 'PRUEBA X36 · 3: lo frenado del mes dice cuántas son de Sumied: %', v; end if;
  raise notice 'PRUEBA X36 · 3: con la relación que cuadra salen las de Sumied y sus cobros; la de Cegid, frenada; %', v;
end $$;

reset role;
-- Un mes que factura Cegid (sin ninguna factura de Sumied): diciembre. Su cobro de GoCardless sale como en el X33.
insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe) values
  ('c0e20000-0000-4000-8000-0000000000e2', 'PM0X36D', 'c0e20000-0000-4000-8000-0000000000e0', 'MD0X36A', 'paid_out', '2026-12-04', 12.10);
insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values
  ('c0e20000-0000-4000-8000-0000000000e2', 'c0e20000-0000-4000-8000-0000000000e0', 'PM0X36D', 'c0f36000-0000-4000-8000-0000000000c3');
set local role authenticated;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; v_dic uuid;
begin
  perform public.conta_gc_asientos_preparar(emp, '2026-12-01', 'Persona de Prueba X36');
  select entry_id into v_dic from public.conta_gc_asiento where company_id = emp and gc_id = 'PM0X36D';
  if v_dic is null or public._conta_erp10_factura_frenada(emp, v_dic) then raise exception 'PRUEBA X36 · 3: el cobro de un mes de Cegid sale como en el X33 (%).', v_dic; end if;
  raise notice 'PRUEBA X36 · 3: un mes que factura Cegid: su cobro de GoCardless sale como antes y no se sube nada de Sumied.';
end $$;

reset role;
drop function public.conta_qbo_relacion_del_mes(uuid, date);
-- 4 · La vuelta atrás (con asientos preparados para: primero se quitan, como haría una persona).
delete from public.conta_erp10_cobro_asiento where company_id = 'c0e20000-0000-4000-8000-0000000000e2';
\i supabase/vuelta-atras/20261129T1955_x36_sumied_a_erp10.down.sql
do $$ begin
  if to_regprocedure('public.conta_x36_cobros_preparar(uuid,date,text)') is not null or to_regclass('public.conta_erp10_cobro_asiento') is not null
     or exists (select 1 from information_schema.columns where table_name = 'conta_gestoria_ajustes' and column_name = 'cuenta_tpv')
     or strpos(pg_get_functiondef('public._conta_erp10_factura_frenada(uuid,uuid)'::regprocedure), 'conta_factura_sumied_emitida') > 0 then
    raise exception 'PRUEBA X36 · 4: la vuelta atrás tiene que dejar el freno de antes y quitar lo nuevo.';
  end if;
  raise notice 'PRUEBA X36 · 4: vuelta atrás: el freno del X33, sin la tabla, las funciones ni los ajustes nuevos.';
end $$;

rollback;

-- supabase/staging/sql/20261229_lfbg0u_el_ingreso_facturado_prueba.sql
--
-- La 20261229T1520: (a) conta_banco_cobros_datos no manda en «pagan» un ingreso con una factura nacida de él (entera o en partes), y sí uno que paga una que ya existía;
-- (b) los ingresos medidos en producción, puestos aquí con sus identificadores (ninguno es personal) y clientes inventados: el que no decía quién paga y el que había soltado
-- sus cuotas quedan casados, con sus cuotas pagadas y sus cifras; (c) la vuelta atrás los deja como estaban. Todo inventado (T11), en ROLLBACK.
\set ON_ERROR_STOP 1
begin;
alter table public.customer_invoice disable trigger user;
alter table public.bank_movement disable trigger user;
do $$
declare
  a uuid := gen_random_uuid(); em uuid := gen_random_uuid(); p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); f uuid[] := '{}'; k int; v uuid; m uuid; t uuid := gen_random_uuid(); e uuid := gen_random_uuid();

begin
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'ingreso-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, a, 'Gestoría Inventada SL', 'B99999997', true);
  insert into public.party (id, account_id, name, tax_id) values (p1, a, 'Cliente Inventado Uno', 'B00000001'), (p2, a, 'Cliente Inventado Dos', 'B00000002');
  insert into public.conta_cobro_gocardless (company_id, account_id, entorno) values (em, a, 'pruebas');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (em, p1, a, 9101), (em, p2, a, 9102);
  insert into public.conta_gc_cliente (account_id, company_id, gc_id, nombre, party_id) values (a, em, 'CU-1', 'Cliente Inventado Uno', p1), (a, em, 'CU-2', 'Cliente Inventado Dos', p2);
  insert into public.conta_gc_mandato (account_id, company_id, gc_id, gc_cliente_id) values (a, em, 'MD-1', 'CU-1'), (a, em, 'MD-2', 'CU-2');
  insert into public.conta_gc_cobro (account_id, company_id, gc_id, mandato_gc_id, estado, fecha, importe, descripcion) values
    (a, em, 'PM01Y138ZAQZTQEDC2JZQKMWQKVB', 'MD-1', 'failed', '2026-12-04', 121, 'x'), (a, em, 'PM01Y138XKYFWY0SP9AEDFDBCGCE', 'MD-1', 'failed', '2026-12-04', 159, 'x'),
    (a, em, 'PM01Y138CXW6A2Y0VEVF4E29NR17', 'MD-1', 'failed', '2026-12-04', 96.80, 'x'),
    (a, em, 'PM01XW3KSW0C4H2C7CBTVFY9P27H', 'MD-2', 'failed', '2026-10-05', 84.70, 'x'), (a, em, 'PM01XYP0DAE89DVS2GCMY92CJFNT', 'MD-2', 'failed', '2026-11-04', 84.70, 'x'),
    (a, em, 'PM01Y138R34K8FRT2D935AKJMY9K', 'MD-2', 'failed', '2026-12-04', 84.70, 'x');
  -- Los ingresos: 1 y 2, los de producción · 3, paga una factura que ya existía · 4, nació en partes («:l2»).
  foreach m in array array['6c07f440-6147-4b6d-8049-83e0d9a1b950', 'adaab203-0c81-492c-aae4-bbcc54fad86a', 'aaaaaaaa-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000004']::uuid[] loop
    k := coalesce(cardinality(f), 0) + 1; v := gen_random_uuid(); f := f || v;
    insert into public.customer_invoice (id, account_id, company_id, party_id, doc_type, status, fiscal_year, series_code, number, number_text, issue_date, issued_at, customer, base, tax, total, origin)
      values (v, a, em, case when k = 2 then p2 else p1 end, 'factura', 'emitida', 2026, '1', 9000 + k, '2026/1/' || (9000 + k), '2026-12-29', now(), '{}', 10, 2.10, 12.10, 'a_mano');
    insert into public.conta_banco_decision (company_id, account_id, clave, decision, factura, quien) values (em, a, 'mov:' || m, 'paga_factura', '1/' || (9000 + k), 'Prueba');
    if k <> 3 then insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (em, a, 'mov:' || m || case when k = 4 then ':l2' else '' end, v); end if;
  end loop;
  -- 5: de este ingreso nació la 1/9004 (anulada, pongamos), pero se dijo que paga la 1/9003: vale lo que se dijo.
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, factura, quien) values (em, a, 'mov:aaaaaaaa-0000-4000-8000-000000000005', 'paga_factura', '1/9003', 'Prueba');
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (em, a, 'mov:aaaaaaaa-0000-4000-8000-000000000005', f[4]);
  insert into public.treasury_account (id, account_id, company_id, kind, name) values (t, a, em, 'cash', 'Caja inventada');
  insert into public.bank_statement (id, account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
    values (e, a, em, t, 'fichero', 'csv', '2026-12-01', '2026-12-31', 2, 2, 0, 'sin_saldo', 'Prueba');
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint) values
    ('6c07f440-6147-4b6d-8049-83e0d9a1b950', a, em, t, e, '2026-12-18', '2026-12-18', 382.80, 'i1', 'i1'), ('adaab203-0c81-492c-aae4-bbcc54fad86a', a, em, t, e, '2026-12-16', '2026-12-16', 264.10, 'i2', 'i2');
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, party_id, porque, recargo, cobro, mes, motor, paga_facturas) values
    ('6c07f440-6147-4b6d-8049-83e0d9a1b950', a, em, '2026-12-18', 382.80, 'transferencia', 'casado', p1, 'x', 0, 0, '2026-12-01', 'x', array['1/9001']),
    ('adaab203-0c81-492c-aae4-bbcc54fad86a', a, em, '2026-12-16', 264.10, 'transferencia', 'sin_cliente', null, 'y', 0, 0, '2026-12-01', 'x', null);
end $$;
create temp table _antes on commit drop as select b.movement_id, to_jsonb(b) j from public.conta_banco_cobro b where b.movement_id in ('6c07f440-6147-4b6d-8049-83e0d9a1b950', 'adaab203-0c81-492c-aae4-bbcc54fad86a');
create temp table _fn on commit drop as select md5(prosrc) h from pg_proc where oid = 'public.conta_banco_cobros_datos(uuid)'::regprocedure;

\i supabase/migrations/20261229T1520_lfbg0u_el_ingreso_facturado_sigue_pagando.sql

do $$
declare em uuid := (select company_id from public.conta_banco_cobro where movement_id = '6c07f440-6147-4b6d-8049-83e0d9a1b950'); d jsonb; r record;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  d := public.conta_banco_cobros_datos(em)->'pagan';
  if (select string_agg(x->>'movement_id' || (x->>'facturas'), ' ' order by x->>'movement_id') from jsonb_array_elements(d) x)
     is distinct from 'aaaaaaaa-0000-4000-8000-000000000003["1/9003"] aaaaaaaa-0000-4000-8000-000000000005["1/9003"]' then raise exception 'FALLA (a): solo los que pagan una que ya existía: %', d; end if;
  select b.*, p.name into r from public.conta_banco_cobro b join public.party p on p.id = b.party_id where b.movement_id = '6c07f440-6147-4b6d-8049-83e0d9a1b950';
  if (r.name, r.estado, r.recargo, r.cobro) is distinct from ('Cliente Inventado Uno'::text, 'casado'::text, 6.00, 0.00) or r.paga_facturas is not null then raise exception 'FALLA (b1): %', to_jsonb(r); end if;
  select b.*, p.name into r from public.conta_banco_cobro b join public.party p on p.id = b.party_id where b.movement_id = 'adaab203-0c81-492c-aae4-bbcc54fad86a';
  if (r.name, r.estado, r.recargo, r.cobro) is distinct from ('Cliente Inventado Dos'::text, 'casado'::text, 6.00, 4.00) then raise exception 'FALLA (b2): %', to_jsonb(r); end if;
  if exists (select 1 from public.conta_gc_cobro g where g.company_id = em and not exists (select 1 from public._conta_cuota_devuelta_pagada(em, g.gc_id) x where x.por = 'banco')) then
    raise exception 'FALLA (b3): alguna cuota sigue sin pagar'; end if;
  if (select sum(b.importe - b.recargo - b.cobro) - (select sum(x.importe) from public.conta_banco_cobro_recibo x where x.company_id = em) from public.conta_banco_cobro b where b.company_id = em) <> 0 then
    raise exception 'FALLA (b4): cuotas, recargo y cobro no suman el ingreso'; end if;
end $$;

\i supabase/vuelta-atras/20261229T1520_lfbg0u_el_ingreso_facturado_sigue_pagando.down.sql

do $$
begin
  if exists (select 1 from _antes a join public.conta_banco_cobro b on b.movement_id = a.movement_id where to_jsonb(b) <> a.j) then raise exception 'FALLA (c1): los ingresos no quedan como estaban'; end if;
  if exists (select 1 from public.conta_banco_cobro_recibo x join _antes a on a.movement_id = x.movement_id) then raise exception 'FALLA (c2): quedan cuotas'; end if;
  if (select h from _fn) <> (select md5(prosrc) from pg_proc where oid = 'public.conta_banco_cobros_datos(uuid)'::regprocedure) then raise exception 'FALLA (c3): la función'; end if;
  raise notice 'PRUEBA 1520 · en verde';
end $$;
rollback;

-- supabase/staging/sql/20261224_lm07nm_banco_falta_el_documento_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261224T1200 (Bancos › Sin justificante: estar contabilizado no basta), con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. En una empresa inventada de la cuenta A (T11), como su administrador a1.
--   1. Lo casado: enlazado con su factura por el pago, con el papel y sin él; efectivo que sale a la caja; sin enlazar, no.
--   2. Los apuntes (sin casar): lo mismo.
--   3. El libro: solo las cuentas de terceros de lo que no está enlazado; qué es banco, papel y apuntado; ni la apertura ni lo anulado.
--   4. Los modelos presentados que pueden ser un pago y los contratos guardados; lo que no está presentado o no tiene contrato, no.
--   5. Los permisos, y la vuelta atrás la deja como estaba.
-- Quién decide con esto es _shared/justificantes/clasificar.ts (tests/conta/a22/clasificar.test.ts).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A22b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
create temp table a22b_antes as
  select coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261224T1200_lm07nm_banco_falta_el_documento' and r.firma like '%conta_banco_justificantes_datos%'),
                  md5(pg_get_functiondef('public.conta_banco_justificantes_datos(uuid, date, date)'::regprocedure))) as huella;
\i supabase/migrations/20261224T1200_lm07nm_banco_falta_el_documento.sql
\i supabase/migrations/20261224T1200_lm07nm_banco_falta_el_documento.sql

-- Solo se inventan filas: sin claves ajenas ni disparadores.
set local session_replication_role = replica;
create function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('a22b0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.cuenta(n int, p_code text) returns void language sql as $$
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source)
  values (pg_temp.u(n), 'c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), 'pymes', p_code, left(p_code, 3), 'Cuenta ' || p_code, 'own', 'manual') $$;
-- Un asiento de dos líneas: el debe a una cuenta y el haber a otra.
create function pg_temp.asiento(n int, p_fecha date, p_debe int, p_haber int, p_importe numeric, p_origen text, p_concepto text default 'Prueba') returns void language sql as $$
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, number, validated_at, hash, chain_seq)
  values (pg_temp.u(n), 'c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), pg_temp.u(2), 1, p_fecha, p_concepto, p_origen, 'validado', n, now(), 'prueba-' || n, n);
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept)
  values ('c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), pg_temp.u(n), 1, pg_temp.u(p_debe), p_importe, 0, p_concepto),
         ('c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), pg_temp.u(n), 2, pg_temp.u(p_haber), 0, p_importe, p_concepto) $$;
create function pg_temp.mov(n int, p_fecha date, p_importe numeric, p_asiento int default null) returns void language sql as $$
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, bank_concept, clean_concept, fingerprint, soft_fingerprint)
  values (pg_temp.u(n), 'c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), pg_temp.u(3), pg_temp.u(4), p_fecha, p_fecha, p_importe, 'MOV ' || n, 'MOV ' || n, 'a22b-' || n, 'a22b-' || n);
  insert into public.bank_match (id, account_id, company_id, movement_id, kind, journal_entry_id, entry_created, amount, confidence, reason, by_who, status)
  select pg_temp.u(n + 1000), 'c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), pg_temp.u(n), 'asiento', pg_temp.u(p_asiento), false, p_importe, 'seguro', 'Prueba', 'persona', 'vivo'
   where p_asiento is not null $$;
create function pg_temp.recibida(n int, p_asiento int, p_numero text, p_papel text) returns void language sql as $$
  insert into public.supplier_invoice (id, account_id, company_id, invoice_number, invoice_date, grand_total, status, journal_entry_id, raw_document_url)
  values (pg_temp.u(n), 'c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), p_numero, '2026-11-01', 100, 'aprobada', pg_temp.u(p_asiento), p_papel) $$;
create function pg_temp.pago(p_factura int, p_asiento int) returns void language sql as $$
  insert into public.supplier_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, entry_id)
  values ('c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), pg_temp.u(p_factura), '2026-11-05', 100, pg_temp.u(p_asiento)) $$;

insert into public.company (id, account_id, legal_name) values (pg_temp.u(1), 'c01a0000-0000-4000-8000-00000000000a', 'Empresa de la prueba A22b, S.L.');
insert into public.treasury_account (id, account_id, company_id, kind, name) values (pg_temp.u(3), 'c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), 'cash', 'Banco de la prueba');
select pg_temp.cuenta(10, '57200001'), pg_temp.cuenta(11, '57000000'), pg_temp.cuenta(12, '40000001'), pg_temp.cuenta(13, '40000002'), pg_temp.cuenta(14, '40000003'),
       pg_temp.cuenta(15, '43000098'), pg_temp.cuenta(16, '62900000'), pg_temp.cuenta(17, '70000000'), pg_temp.cuenta(18, '47510000');

-- Las facturas: la 201 con su papel, la 202 sin él, la 203 (de la 40000003) con su papel.
select pg_temp.asiento(101, '2026-11-01', 16, 12, 100, 'supplier_invoice'), pg_temp.recibida(201, 101, 'A-1', 'prueba/a-1.pdf');
select pg_temp.asiento(102, '2026-11-01', 16, 13, 100, 'supplier_invoice'), pg_temp.recibida(202, 102, 'B-1', null);
select pg_temp.asiento(103, '2026-11-01', 16, 14, 30, 'supplier_invoice'), pg_temp.recibida(203, 103, 'C-1', 'prueba/c-1.pdf');
-- Sus pagos, casados con el banco: los dos primeros enlazados con su factura; el tercero y el cuarto, contra la 40000003 y sin enlazar.
select pg_temp.asiento(111, '2026-11-05', 12, 10, 100, 'bank'), pg_temp.pago(201, 111), pg_temp.mov(301, '2026-11-05', -100, 111);
select pg_temp.asiento(112, '2026-11-06', 13, 10, 100, 'bank'), pg_temp.pago(202, 112), pg_temp.mov(302, '2026-11-06', -100, 112);
select pg_temp.asiento(113, '2026-11-07', 14, 10, 30, 'bank'), pg_temp.mov(303, '2026-11-07', -30, 113);
select pg_temp.asiento(114, '2026-12-07', 14, 10, 30, 'bank'), pg_temp.mov(304, '2026-12-07', -30, 114);
-- Efectivo que sale a la caja, casado; y sin casar, un ingreso de la tarjeta del día (43000098) con su apunte del banco.
select pg_temp.asiento(115, '2026-11-10', 11, 10, 50, 'bank'), pg_temp.mov(305, '2026-11-10', -50, 115);
select pg_temp.asiento(116, '2026-11-12', 10, 15, 719.5, 'bank'), pg_temp.mov(306, '2026-11-12', 719.5);
-- En el libro de la 43000098: la venta del día, a mano (apuntado); un asiento a mano que lleva la tarjeta del día a su cuenta
-- (toca la caja y no es de ningún movimiento: apuntado); la apertura (no va) y uno anulado (no va).
select pg_temp.asiento(121, '2026-11-11', 15, 17, 500, 'manual'), pg_temp.asiento(122, '2026-11-11', 15, 11, 219.5, 'manual'),
       pg_temp.asiento(123, '2026-11-02', 15, 17, 1, 'manual', 'Asiento de apertura del ejercicio'), pg_temp.asiento(124, '2026-11-02', 15, 17, 2, 'manual');
update public.journal_entry set voided_at = now() where id = pg_temp.u(124);
-- Un modelo presentado con el importe de un pago, otro sin presentar, y dos préstamos, uno con su contrato.
select pg_temp.mov(307, '2026-11-20', -578.01), pg_temp.mov(308, '2026-11-20', -12.34);
insert into public.tax_return (account_id, company_id, form_code, fiscal_year, cadence, period, due_date, amount, filed_at, aeat_csv, result_kind) values
  ('c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), '111', 2026, 'quarterly', '3T', '2026-10-20', 578.01, now(), 'CSVDEPRUEBA', 'to_pay'),
  ('c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), '115', 2026, 'quarterly', '3T', '2026-10-20', 12.34, null, null, 'to_pay');
insert into public.recurring_contract (account_id, company_id, kind, name, concept_contains, capital_account, interest_account, amount, document_name) values
  ('c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), 'prestamo', 'Préstamo con contrato', 'PRESTAMO UNO', '17000001', '66200000', 100, 'contrato.pdf'),
  ('c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), 'prestamo', 'Préstamo sin contrato', 'PRESTAMO DOS', '17000002', '66200000', 100, null);
set local session_replication_role = origin;

create temp table a22b (d jsonb);
grant all on a22b to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
insert into a22b select public.conta_banco_justificantes_datos('a22b0000-0000-4000-8000-000000000001', '2026-11-01', '2026-12-10');
reset role;

do $$
declare d jsonb := (select a.d from a22b a); m text;
begin
  -- 1 · Lo casado.
  select string_agg(format('%s:%s%s%s', right(e ->> 'mov', 3), case when (e ->> 'enlazada')::boolean then 'enlazada ' else '' end,
                           case when (e ->> 'sin_papel')::boolean then 'sin papel ' else '' end, case when (e ->> 'caja')::boolean then 'caja' else '' end), '|' order by e ->> 'mov') into m
    from jsonb_array_elements(d -> 'casados') e;
  if m is distinct from '301:enlazada |302:enlazada sin papel |303:|304:|305:caja' then raise exception 'PRUEBA A22b · 1: %', m; end if;
  raise notice 'PRUEBA A22b · 1: lo casado, con su factura, su papel y la caja. OK';

  -- 2 · Los apuntes.
  select string_agg(format('%s:%s%s%s', right(e ->> 'asiento', 3), case when (e ->> 'factura')::boolean then 'factura ' else '' end,
                           case when (e ->> 'sin_papel')::boolean then 'sin papel ' else '' end, case when (e ->> 'caja')::boolean then 'caja' else '' end), '|' order by e ->> 'asiento', (e ->> 'importe')::numeric) into m
    from jsonb_array_elements(d -> 'apuntes') e;
  if m is distinct from '111:factura |112:factura sin papel |113:|114:|115:caja|116:' then raise exception 'PRUEBA A22b · 2: %', m; end if;
  raise notice 'PRUEBA A22b · 2: los apuntes. OK';

  -- 3 · El libro: la 40000001 y la 40000002 no van (sus pagos están enlazados).
  select string_agg(format('%s %s %s%s%s', e ->> 'c', e ->> 'i', e ->> 'q', coalesce(' ' || (e ->> 'n'), ''), coalesce(' ' || right(e ->> 'a', 3), '')), '|' order by e ->> 'c', e ->> 'f', (e ->> 'i')::numeric) into m
    from jsonb_array_elements(d -> 'libro') e;
  if m is distinct from '40000003 -30.00 papel C-1|40000003 30.00 banco 113|40000003 30.00 banco 114|43000098 219.50 apuntado|43000098 500.00 apuntado|43000098 -719.50 banco 116' then
    raise exception 'PRUEBA A22b · 3: %', m; end if;
  raise notice 'PRUEBA A22b · 3: el libro de los terceros. OK';

  -- 4 · Los modelos y los contratos.
  if (select string_agg(concat_ws(' ', e ->> 'modelo', e ->> 'periodo', e ->> 'importe'), '|') from jsonb_array_elements(d -> 'impuestos') e) is distinct from '111 3T 2026 578.01'
     or d -> 'contratos' is distinct from '["17000001"]'::jsonb then
    raise exception 'PRUEBA A22b · 4: % / %', d -> 'impuestos', d -> 'contratos'; end if;
  raise notice 'PRUEBA A22b · 4: los modelos presentados y los contratos. OK';

  -- 5 · Los permisos.
  if has_function_privilege('anon', 'public.conta_banco_justificantes_datos(uuid, date, date)', 'execute')
     or not has_function_privilege('authenticated', 'public.conta_banco_justificantes_datos(uuid, date, date)', 'execute')
     or not has_function_privilege('service_role', 'public.conta_banco_justificantes_datos(uuid, date, date)', 'execute') then raise exception 'PRUEBA A22b · 5: los permisos no son los de antes.'; end if;
end $$;

\i supabase/vuelta-atras/20261224T1200_lm07nm_banco_falta_el_documento.down.sql
do $$ begin
  if md5(pg_get_functiondef('public.conta_banco_justificantes_datos(uuid, date, date)'::regprocedure)) is distinct from (select huella from a22b_antes) then
    raise exception 'PRUEBA A22b · 5: la vuelta atrás tiene que dejar la función como estaba.';
  end if;
  raise notice 'PRUEBA A22b: comprobaciones en verde';
end $$;
rollback;

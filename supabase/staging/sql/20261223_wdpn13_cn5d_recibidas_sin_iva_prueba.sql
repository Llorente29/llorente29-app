-- supabase/staging/sql/20261223_wdpn13_cn5d_recibidas_sin_iva_prueba.sql
--
-- SOLO STAGING (y una base local, con la CN5b). Prueba de la 20261223T1300_wdpn13_cn5d_recibidas_sin_iva (CN5d · las recibidas sin IVA son facturas), con \i dentro
-- de la transacción y ROLLBACK: staging no cambia. En la gestoría del núcleo (semilla K02), todo inventado (T11).
--   1. Una traída sin IVA y con ficha sale como factura, con sus importes; sin ficha, sigue fuera del libro; con la ficha descartada, también.
--   2. Una con IVA no cambia, y un pago no es una factura.
--   3. La función es solo del servicio, y la vuelta atrás la deja como estaba.
-- sin usuario: la función es solo del servicio, y el punto 3 comprueba que authenticated no la puede ejecutar.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CN5d: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
-- La función, como está antes (si ya se aplicó, la de su respaldo).
create temp table cn5d_antes as
  select coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261223T1300_wdpn13_cn5d_recibidas_sin_iva' and r.firma like '%conta_erp10_cuadre_sociedad_recibidas%'),
                  md5(pg_get_functiondef('public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date)'::regprocedure))) as huella;
\i supabase/migrations/20261223T1300_wdpn13_cn5d_recibidas_sin_iva.sql
\i supabase/migrations/20261223T1300_wdpn13_cn5d_recibidas_sin_iva.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; d1 constant date := '2026-12-04';
  v_y uuid; v_400 uuid; v_600 uuid; v_472 uuid; v_572 uuid; v_21 uuid; r record; x jsonb; k integer;
begin
  select id into v_y from public.fiscal_year where company_id = emp and d1 between starts_on and ends_on;
  select id into v_21 from public.tax_rate where code = 'iva_general';
  if v_y is null or v_21 is null then raise exception 'PRUEBA CN5d · 0: falta el ejercicio 2026 del núcleo (semilla K02) o el IVA general.'; end if;
  v_400 := public._conta_cobro_cuenta(emp, '40000397', 'Proveedor de Prueba CN5d, S.L.', 'prueba CN5d');
  v_600 := public._conta_cobro_cuenta(emp, '62900397', 'Gastos varios', 'prueba CN5d');
  v_472 := public._conta_cobro_cuenta(emp, '47200021', 'IVA soportado', 'prueba CN5d');
  v_572 := public._conta_cobro_cuenta(emp, '57200397', 'Banco', 'prueba CN5d');

  -- 1 sin IVA, con ficha · 2 sin IVA y sin ficha · 3 con IVA, en el libro · 4 un pago
  for r in select * from (values (1, 60, 0, 'gasto'), (2, 30, 0, 'gasto'), (3, 100, 21, 'gasto'), (4, 60, 0, 'pago')) t(n, base, iva, que) loop
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, document_date, document_ref, concept, source_type, status, confidence, reason,
                                      external_program, external_year, external_series, external_number)
    values (('c5d00000-0000-4000-8000-0000000000e' || r.n)::uuid, a, emp, v_y, 1, d1, d1, 'CN5D/' || r.n, 'Prueba CN5d ' || r.n, 'migrated', 'propuesto', 'seguro', 'Prueba CN5d', 'erp10', '2026', '2', (970 + r.n)::text);
    if r.que = 'pago' then
      insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
        (a, emp, ('c5d00000-0000-4000-8000-0000000000e' || r.n)::uuid, 1, v_400, r.base, 0, 'pago'), (a, emp, ('c5d00000-0000-4000-8000-0000000000e' || r.n)::uuid, 2, v_572, 0, r.base, 'pago');
    else
      insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
        (a, emp, ('c5d00000-0000-4000-8000-0000000000e' || r.n)::uuid, 1, v_600, r.base, 0, 'gasto'), (a, emp, ('c5d00000-0000-4000-8000-0000000000e' || r.n)::uuid, 2, v_400, 0, r.base + r.iva, 'proveedor');
      if r.iva > 0 then
        insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, tax_rate_id, tax_base, vat_book) values
          (a, emp, ('c5d00000-0000-4000-8000-0000000000e' || r.n)::uuid, 3, v_472, r.iva, 0, 'iva', v_21, r.base, 'received');
      end if;
    end if;
    update public.journal_entry set status = 'validado', number = 990700 + r.n, validated_at = now(), hash = 'prueba-cn5d-' || r.n, chain_seq = 990700 + r.n where id = ('c5d00000-0000-4000-8000-0000000000e' || r.n)::uuid;
  end loop;
  insert into public.supplier_invoice (id, account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind, journal_entry_id)
  values ('c5d00000-0000-4000-8000-0000000000c1', a, emp, 'EXENTA-1', '2026-12-02', 'CN5D00000', 60, 0, 60, 'aprobada', 'invoice', 'c5d00000-0000-4000-8000-0000000000e1');
  if not exists (select 1 from public.supplier_invoice_tax where supplier_invoice_id = 'c5d00000-0000-4000-8000-0000000000c1') then
    insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount) values (a, 'c5d00000-0000-4000-8000-0000000000c1', 0, 60, 0);
  end if;

  -- 1 · La que no lleva IVA
  select e into x from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_recibidas(emp, d1, d1)) e where e ->> 'documento' = '971';
  if x ? 'fueraDelLibro' or x ->> 'factura' <> 'EXENTA-1' or x ->> 'nif' <> 'CN5D00000' or x ->> 'total' <> '6000' or x ->> 'fechaFactura' <> '2026-12-02' or x ->> 'origen' <> 'erp10'
     or (x -> 'tramos' -> 0 ->> 'base')::numeric <> 6000 or (x -> 'tramos' -> 0 ->> 'tipo')::numeric <> 0 or (x -> 'tramos' -> 0 ->> 'cuota')::numeric <> 0 or x ->> 'retencion' <> '0' then
    raise exception 'PRUEBA CN5d · 1: la que tiene ficha es una factura: %', x; end if;
  select count(*) into k from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_recibidas(emp, d1, d1)) e where e ->> 'documento' = '971';
  if k <> 1 then raise exception 'PRUEBA CN5d · 1: una sola vez (%).', k; end if;
  select e into x from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_recibidas(emp, d1, d1)) e where e ->> 'documento' = '972';
  if not coalesce((x ->> 'fueraDelLibro')::boolean, false) then raise exception 'PRUEBA CN5d · 1: sin ficha, fuera del libro: %', x; end if;
  update public.supplier_invoice set status = 'descartada', discarded_at = now(), discard_reason = 'prueba CN5d', status_before_discard = 'aprobada' where id = 'c5d00000-0000-4000-8000-0000000000c1';
  select e into x from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_recibidas(emp, d1, d1)) e where e ->> 'documento' = '971';
  if not coalesce((x ->> 'fueraDelLibro')::boolean, false) then raise exception 'PRUEBA CN5d · 1: con la ficha descartada, fuera del libro: %', x; end if;
  raise notice 'PRUEBA CN5d · 1 OK';

  -- 2 · Lo demás, igual
  select e into x from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_recibidas(emp, d1, d1)) e where e ->> 'documento' = '973';
  if x ? 'fueraDelLibro' or x ->> 'factura' <> 'CN5D/3' or x ->> 'total' <> '12100' or x -> 'tramos' <> '[{"base": 10000, "tipo": 21.00, "cuota": 2100}]'::jsonb then raise exception 'PRUEBA CN5d · 2: la que lleva IVA: %', x; end if;
  select e into x from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_recibidas(emp, d1, d1)) e where e ->> 'documento' = '974';
  if not coalesce((x ->> 'fueraDelLibro')::boolean, false) then raise exception 'PRUEBA CN5d · 2: un pago no es una factura del libro: %', x; end if;
  raise notice 'PRUEBA CN5d · 2 OK';

  if has_function_privilege('anon', 'public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date)', 'execute') or has_function_privilege('authenticated', 'public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date)', 'execute')
     or not has_function_privilege('service_role', 'public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date)', 'execute') then raise exception 'PRUEBA CN5d · 3: solo del servicio.'; end if;
  raise notice 'PRUEBA CN5d · 3 OK';
end $$;

\i supabase/vuelta-atras/20261223T1300_wdpn13_cn5d_recibidas_sin_iva.down.sql
do $$ begin
  if md5(pg_get_functiondef('public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date)'::regprocedure)) is distinct from (select huella from cn5d_antes) then
    raise exception 'PRUEBA CN5d · 3: la vuelta atrás tiene que dejar la función como estaba.';
  end if;
  raise notice 'PRUEBA CN5d: comprobaciones en verde';
end $$;
rollback;

-- supabase/staging/sql/20261225_sbek8j_banco_anny_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261225T1700, la 1710 y la 1720 en ROLLBACK: staging no cambia.
-- Lo que cambia: public.conta_banco_est_remesas_casar y public._conta_banco_est_factura_gc, con la misma firma. En la gestoría de ejemplo del núcleo, como su
-- usuario, y todo inventado (T11), en 2031:
--   1. Una factura del mes cobrada en dos remesas casa con las dos, y no añade nada al libro.
--   2. Una tercera remesa con un cobro de más de esa factura no casa: pasaría de su total.
--   3. Una factura casada con un ingreso que no es una remesa no vuelve a casar con una remesa.
--   4. La factura mensual de GoCardless leída del PDF (sin nombre en la factura, con él en la ficha del proveedor) se encuentra: sus comisiones van en ella. La
--      de otro proveedor, no.
--   5. La 1710 y la 1720 son datos de producción: sin esas empresas no hacen nada, dos veces. Y las vueltas atrás.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id in ('dc43e21d-2992-4eb3-a378-c867f86d6644', '58e574ec-012a-4483-9f5b-3501cc023ba4')) then raise exception 'PRUEBA sbek8j: esta base tiene la empresa de producción. No se toca nada.'; end if;
end $$;
set local statement_timeout = '60s';
create temp table _antes on commit drop as select proname, md5(prosrc) h from pg_proc where pronamespace = 'public'::regnamespace and proname in ('conta_banco_est_remesas_casar', '_conta_banco_est_factura_gc');
\i supabase/migrations/20261225T1700_sbek8j_remesas_en_partes.sql
\i supabase/migrations/20261225T1700_sbek8j_remesas_en_partes.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  tes constant uuid := 'c0e20000-0000-4000-8000-0000000000b0'; ext constant uuid := 'ba230000-0000-4000-8000-0000000000e1';
begin
  insert into public.bank_statement (id, account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (ext, a, emp, tes, 'fichero', 'excel', '2031-11-01', '2031-11-30', 5, 5, 0, 'sin_saldo', 'PRUEBA sbek8j: sin saldos');
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, bank_concept, clean_concept, fingerprint, soft_fingerprint)
  select ('ba230000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, a, emp, tes, ext, f::date, f::date, imp, c, c, 'sbek-' || n, 'sbeks-' || n
    from (values (1, '2031-11-06', 59.00, 'TRANSFER INMEDIATA · GOCARDLESS SAS'),
                 (2, '2031-11-17', 58.50, 'TRANSFER INMEDIATA · GOCARDLESS SAS'),
                 (3, '2031-11-20', 19.00, 'TRANSFER INMEDIATA · GOCARDLESS SAS'),
                 (4, '2031-11-21', 40.00, 'BIZUM RECIBIDO'),
                 (5, '2031-11-24', 39.00, 'TRANSFER INMEDIATA · GOCARDLESS SAS')) v(n, f, imp, c);
  insert into public.conta_gc_payout (company_id, gc_id, account_id, estado, llegada, importe, comision, moneda, referencia)
  values (emp, 'PO-SBEK-1', a, 'paid', '2031-11-06', 59.00, 1.00, 'EUR', 'EJEMPLO-1'), (emp, 'PO-SBEK-2', a, 'paid', '2031-11-17', 58.50, 1.50, 'EUR', 'EJEMPLO-2'),
         (emp, 'PO-SBEK-3', a, 'paid', '2031-11-20', 19.00, 1.00, 'EUR', 'EJEMPLO-3'), (emp, 'PO-SBEK-5', a, 'paid', '2031-11-24', 39.00, 1.00, 'EUR', 'EJEMPLO-5');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda, payout_gc_id, descripcion)
  values (emp, 'PM-SBEK-1', a, 'paid_out', '2031-11-04', 60.00, 'EUR', 'PO-SBEK-1', 'Cuota de ejemplo, primera parte'), (emp, 'PM-SBEK-2', a, 'paid_out', '2031-11-14', 60.00, 'EUR', 'PO-SBEK-2', 'Cuota de ejemplo, segunda parte'),
         (emp, 'PM-SBEK-3', a, 'paid_out', '2031-11-18', 20.00, 'EUR', 'PO-SBEK-3', 'Cobro de más'), (emp, 'PM-SBEK-5', a, 'paid_out', '2031-11-21', 40.00, 'EUR', 'PO-SBEK-5', 'Cuota ya pagada por Bizum');
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, surcharge, surcharge_amount, withholding_amount, total, import_repeated)
  values ('ba230000-0000-4000-8000-0000000003f1', a, emp, 'emitida', 'factura', 'a_mano', 'SBEK', 2031, 1, 'SBEK/1', '2031-11-01', '{"nombre":"ALUMNO DE EJEMPLO UNO","nif":"00000000T"}'::jsonb, 99.17, 20.83, false, 0, 0, 120.00, false),
         ('ba230000-0000-4000-8000-0000000003f2', a, emp, 'emitida', 'factura', 'a_mano', 'SBEK', 2031, 2, 'SBEK/2', '2031-11-01', '{"nombre":"ALUMNA DE EJEMPLO DOS","nif":"00000000T"}'::jsonb, 33.06, 6.94, false, 0, 0, 40.00, false);
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id)
  values (emp, a, 'PM-SBEK-1', 'ba230000-0000-4000-8000-0000000003f1'), (emp, a, 'PM-SBEK-2', 'ba230000-0000-4000-8000-0000000003f1'),
         (emp, a, 'PM-SBEK-3', 'ba230000-0000-4000-8000-0000000003f1'), (emp, a, 'PM-SBEK-5', 'ba230000-0000-4000-8000-0000000003f2');
  -- La factura mensual, como la deja la lectura del PDF: sin nombre, con su ficha. Y otra de un proveedor cualquiera.
  insert into public.supplier (id, account_id, name) values ('ba230000-0000-4000-8000-0000000005a1', a, 'GoCardless de ejemplo'), ('ba230000-0000-4000-8000-0000000005a2', a, 'PROVEEDOR DE EJEMPLO SBEK');
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total)
  values ('ba230000-0000-4000-8000-0000000004f2', a, emp, 'ba230000-0000-4000-8000-0000000005a2', 'aprobada', 'SBEK-OTRA', '2031-12-09', 9.00, 0, 9.00);
end $$;
set constraints all immediate;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; m constant text := 'ba230000-0000-4000-8000-0000000001'; f1 constant uuid := 'ba230000-0000-4000-8000-0000000003f1'; r jsonb; v_otros int;
begin
  select count(*) into v_otros from public.conta_otro_movimiento where company_id = emp;
  -- 3, preparado: la segunda factura, casada con un Bizum.
  perform public.conta_banco_est_procesar(emp, jsonb_build_array(jsonb_build_object('movimiento', m || '04', 'accion', 'buscar', 'documento', 'emitida', 'facturas', jsonb_build_array('ba230000-0000-4000-8000-0000000003f2'))));
  r := public.conta_banco_est_remesas_casar(emp, jsonb_build_array(
    jsonb_build_object('movimiento', m || '01', 'payout', 'PO-SBEK-1'), jsonb_build_object('movimiento', m || '02', 'payout', 'PO-SBEK-2'),
    jsonb_build_object('movimiento', m || '03', 'payout', 'PO-SBEK-3'), jsonb_build_object('movimiento', m || '05', 'payout', 'PO-SBEK-5')));
  if (r ->> 'casadas')::int <> 2 or (select count(*) from public.conta_banco_revision where movement_id in ((m || '01')::uuid, (m || '02')::uuid) and estado = 'casado' and documento_ids = array[f1]) <> 2 then
    raise exception 'PRUEBA sbek8j · 1: la factura cobrada en dos remesas no casó con las dos: %', r;
  end if;
  if (select count(*) from public.conta_otro_movimiento where company_id = emp) <> v_otros then raise exception 'PRUEBA sbek8j · 1: casar añadió algo al libro.'; end if;
  if exists (select 1 from public.conta_banco_revision where movement_id = (m || '03')::uuid) then raise exception 'PRUEBA sbek8j · 2: casó un cobro que pasa del total de la factura.'; end if;
  if exists (select 1 from public.conta_banco_revision where movement_id = (m || '05')::uuid) then raise exception 'PRUEBA sbek8j · 3: casó una factura que ya estaba pagada por Bizum.'; end if;
  -- 4 · Con la factura de otro proveedor, siguen por aprobar.
  r := public.conta_banco_est_comisiones_factura(emp, '2031-11-01', '2031-11-30');
  if (r ->> 'en_factura')::int <> 0 then raise exception 'PRUEBA sbek8j · 4a: metió las comisiones en la factura de otro proveedor: %', r; end if;
end $$;
reset role;
insert into public.supplier_invoice (id, account_id, company_id, supplier_id, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total)
values ('ba230000-0000-4000-8000-0000000004f1', 'c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', 'ba230000-0000-4000-8000-0000000005a1', 'aprobada', 'SBEK-GC-11', '2031-12-08', 4.50, 0, 4.50);
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb;
begin
  r := public.conta_banco_est_comisiones_factura(emp, '2031-11-01', '2031-11-30');
  if (r ->> 'en_factura')::int <> 2 or (select count(*) from public.conta_banco_comision where company_id = emp and factura_id = 'ba230000-0000-4000-8000-0000000004f1' and estado = 'en_factura') <> 2 then
    raise exception 'PRUEBA sbek8j · 4b: no encontró la factura de GoCardless leída del PDF: %', r;
  end if;
end $$;
reset role;

-- 5 · Los datos de producción, aquí, nada; y las vueltas atrás.
create temp table _rev on commit drop as select md5(coalesce(string_agg(to_jsonb(v)::text, '|' order by movement_id), '')) h from public.conta_banco_revision v;
\i supabase/migrations/20261225T1710_sbek8j_banco_anny_4t.sql
\i supabase/migrations/20261225T1710_sbek8j_banco_anny_4t.sql
\i supabase/migrations/20261225T1720_sbek8j_traspasos_cuenta_corriente.sql
\i supabase/migrations/20261225T1720_sbek8j_traspasos_cuenta_corriente.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_sbek8j_banco) or (select h from _rev) <> (select md5(coalesce(string_agg(to_jsonb(v)::text, '|' order by movement_id), '')) from public.conta_banco_revision v) then
    raise exception 'PRUEBA sbek8j · 5: sin la empresa ha tocado algo.';
  end if;
end $$;
\i supabase/vuelta-atras/20261225T1720_sbek8j_traspasos_cuenta_corriente.down.sql
\i supabase/vuelta-atras/20261225T1710_sbek8j_banco_anny_4t.down.sql
\i supabase/vuelta-atras/20261225T1700_sbek8j_remesas_en_partes.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_sbek8j_banco') is not null
     or exists (select 1 from _antes a join pg_proc p on p.proname = a.proname and p.pronamespace = 'public'::regnamespace where md5(p.prosrc) <> a.h) then
    raise exception 'PRUEBA sbek8j · 5: la vuelta atrás no deja las dos funciones como estaban.';
  end if;
end $$;
do $$ begin
  raise notice 'PRUEBA sbek8j · OK';
end $$;
rollback;

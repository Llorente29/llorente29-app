-- supabase/staging/sql/20261224_f2g5nn_dos_en_los_libros_prueba.sql
-- EMC4 · Con datos inventados y en ROLLBACK: una recibida traída (public.supplier_invoice) con el número de otra y otra a cero; corregidas las dos, con su línea del libro de gastos
-- (public.conta_estimacion_linea) y sin la duda (public.conta_emitida_a_cliente), el pase de EMC1 las reconoce y les pone el PDF, sin crear ninguna.
do $$
declare
  a uuid := gen_random_uuid(); em uuid := gen_random_uuid(); c uuid := gen_random_uuid(); s uuid := gen_random_uuid(); e uuid[] := array[gen_random_uuid(), gen_random_uuid()]; r uuid[] := array[gen_random_uuid(), gen_random_uuid()]; k int; x text;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('session_replication_role', 'replica', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'emc4-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, a, 'Gestoría Inventada SL', 'B99999997', true), (c, a, 'Cliente Inventado', 'B00000001', true);
  insert into public.supplier (id, account_id, name, tax_id) values (s, a, 'Gestoría Inventada SL', 'B99999997');
  insert into public.conta_emisor_a_clientes (company_id, account_id, desde, hasta) values (em, a, '2026-10-01', '2026-12-31');
  for k in 1..2 loop
    insert into public.customer_invoice (id, account_id, company_id, status, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, withholding_amount, total, pdf_path, pdf_sha256, pdf_bytes, updated_at)
    values (e[k], a, em, 'emitida', '1', 2026, 9000 + k, '2026/1/' || (9000 + k), '2026-11-30', '{"nombre":"Cliente Inventado","nif":"B00000001"}', 100, 21, 0, 121, a || '/ventas/y' || k || '.pdf', repeat(k::text, 64), 10, now() - interval '1 hour');
  end loop;
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total)
  values (r[1], a, c, s, 'invoice', '2026/1/8888', '2026-11-30', 'aprobada', 'traida', 100, 21, 121), (r[2], a, c, s, 'invoice', '2026/1/9002', '2026-11-30', 'aprobada', 'traida', 0, 0, 0);
  perform set_config('session_replication_role', 'origin', true);
  update public.supplier_invoice set created_at = now() - interval '1 day' where id = r[2];
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo) values (a, c, 'recibida', r[2], '01');
  for k in 1..2 loop
    x := public.conta_emitida_a_cliente_apuntar(e[k], c, a || '/del-despacho/' || c || '/' || e[k] || '.pdf', 10);
    if x <> 'duda' then raise exception 'EMC4: la % tenía que salir en duda y sale «%»', k, x; end if;
  end loop;

  update public.supplier_invoice set invoice_number = '2026/1/9001' where id = r[1];
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount, surcharge_amount) values (a, r[2], 21, 100, 21, 0);
  update public.supplier_invoice set tax_base_total = 100, tax_total = 21, grand_total = 121 where id = r[2];
  update public.conta_estimacion_linea l set base = 100, iva = 21 from public.conta_estimacion_grupo g where g.id = l.grupo_id and g.documento_id = r[2];
  delete from public.conta_emitida_a_cliente where emitida_id = any (e) and estado = 'duda';
  for k in 1..2 loop
    x := public.conta_emitida_a_cliente_apuntar(e[k], c, a || '/del-despacho/' || c || '/' || e[k] || '.pdf', 10);
    if x <> 'pdf_puesto' then raise exception 'EMC4: la % no recibe su PDF: «%»', k, x; end if;
  end loop;
  set constraints all immediate;
  if (select count(*) from public.supplier_invoice where company_id = c) <> 2 then raise exception 'EMC4: ha nacido otra factura'; end if;
  if (select sum(l.base) from public.conta_estimacion_linea l join public.conta_estimacion_grupo g on g.id = l.grupo_id where g.documento_id = r[2]) <> 100 then raise exception 'EMC4: su línea del libro'; end if;
  raise notice 'EMC4: bien.';
end $$;

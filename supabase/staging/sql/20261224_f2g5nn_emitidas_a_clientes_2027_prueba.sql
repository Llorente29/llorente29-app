-- supabase/staging/sql/20261224_f2g5nn_emitidas_a_clientes_2027_prueba.sql
-- EMC6 · Con datos inventados y en ROLLBACK: una emitida de 2027 no pasa con la fecha final de 2026 en public.conta_emisor_a_clientes, y pasa al ampliarla.
do $$
declare a uuid := gen_random_uuid(); em uuid := gen_random_uuid(); c uuid := gen_random_uuid(); e uuid := gen_random_uuid();
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'emc6-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, a, 'Gestoría Inventada SL', 'B99999997', true), (c, a, 'Cliente Inventado', 'B00000001', true);
  insert into public.customer_invoice (id, account_id, company_id, status, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, withholding_amount, total, pdf_path, pdf_sha256, pdf_bytes, updated_at)
  values (e, a, em, 'emitida', '1', 2027, 9001, '2027/1/9001', '2027-01-04', '{"nombre":"Cliente Inventado","nif":"B00000001"}', 100, 21, 0, 121, a || '/ventas/z.pdf', repeat('7', 64), 10, now() - interval '1 hour');
  insert into public.conta_emisor_a_clientes (company_id, account_id, desde, hasta) values (em, a, '2026-10-01', '2026-12-31');
  perform set_config('session_replication_role', 'origin', true);
  if exists (select 1 from public.conta_emitidas_a_clientes_pendientes(50) p where p.emitida_id = e) then raise exception 'EMC6: pasa fuera de fecha'; end if;
  update public.conta_emisor_a_clientes set hasta = '2027-12-31' where company_id = em;
  if not exists (select 1 from public.conta_emitidas_a_clientes_pendientes(50) p where p.emitida_id = e and p.company_id = c) then raise exception 'EMC6: la de 2027 no pasa'; end if;
  raise notice 'EMC6: bien.';
end $$;

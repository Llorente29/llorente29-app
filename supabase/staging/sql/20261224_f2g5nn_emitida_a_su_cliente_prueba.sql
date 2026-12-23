-- EMC1 · Las emitidas del despacho, a los gastos de cada cliente. Todo inventado, en ROLLBACK: un despacho con cuatro clientes de su cuenta y uno de otra.
do $$
declare
  a uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); em uuid := gen_random_uuid(); c uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  nifs text[] := array['B00000001', 'B00000002', 'B00000003', 'B00000004', 'B00000005']; f uuid[] := '{}'; v uuid; s uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); r3 uuid := gen_random_uuid(); n int; e text; k int; x public.supplier_invoice; v_ret uuid;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  -- Los datos de partida, sin disparadores: lo que se prueba es el pase.
  perform set_config('session_replication_role', 'replica', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'emc1-' || left(a::text, 8)), (a2, 'Otra inventada', 'emc1-' || left(a2::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, a, 'Gestoría Inventada SL', 'B99999997', true);
  for k in 1..5 loop
    insert into public.company (id, account_id, legal_name, tax_id, is_active) values (c[k], case when k = 5 then a2 else a end, 'Cliente Inventado ' || k, nifs[k], true);
    v := gen_random_uuid(); f := f || v;
    insert into public.customer_invoice (id, account_id, company_id, status, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, withholding_amount, total, pdf_path, pdf_sha256, pdf_bytes, updated_at)
    values (v, a, em, 'emitida', '1', 2026, 9000 + k, '2026/1/' || (9000 + k), '2026-12-01', jsonb_build_object('nombre', 'Cliente Inventado ' || k, 'nif', nifs[k]), 100, 21, case when k = 4 then 15 else 0 end, case when k = 4 then 106 else 121 end,
            a || '/ventas/x' || k || '.pdf', repeat(k::text, 64), 10, now() - interval '1 hour');
    insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, tax_rate_id, tax_pct, revenue_account_id, amount, tax_amount) values (a, em, v, 1, 'Gestoría inventada', 1, 100, (select id from public.tax_rate where code = 'iva_general' and is_system and rate = 21 and valid_to is null limit 1), 21, gen_random_uuid(), 100, 21);
  end loop;
  select id into v_ret from public.withholding_rate where rate = 15 and is_system order by id limit 1;
  update public.customer_invoice set withholding_rate_id = v_ret where id = f[4];
  insert into public.supplier (id, account_id, name, tax_id) values (s, a, 'Gestoría Inventada SL', 'B99999997');
  -- El 2 ya la tiene, sin PDF y con el número como lo escribe ERP10; el 3 tiene otra del mismo importe y fecha.
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, grand_total)
  values (r2, a, c[2], s, 'invoice', '1/9002', '2026-12-01', 'aprobada', 'traida', 121), (r3, a, c[3], s, 'invoice', '1/777', '2026-12-02', 'aprobada', 'traida', 121);
  insert into public.conta_emisor_a_clientes (company_id, account_id, desde, hasta) values (em, a, '2026-10-01', '2026-12-31');
  perform set_config('session_replication_role', 'origin', true);

  select count(*) into n from public.conta_emitidas_a_clientes_pendientes(50) p where p.emitida_id = any (f);
  if n <> 4 then raise exception 'EMC1: esperaba 4 pendientes (la de otra cuenta, no) y hay %', n; end if;
  for k in 1..4 loop
    e := public.conta_emitida_a_cliente_apuntar(f[k], c[k], a || '/del-despacho/' || c[k] || '/' || f[k] || '.pdf', 10);
    if e <> (array['nueva', 'pdf_puesto', 'duda', 'nueva'])[k] then raise exception 'EMC1: la % sale «%»', k, e; end if;
    if public.conta_emitida_a_cliente_apuntar(f[k], c[k], a || '/x.pdf', 10) <> e then raise exception 'EMC1: la % dos veces no sale igual', k; end if;
  end loop;
  begin
    perform public.conta_emitida_a_cliente_apuntar(f[5], c[5], a2 || '/x.pdf', 10); raise exception 'EMC1: ha pasado una a otra cuenta';
  exception when sqlstate '22023' then null; end;
  set constraints all immediate;
  select * into x from public.supplier_invoice where company_id = c[1];
  if x.status <> 'en_revision' or x.invoice_number <> '2026/1/9001' or x.grand_total <> 121 or x.raw_document_url is null or x.supplier_id is distinct from s or x.journal_entry_id is not null then raise exception 'EMC1: la nueva ha entrado mal: %', to_jsonb(x); end if;
  if (select sum(vat_amount) from public.supplier_invoice_tax where supplier_invoice_id = x.id) <> 21 then raise exception 'EMC1: su I.V.A.'; end if;
  select * into x from public.supplier_invoice where company_id = c[4];
  if x.withholding_amount <> 15 or x.grand_total <> 106 or x.withholding_rate_id is distinct from v_ret then raise exception 'EMC1: su retención: %', to_jsonb(x); end if;
  if (select raw_document_url from public.supplier_invoice where id = r2) is null then raise exception 'EMC1: sin PDF la que ya estaba'; end if;
  if (select raw_document_url from public.supplier_invoice where id = r3) is not null then raise exception 'EMC1: la dudosa se ha tocado'; end if;
  if (select count(*) from public.supplier_invoice where company_id = any (c)) <> 4 then raise exception 'EMC1: sobran facturas'; end if;
  if exists (select 1 from public.conta_emitidas_a_clientes_pendientes(50) p where p.emitida_id = any (f)) then raise exception 'EMC1: siguen pendientes'; end if;
  if has_table_privilege('authenticated', 'public.conta_emitida_a_cliente', 'select') or has_function_privilege('authenticated', 'public.conta_emitida_a_cliente_apuntar(uuid,uuid,text,integer,text)', 'execute') then raise exception 'EMC1: la app llega'; end if;
  raise notice 'EMC1: bien.';
end $$;

-- supabase/staging/sql/20261224_vxkh92_emc9_empresas_de_otra_cuenta_prueba.sql
--
-- EMC9 · Las emitidas del despacho pasan también a la empresa de otra cuenta que tiene enlazada, y a ninguna otra. Todo inventado, en ROLLBACK.
-- sin usuario: son funciones solo del servicio (las llama el cron), sin permiso para la app.
begin;
-- En staging no se puede cambiar session_replication_role: la emitida de partida entra con sus disparadores apagados.
alter table public.customer_invoice disable trigger user;
alter table public.customer_invoice_line disable trigger user;
do $$
declare
  a uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); em uuid := gen_random_uuid(); c uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()]; p uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  -- 1: enlazada y con su N.I.F.; 2: de la otra cuenta, sin enlazar; 3: enlazada, pero la factura es de otro N.I.F.
  nif_c text[] := array['B00000001', 'B00000002', 'B00000003']; nif_f text[] := array['B00000001', 'B00000002', 'B00000009']; f uuid[] := '{}'; v uuid; x public.supplier_invoice; h public.conta_emitida_a_cliente; k int; e text;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'emc9-' || left(a::text, 8)), (a2, 'Cuenta de cliente inventada', 'emc9-' || left(a2::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, a, 'Gestoría Inventada SL', 'B99999997', true);
  for k in 1..3 loop
    insert into public.company (id, account_id, legal_name, tax_id, is_active) values (c[k], a2, 'Cliente Inventado ' || k, nif_c[k], true);
    insert into public.party (id, account_id, name) values (p[k], a, 'Cliente Inventado ' || k);
    if k <> 2 then insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id) values (a, '900' || k, 'sumied', c[k], p[k]); end if;
    v := gen_random_uuid(); f := f || v;
    insert into public.customer_invoice (id, account_id, company_id, party_id, status, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, withholding_amount, total, pdf_path, pdf_sha256, pdf_bytes, updated_at)
    values (v, a, em, p[k], 'emitida', '1', 2026, 9100 + k, '2026/1/' || (9100 + k), '2026-12-01', jsonb_build_object('nombre', 'Cliente Inventado ' || k, 'nif', nif_f[k]), 100, 21, 0, 121,
            a || '/ventas/y' || k || '.pdf', repeat(k::text, 64), 10, now() - interval '1 hour');
    insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, tax_rate_id, tax_pct, revenue_account_id, amount, tax_amount)
    values (a, em, v, 1, 'Gestoría inventada', 1, 100, (select id from public.tax_rate where code = 'iva_general' and company_id is null), 21, (select id from public.company_account limit 1), 100, 21);
  end loop;
  insert into public.conta_emisor_a_clientes (company_id, account_id, desde, hasta) values (em, a, '2026-10-01', '2027-12-31');

  set constraints all immediate;
  if (select array_agg(q.emitida_id) from public.conta_emitidas_a_clientes_pendientes(50) q where q.emitida_id = any (f)) is distinct from array[f[1]] then raise exception 'EMC9 · 1: no sale solo la de la empresa enlazada'; end if;
  if (select q.account_id = a2 and q.destino like a2 || '/del-despacho/%' from public.conta_emitidas_a_clientes_pendientes(50) q where q.emitida_id = f[1]) is not true then raise exception 'EMC9 · 1: el PDF no va a la cuenta del cliente'; end if;

  e := public.conta_emitida_a_cliente_apuntar(f[1], c[1], a2 || '/del-despacho/' || c[1] || '/' || f[1] || '.pdf', 10);
  select * into x from public.supplier_invoice where company_id = c[1];
  select * into h from public.conta_emitida_a_cliente where emitida_id = f[1];
  if e <> 'nueva' or x.account_id <> a2 or x.status <> 'en_revision' or x.grand_total <> 121 or x.invoice_number <> '2026/1/9101' or x.journal_entry_id is not null or h.account_id <> a2 or h.recibida_id <> x.id then
    raise exception 'EMC9 · 2: ha entrado mal (%): %', e, to_jsonb(x); end if;
  if public.conta_emitida_a_cliente_apuntar(f[1], c[1], a2 || '/x.pdf', 10) <> 'nueva' or (select count(*) from public.supplier_invoice where company_id = c[1]) <> 1 then raise exception 'EMC9 · 2: ha entrado dos veces'; end if;

  -- Ni la que no está enlazada, ni la de otro N.I.F., ni con el PDF en la cuenta del despacho.
  for k in 2..3 loop
    begin
      perform public.conta_emitida_a_cliente_apuntar(f[k], c[k], a2 || '/x.pdf', 10); raise exception 'EMC9 · 3: la % ha pasado', k;
    exception when sqlstate '22023' then null; end;
  end loop;
  if exists (select 1 from public.supplier_invoice where company_id in (c[2], c[3])) then raise exception 'EMC9 · 3: sobran facturas'; end if;
  if has_function_privilege('authenticated', 'public._conta_emitida_su_empresa(uuid,uuid,text)', 'execute') then raise exception 'EMC9 · 4: la app llega'; end if;
  raise notice 'PRUEBA emc9: bien.';
end $$;

-- Y la vuelta atrás deja la función de antes.
\i supabase/vuelta-atras/20261224T1105_vxkh92_emc9_empresas_de_otra_cuenta.down.sql
do $$ begin
  if pg_get_functiondef('public.conta_emitidas_a_clientes_pendientes(integer)'::regprocedure) like '%emitida_su_empresa%' or pg_get_functiondef('public.conta_emitida_a_cliente_apuntar(uuid,uuid,text,integer,text)'::regprocedure) like '%emitida_su_empresa%' then raise exception 'EMC9: la vuelta atrás no la deja como estaba.'; end if;
end $$;
rollback;

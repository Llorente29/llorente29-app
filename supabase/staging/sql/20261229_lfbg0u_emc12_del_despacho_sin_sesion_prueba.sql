-- supabase/staging/sql/20261229_lfbg0u_emc12_del_despacho_sin_sesion_prueba.sql
--
-- EMC12 · La pasada que apunta en las sociedades la factura del despacho, corrida COMO EL CRON: sin sesión ninguna. Todo inventado, en ROLLBACK.
-- sin usuario: es una función solo del servicio (la llama el cron), sin permiso para la app.
begin;
alter table public.customer_invoice disable trigger user;
alter table public.customer_invoice_line disable trigger user;
do $$
declare
  a uuid := gen_random_uuid(); em uuid := gen_random_uuid(); em_party uuid := gen_random_uuid(); c uuid[] := '{}'; p uuid[] := '{}'; f uuid[] := '{}'; k int; v uuid; e text; x text; r jsonb; cta text;
  n constant int := 2; v_iva uuid := (select id from public.tax_rate where code = 'iva_general' and is_system); v_irpf uuid;
  base_ constant numeric[] := array[100, 200]; ret constant numeric[] := array[0, 0];
begin
  v_irpf := (select id from public.withholding_rate where code = 'profesional' and filed_in = '111' order by account_id nulls first limit 1);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'emc12-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, a, 'Gestoría Inventada SL', 'B99999997', true);
  insert into public.party (id, account_id, name, tax_id) values (em_party, a, 'Gestoría Inventada SL', 'B99999997');
  insert into public.conta_emisor_a_clientes (company_id, account_id, desde, hasta) values (em, a, '2026-01-01', '2027-12-31');
  for k in 1..n loop
    v := gen_random_uuid(); c := c || v; p := p || gen_random_uuid(); f := f || gen_random_uuid();
    insert into public.company (id, account_id, legal_name, tax_id, is_active) values (v, a, 'Sociedad Inventada ' || k, 'B000001' || lpad(k::text, 2, '0'), true);
    insert into public.party (id, account_id, name) values (p[k], a, 'Sociedad Inventada ' || k);
    insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id) values (a, '91' || lpad(k::text, 2, '0'), 'sumied', v, p[k]);
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) select a, v, '2026', '2026-01-01', '2026-12-31' where not exists (select 1 from public.fiscal_year y where y.company_id = v and '2026-12-01' between y.starts_on and y.ends_on);
    foreach cta in array array['41000002', '41000003', '47200021', '47510015', '62300000', '62900003', '57200001'] loop
      insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, status)
      select a, v, 'pymes', cta, case when cta ~ '^(47200|47510|62|572)' then case when cta ~ '^4751' then '4751' else left(cta, 3) end else left(cta, 4) end, 'Cuenta inventada ' || cta, 'own', 'manual', 'activa'
       where not exists (select 1 from public.company_account y where y.company_id = v and y.code = cta);
    end loop;
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
    select a, v, y.id, 'tax_rate', v_iva::text, 'soportado', 'manual' from public.company_account y where y.company_id = v and y.code = '47200021' on conflict do nothing;
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
    select a, v, y.id, 'withholding_rate', v_irpf::text, 'principal', 'manual' from public.company_account y where y.company_id = v and y.code = '47510015' on conflict do nothing;
    insert into public.conta_erp10_traida_sola (company_id, account_id, encendida, ultima_bien_en) values (v, a, true, now());
    insert into public.customer_invoice (id, account_id, company_id, party_id, status, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, withholding_amount, withholding_rate_id, total, pdf_path, pdf_sha256, pdf_bytes, updated_at, doc_type, corrects_id, correction_kind)
    values (f[k], a, em, p[k], 'emitida', '1', 2026, 9100 + k, '2026/1/' || (9100 + k), date '2026-12-04', jsonb_build_object('nombre', 'Sociedad Inventada ' || k, 'nif', 'B000001' || lpad(k::text, 2, '0')),
            base_[k], base_[k] * 0.21, ret[k], case when ret[k] <> 0 then v_irpf end, base_[k] * 1.21 - ret[k], a || '/ventas/x' || k || '.pdf', repeat(md5(k::text), 2), 10, now() - interval '1 hour', case when base_[k] < 0 then 'rectificativa' else 'factura' end, case when base_[k] < 0 then f[1] end, case when base_[k] < 0 then 'importes' end);
    insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, tax_rate_id, tax_pct, revenue_account_id, amount, tax_amount)
    values (a, em, f[k], 1, 'Gestoría inventada', 1, base_[k], v_iva, 21, (select id from public.company_account limit 1), base_[k], base_[k] * 0.21);
    e := public.conta_emitida_a_cliente_apuntar(f[k], v, a || '/del-despacho/' || v || '/' || f[k] || '.pdf', 10);
    if e <> 'nueva' then raise exception 'EMC12 · 0: la % no ha entrado (%)', k, e; end if;
  end loop;
  set constraints all immediate;

  -- 1 · Como el cron: sin sesión. Se apuntan las dos, y al acabar sigue sin sesión.
  perform set_config('request.jwt.claims', '', true);
  if auth.role() is not null or auth.uid() is not null then raise exception 'EMC12 · 1: la prueba no va sin sesión'; end if;
  r := public.conta_del_despacho_apuntar_todas(200);
  for k in 1..n loop
    select u.estado || ' · ' || coalesce(u.porque, '') into x from public.supplier_invoice_auto u where u.company_id = c[k];
    if x is null or x not like 'apuntada%' or not exists (select 1 from public.supplier_invoice s join public.journal_entry g on g.id = s.journal_entry_id
         where s.company_id = c[k] and s.status = 'aprobada' and g.status = 'validado' and g.entry_date = date '2026-12-04') then
      raise exception 'EMC12 · 1: la % no se ha apuntado (%)', k, x; end if;
  end loop;
  if auth.role() is not null then raise exception 'EMC12 · 1: la pasada deja su sesión puesta'; end if;

  -- 2 · Otra pasada no repite nada, y a quien llama con su sesión se la devuelve.
  perform set_config('request.jwt.claims', '{"role":"service_role","de":"prueba"}', true);
  r := public.conta_del_despacho_apuntar_todas(200);
  if (select count(*) from public.journal_entry g where g.company_id = any (c)) <> n then raise exception 'EMC12 · 2: la segunda pasada repite'; end if;
  if current_setting('request.jwt.claims', true) <> '{"role":"service_role","de":"prueba"}' then raise exception 'EMC12 · 2: no devuelve la sesión'; end if;
  if has_function_privilege('authenticated', 'public.conta_del_despacho_apuntar_todas(integer)', 'execute') or has_function_privilege('anon', 'public.conta_del_despacho_apuntar_todas(integer)', 'execute') then
    raise exception 'EMC12 · 3: la app llega'; end if;
  raise notice 'PRUEBA emc12: bien.';
end $$;

-- Y la vuelta atrás deja la de EMC10.
\i supabase/vuelta-atras/20261229T0430_lfbg0u_emc12_del_despacho_sin_sesion.down.sql
do $$ begin
  if pg_get_functiondef('public.conta_del_despacho_apuntar_todas(integer)'::regprocedure) like '%request.jwt.claims%' then raise exception 'EMC12: la vuelta atrás deja algo.'; end if;
end $$;
rollback;

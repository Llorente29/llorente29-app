-- supabase/staging/sql/20261230_nqf35m_un_recibo_no_es_la_factura_prueba.sql
--
-- La 20261230T2230: un recibo devuelto (o pagado, en un abono) del mismo importe ya no para la subida de la factura del despacho; la misma factura en otro asiento, y un recibo que
-- dice su número, la siguen parando. Y la vuelta atrás. SOLO STAGING, todo inventado y en ROLLBACK (la preparación, la de EMC13).
-- sin usuario: es una función solo del servicio (la llama el cron), sin permiso para la app.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA recibo: esta base tiene cuentas de producción. No se toca nada.'; end if;
end $$;
set local statement_timeout = '300s';
-- Si la tanda ya ha pasado, la de antes vuelve desde su respaldo.
do $$ begin
  if strpos(pg_get_functiondef('public._conta_del_despacho_ya_en_cegid(uuid)'::regprocedure), 'z.pago') > 0 then
    perform public._restaurar_funcion('public._conta_del_despacho_ya_en_cegid(uuid)', '20261230T2230_nqf35m_un_recibo_no_es_la_factura'); end if;
end $$;
alter table public.customer_invoice disable trigger user;
alter table public.customer_invoice_line disable trigger user;
do $$
declare
  a uuid := gen_random_uuid(); em uuid := gen_random_uuid(); em_party uuid := gen_random_uuid(); c uuid[] := '{}'; p uuid; f uuid[] := '{}'; k int; v uuid; e text; r jsonb; l jsonb;
  -- 1, un recibo devuelto de su importe · 2, un abono y un recibo pagado de su importe · 3, la misma factura en otro asiento · 4, un recibo devuelto que dice su número
  n constant int := 4; v_iva uuid := (select id from public.tax_rate where code = 'iva_general' and is_system); v_con uuid := (select id from public.connector where code = 'erp10'); cta text; b numeric;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  if v_con is null then insert into public.connector (code, name) values ('erp10', 'ERP10') returning id into v_con; end if;
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'recibo-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, a, 'Gestoría Inventada SL', 'B99999997', true);
  insert into public.party (id, account_id, name, tax_id) values (em_party, a, 'Gestoría Inventada SL', 'B99999997');
  insert into public.conta_emisor_a_clientes (company_id, account_id, desde, hasta) values (em, a, '2026-01-01', '2027-12-31');
  for k in 1..n loop
    v := gen_random_uuid(); p := gen_random_uuid(); c := c || v; f := f || gen_random_uuid(); b := case when k = 2 then -20 else 100 end;
    insert into public.company (id, account_id, legal_name, tax_id, is_active) values (v, a, 'Sociedad Inventada ' || k, 'B000001' || lpad(k::text, 2, '0'), true);
    insert into public.party (id, account_id, name) values (p, a, 'Sociedad Inventada ' || k);
    insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id) values (a, '93' || lpad(k::text, 2, '0'), 'sumied', v, p);
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) select a, v, '2026', '2026-01-01', '2026-12-31' where not exists (select 1 from public.fiscal_year y where y.company_id = v and '2026-12-01' between y.starts_on and y.ends_on);
    foreach cta in array array['41000002', '41000003', '47200021', '62300000', '57200001'] loop
      insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, status)
      select a, v, 'pymes', cta, case when cta ~ '^4[01]' then left(cta, 4) else left(cta, 3) end, 'Cuenta inventada ' || cta, 'own', 'manual', 'activa' where not exists (select 1 from public.company_account y where y.company_id = v and y.code = cta);
    end loop;
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
    select a, v, y.id, 'tax_rate', v_iva::text, 'soportado', 'manual' from public.company_account y where y.company_id = v and y.code = '47200021' on conflict do nothing;
    insert into public.conta_erp10_traida_sola (company_id, account_id, encendida, ultima_bien_en) values (v, a, true, now());
    insert into public.conta_erp10_salida_empresa (company_id, account_id, codigo_erp10, largo_subcuenta, encendida, desde) values (v, a, '93' || lpad(k::text, 2, '0'), 8, false, '2026-10-01');
    insert into public.account_connector (account_id, connector_id, scope, company_id, external_account_id, status) values (a, v_con, 'company', v, '93' || lpad(k::text, 2, '0'), 'connected');
    insert into public.customer_invoice (id, account_id, company_id, party_id, status, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, withholding_amount, total, pdf_path, pdf_sha256, pdf_bytes, updated_at, doc_type, corrects_id, correction_kind)
    values (f[k], a, em, p, 'emitida', '1', 2026, 9300 + k, '2026/1/' || (9300 + k), '2026-12-04', jsonb_build_object('nombre', 'Sociedad Inventada ' || k, 'nif', 'B000001' || lpad(k::text, 2, '0')), b, b * 0.21, 0, b * 1.21,
            a || '/ventas/y' || k || '.pdf', repeat(md5(k::text), 2), 10, now() - interval '1 hour', case when b < 0 then 'rectificativa' else 'factura' end, case when b < 0 then f[1] end, case when b < 0 then 'importes' end);
    insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, tax_rate_id, tax_pct, revenue_account_id, amount, tax_amount)
    values (a, em, f[k], 1, 'Gestoría inventada', 1, b, v_iva, 21, (select id from public.company_account limit 1), b, b * 0.21);
    e := public.conta_emitida_a_cliente_apuntar(f[k], v, a || '/del-despacho/' || v || '/' || f[k] || '.pdf', 10);
    if e <> 'nueva' then raise exception 'PRUEBA recibo · 0: la % no ha entrado (%)', k, e; end if;
  end loop;
  set constraints all immediate;
  r := public.conta_del_despacho_apuntar_todas(200);
  if (r->>'apuntadas')::int <> n then raise exception 'PRUEBA recibo · 0: apuntadas %', r; end if;
  for k in 1..n loop
    l := case k when 2 then jsonb_build_array(jsonb_build_object('cuenta', '41000003', 'debe', 24.20, 'haber', 0, 'comun', true, 'tercero_id', em_party), jsonb_build_object('cuenta', '57200001', 'debe', 0, 'haber', 24.20, 'comun', true))
                when 3 then jsonb_build_array(jsonb_build_object('cuenta', '62300000', 'debe', 121, 'haber', 0, 'comun', true), jsonb_build_object('cuenta', '41000003', 'debe', 0, 'haber', 121, 'comun', true, 'tercero_id', em_party))
                else jsonb_build_array(jsonb_build_object('cuenta', '57200001', 'debe', 121, 'haber', 0, 'comun', true), jsonb_build_object('cuenta', '41000003', 'debe', 0, 'haber', 121, 'comun', true, 'tercero_id', em_party)) end;
    r := public._journal_entry_proponer(c[k], jsonb_build_object('series', 1, 'fecha', '2026-12-06', 'concepto', case k when 4 then 'DEVUELTO 2026/1/9304' when 3 then 'GESTORIA DICIEMBRE' else 'RECIBO INVENTADO' end,
                                                                 'source_type', 'manual', 'confianza', 'seguro', 'porque', 'inventado'), l, null, 'Prueba', null);
    perform public._journal_entry_validar((r->>'id')::uuid, 'Prueba');
  end loop;
  update public.supplier_invoice_auto set at = now() - interval '10 minutes' where company_id = any (c);
  perform set_config('prueba.c', array_to_string(c, ','), true);
  perform set_config('request.jwt.claims', '', true);
end $$;
create function pg_temp.dice() returns text language sql as $$
  select string_agg(left(coalesce(public._conta_del_despacho_ya_en_cegid(s.id), 'sube'), 28), ' · ' order by array_position(string_to_array(current_setting('prueba.c'), ','), s.company_id::text))
    from public.supplier_invoice s where s.company_id::text = any (string_to_array(current_setting('prueba.c'), ',')) $$;
-- 1 · Como estaba: las cuatro, paradas. 2 · Con la 2230 (dos veces): suben la 1 y la 2; la 3 y la 4, no.
do $$ begin
  if pg_temp.dice() is distinct from array_to_string(array_fill('Puede estar ya en sus libros'::text, array[4]), ' · ') then raise exception 'PRUEBA recibo · 1: antes, %', pg_temp.dice(); end if;
end $$;
\i supabase/migrations/20261230T2230_nqf35m_un_recibo_no_es_la_factura.sql
\i supabase/migrations/20261230T2230_nqf35m_un_recibo_no_es_la_factura.sql
do $$ begin
  if pg_temp.dice() is distinct from 'sube · sube · Puede estar ya en sus libros · Puede estar ya en sus libros' then raise exception 'PRUEBA recibo · 2: ahora, %', pg_temp.dice(); end if;
  if has_function_privilege('authenticated', 'public._conta_del_despacho_ya_en_cegid(uuid)', 'execute') then raise exception 'PRUEBA recibo · 2: con permiso para la app.'; end if;
end $$;
-- 3 · La vuelta atrás.
\i supabase/vuelta-atras/20261230T2230_nqf35m_un_recibo_no_es_la_factura.down.sql
do $$ begin
  if pg_temp.dice() like '%sube%' then raise exception 'PRUEBA recibo · 3: la vuelta atrás no la deja como estaba: %', pg_temp.dice(); end if;
  raise notice 'PRUEBA recibo: bien.';
end $$;
rollback;

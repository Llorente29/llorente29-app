-- supabase/staging/sql/20261229_lfbg0u_tres_del_despacho_prueba.sql
--
-- La 20261229T1510: (a) un asiento solo de proveedores y banco (una remesa devuelta) no frena la factura del despacho, y uno con el gasto, sí; (b) una factura a la ficha
-- vieja de un cliente, con otro N.I.F., llega a la empresa del código que se dijo que es suyo, y solo entonces; (c) la vuelta atrás. Todo inventado, en ROLLBACK.
-- sin usuario: son funciones solo del servicio (las llama el cron), sin permiso para la app.
begin;
\i supabase/migrations/20261229T1510_lfbg0u_tres_del_despacho_una_a_una.sql
alter table public.customer_invoice disable trigger user;
alter table public.customer_invoice_line disable trigger user;
do $$
declare
  a uuid := gen_random_uuid(); em uuid := gen_random_uuid(); em_party uuid := gen_random_uuid(); otra_party uuid := gen_random_uuid(); c uuid[] := '{}'; p uuid[] := '{}'; f uuid[] := '{}'; k int; q int; v uuid; e text; r jsonb; j uuid; x text;
  n constant int := 3; v_iva uuid := (select id from public.tax_rate where code = 'iva_general' and is_system); v_irpf uuid := (select id from public.withholding_rate where code = 'profesional' and filed_in = '111' order by account_id nulls first limit 1);
  -- 1, la remesa devuelta por su importe, mes y medio después · 2, igual, pero con el gasto en el asiento · 3, el mismo día y con su número: la vara de siempre (conta_recibida_repetida) la deja a una persona
  base_ constant numeric[] := array[100, 100, 100]; ret constant numeric[] := array[0, 0, 0]; quiere constant text[] := array['si', 'Puede estar ya en sus libros%', 'Ya está en Cegid%'];
  cta text; lineas jsonb;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'tres-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, a, 'Gestoría Inventada SL', 'B99999997', true);
  insert into public.party (id, account_id, name, tax_id) values (em_party, a, 'Gestoría Inventada SL', 'B99999997'), (otra_party, a, 'Otra Inventada SL', 'B00000109');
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
    if k <> 6 then insert into public.conta_erp10_traida_sola (company_id, account_id, encendida, ultima_bien_en) values (v, a, true, now()); end if;
    insert into public.customer_invoice (id, account_id, company_id, party_id, status, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, withholding_amount, withholding_rate_id, total, pdf_path, pdf_sha256, pdf_bytes, updated_at, doc_type, corrects_id, correction_kind)
    values (f[k], a, em, p[k], 'emitida', '1', 2026, 9100 + k, '2026/1/' || (9100 + k), case when k = 10 then date '2026-09-20' else date '2026-12-04' end, jsonb_build_object('nombre', 'Sociedad Inventada ' || k, 'nif', 'B000001' || lpad(k::text, 2, '0')),
            base_[k], base_[k] * 0.21, ret[k], case when ret[k] <> 0 then v_irpf end, base_[k] * 1.21 - ret[k], a || '/ventas/x' || k || '.pdf', repeat(md5(k::text), 2), 10, now() - interval '1 hour', case when base_[k] < 0 then 'rectificativa' else 'factura' end, case when base_[k] < 0 then f[1] end, case when base_[k] < 0 then 'importes' end);
    insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, tax_rate_id, tax_pct, revenue_account_id, amount, tax_amount)
    values (a, em, f[k], 1, 'Gestoría inventada', 1, base_[k], v_iva, 21, (select id from public.company_account limit 1), base_[k], base_[k] * 0.21);
    e := public.conta_emitida_a_cliente_apuntar(f[k], v, a || '/del-despacho/' || v || '/' || f[k] || '.pdf', 10);
    if e <> 'nueva' then raise exception 'TRES · 0: la % no ha entrado (%)', k, e; end if;
  end loop;
  set constraints all immediate;
  -- Lo que hay en los libros: concepto, fecha, líneas (cuenta, debe, haber, tercero).
  for k, x, cta, q, lineas in select * from (values
      (1, 'GOCARDLESS DEVUELTA', '2026-12-28', 1, '[["57200001",121,0],["41000002",0,121],["57200001",60.5,0],["41000002",0,60.5]]'::jsonb),
      (2, 'GOCARDLESS DEVUELTA', '2026-12-28', 1, '[["62300000",100,0],["47200021",21,0],["41000002",0,121]]'),
      (3, '2026/1/9103 DEVUELTA', '2026-12-04', 1, '[["57200001",121,0],["41000002",0,121]]')) t loop
    r := public._journal_entry_proponer(c[k], jsonb_build_object('series', 1, 'fecha', cta, 'concepto', x, 'source_type', 'manual', 'confianza', 'seguro', 'porque', 'inventado'),
      (select jsonb_agg(jsonb_build_object('cuenta', l->>0, 'debe', l->1, 'haber', l->2, 'comun', true, 'tercero_id', case when l->>0 ~ '^41' then case when q = 1 and l->>3 is null then em_party else otra_party end end,
          'iva', case when l->>0 ~ '^472' then jsonb_build_object('tipo_id', v_iva, 'base', round((l->>1)::numeric / 0.21, 2), 'libro', 'received', 'deducible', 'yes') end,
          'retencion', case when l->>0 ~ '^4751' then jsonb_build_object('tipo_id', v_irpf, 'base', 50, 'modelo', '111') end)) from jsonb_array_elements(lineas) l), null, 'Prueba', null);
    perform public._journal_entry_validar((r->>'id')::uuid, 'Prueba');
  end loop;

  r := public.conta_del_despacho_apuntar_todas(200);
  for k in 1..n loop
    select u.estado, u.porque into e, x from public.supplier_invoice_auto u join public.supplier_invoice s on s.id = u.invoice_id where s.company_id = c[k];
    if (quiere[k] = 'si' and e is distinct from 'apuntada') or (quiere[k] <> 'si' and (e is distinct from 'no' or x not like quiere[k])) then raise exception 'TRES · a: la % sale % · %', k, e, x; end if;
  end loop;
  r := public.conta_del_despacho_apuntar_todas(200);
  if (select count(*) from public.journal_entry g where g.company_id = any (c) and g.source_type = 'supplier_invoice') <> 1 then raise exception 'TRES · a: la segunda pasada repite: %', r; end if;

  -- b · La ficha vieja: sin empresa, con otro N.I.F.
  v := gen_random_uuid(); j := gen_random_uuid();
  insert into public.party (id, account_id, name) values (v, a, 'Sociedad Inventada 1, de antes');
  insert into public.conta_despacho_empresa (account_id, codigo, origen, party_id) values (a, null, 'sumied', v);
  insert into public.customer_invoice (id, account_id, company_id, party_id, status, origin, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, total, pdf_path, pdf_sha256, pdf_bytes, updated_at)
  values (j, a, em, v, 'emitida', 'traida', '1', 2026, 9200, '2026/1/9200', '2026-10-19', '{"nombre":"Sociedad Inventada 1","nif":"X0000000T"}', 60, 12.6, 72.6, a || '/ventas/y.pdf', repeat(md5('y'), 2), 10, now() - interval '1 hour');
  if exists (select 1 from public.conta_emitidas_a_clientes_pendientes(50) q1 where q1.emitida_id = j) then raise exception 'TRES · b: pasa sin que nadie lo diga'; end if;
  insert into public.conta_union_codigo_mano (account_id, codigo, fila_id, party_antes, party_ahora) select a, d.codigo, d.id, d.party_id, v from public.conta_despacho_empresa d where d.account_id = a and d.company_id = c[1];
  if (select q1.company_id from public.conta_emitidas_a_clientes_pendientes(50) q1 where q1.emitida_id = j) is distinct from c[1] then raise exception 'TRES · b: no llega a su empresa'; end if;
  update public.conta_union_codigo_mano set deshecho_en = now() where party_ahora = v;
  if exists (select 1 from public.conta_emitidas_a_clientes_pendientes(50) q1 where q1.emitida_id = j) then raise exception 'TRES · b: deshecha, sigue'; end if;
  if exists (select 1 from unnest(array['public._conta_del_despacho_segura(uuid)', 'public.conta_emitidas_a_clientes_pendientes(integer)']) g
              where has_function_privilege('authenticated', g, 'execute') or has_function_privilege('anon', g, 'execute')) then raise exception 'TRES · c: la app llega'; end if;
end $$;
\i supabase/vuelta-atras/20261229T1510_lfbg0u_tres_del_despacho_una_a_una.down.sql
do $$ begin
  if pg_get_functiondef('public._conta_del_despacho_segura(uuid)'::regprocedure) like '%es un pago o su devoluci%' or pg_get_functiondef('public.conta_emitidas_a_clientes_pendientes(integer)'::regprocedure) like '%u.fila_id%' then
    raise exception 'TRES · c: la vuelta atrás deja algo.'; end if;
  raise notice 'PRUEBA tres del despacho: bien.';
end $$;
rollback;

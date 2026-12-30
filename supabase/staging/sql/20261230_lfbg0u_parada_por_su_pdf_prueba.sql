-- supabase/staging/sql/20261230_lfbg0u_parada_por_su_pdf_prueba.sql
--
-- La cola de emitidas de autónomos (conta_erp10_libro_pendientes): la parada por no tener su PDF vuelve cuando lo tiene; las demás, no. La vuelta
-- atrás la deja como estaba. Todo inventado, en ROLLBACK. sin usuario: la función es solo del servicio.
begin;
\i supabase/migrations/20261230T1700_lfbg0u_parada_por_su_pdf.sql
create temp table t_pdf (em uuid, k int, f uuid) on commit drop;
do $$
declare
  a uuid := gen_random_uuid(); em uuid := gen_random_uuid(); p uuid := gen_random_uuid(); v uuid; k int; t text; salen text; con uuid := (select id from public.connector where code = 'erp10');
  sin_pdf constant text := 'No tiene su PDF en Sumied, y el PDF se adjunta en ERP10. Genéralo en la factura.';
  -- 1, parada por su PDF, que ya tiene · 2, igual y aún sin él · 3, parada por otra cosa, con PDF · 4, parada sin motivo escrito, con PDF · 5, nueva · 6, enviándose ahora · 7, la 1 pero ya apuntada como salida · 8, la 1 con la ruta del PDF en blanco
begin
  if con is null then raise exception 'PRUEBA parada por su PDF · 0: falta el conector erp10.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set constraints all immediate;
  foreach t in array array['accounts', 'company', 'party', 'customer_invoice', 'conta_erp10_salida_empresa', 'conta_erp10_libro_ingresos', 'account_connector', 'conta_erp10_libro_cola', 'conta_erp10_libro_salida', 'conta_erp10_libro_salida_factura'] loop
    execute format('alter table public.%I disable trigger user', t); end loop;
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'ppdf-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, a, 'Autónoma Inventada', 'B99999997', true);
  insert into public.party (id, account_id, name) values (p, a, 'Cliente Inventado');
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, libro_sola, codigo_erp10, largo_subcuenta, desde) values (em, a, true, true, '9999', 8, '2026-10-01');
  insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo, actividad) values (em, a, 'libro_ingresos', '1');
  insert into public.account_connector (account_id, connector_id, status, scope, company_id, external_account_id) values (a, con, 'connected', 'company', em, '9999');
  for k in 1..8 loop
    v := gen_random_uuid();
    insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, due_date, party_id, customer, base, tax, total, pdf_path, issued_at)
    values (v, a, em, 'emitida', 'factura', 'a_mano', '1', 2026, 9000 + k, '2026/1/' || (9000 + k), '2026-12-29', '2026-12-29', p, '{"nombre":"Cliente Inventado"}', 100, 21, 121, case when k = 8 then ' ' when k not in (2, 5) then 'a.pdf' end, now());
    insert into t_pdf values (em, k, v);
    if k <> 5 then
      insert into public.conta_erp10_libro_cola (invoice_id, account_id, company_id, estado, intentos, ultimo_error)
      values (v, a, em, case when k = 6 then 'enviando' else 'parada' end, 0, case k when 3 then 'ERP10 la guarda distinta.' when 4 then null else sin_pdf end);
    end if;
    if k = 7 then
      with s as (insert into public.conta_erp10_libro_salida (account_id, company_id, mes, via, facturas, total) values (a, em, '2026-12-01', 'api', 1, 121) returning id)
      insert into public.conta_erp10_libro_salida_factura (account_id, company_id, salida_id, invoice_id, numero, total, huella, estado) select a, em, s.id, v, '2026/1/9007', 121, 'x', 'salida' from s;
    end if;
  end loop;
  select string_agg(t2.k::text, ',' order by t2.k) into salen from public.conta_erp10_libro_pendientes(50) x join t_pdf t2 on t2.f = x.invoice_id;
  if salen is distinct from '1,5' then raise exception 'PRUEBA parada por su PDF · 1: se esperaban la 1 y la 5, y salen %.', salen; end if;
  -- Llega el PDF de la 2: vuelve sola.
  update public.customer_invoice i set pdf_path = 'b.pdf' from t_pdf t2 where t2.k = 2 and i.id = t2.f;
  select string_agg(t2.k::text, ',' order by t2.k) into salen from public.conta_erp10_libro_pendientes(50) x join t_pdf t2 on t2.f = x.invoice_id;
  if salen is distinct from '1,2,5' then raise exception 'PRUEBA parada por su PDF · 2: con su PDF, la 2 tenía que volver, y salen %.', salen; end if;
  if has_function_privilege('authenticated', 'public.conta_erp10_libro_pendientes(integer)', 'execute') or not has_function_privilege('service_role', 'public.conta_erp10_libro_pendientes(integer)', 'execute') then
    raise exception 'PRUEBA parada por su PDF · 3: los permisos no son los de antes.'; end if;
end $$;
\i supabase/vuelta-atras/20261230T1700_lfbg0u_parada_por_su_pdf.down.sql
do $$
declare salen text;
begin
  select string_agg(t2.k::text, ',' order by t2.k) into salen from public.conta_erp10_libro_pendientes(50) x join t_pdf t2 on t2.f = x.invoice_id;
  if salen is distinct from '5' then raise exception 'PRUEBA parada por su PDF · 4: tras la vuelta atrás solo la 5, y salen %.', salen; end if;
  raise notice 'PRUEBA parada por su PDF: bien.';
end $$;
rollback;

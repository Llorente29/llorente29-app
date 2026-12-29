-- supabase/staging/sql/20261229_lfbg0u_pdf_de_lo_emitido_del_mes_prueba.sql
--
-- El PDF que falta de «Facturar el mes»: conta_facturas_sin_pdf da las que llevan dos horas sin él, con lo mismo que conta_qbo_pdf_de_emitidas,
-- y ninguna otra. La vuelta atrás la deja como estaba. Todo inventado, en ROLLBACK. sin usuario: la función es solo del servicio.
begin;
-- La función que cambia nació en la 20261223T1240, que en staging no se llegó a aplicar: si no está, la prueba la pone primero.
select to_regprocedure('public.conta_facturas_sin_pdf(integer)') is null as falta \gset
\if :falta
\i supabase/migrations/20261223T1240_i2azfe_pdf_que_falta.sql
\endif
\i supabase/migrations/20261229T1500_lfbg0u_pdf_de_lo_emitido_del_mes.sql
do $$
declare
  a uuid := gen_random_uuid(); em uuid := gen_random_uuid(); u uuid := gen_random_uuid(); p uuid := gen_random_uuid(); f uuid[] := '{}'; k int; v uuid; j uuid; fy uuid := gen_random_uuid(); cta uuid := gen_random_uuid(); t text; r jsonb; q jsonb; n int;
  v_iva uuid := (select id from public.tax_rate where code = 'iva_general' and is_system);
  -- 1, la suya · 2, emitida hace una hora · 3, ya con PDF · 4, de prueba · 5, sin lo que pinta su PDF · 6, de hace cuatro días · 7, modificada después · 8, un borrador · 9, sin asiento
  c constant int := 9;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  -- Los datos de partida, sin disparadores (en staging no se puede cambiar session_replication_role).
  set constraints all immediate;
  foreach t in array array['accounts', 'company', 'party', 'fiscal_year', 'company_account', 'journal_entry', 'customer_invoice', 'customer_invoice_line', 'customer_invoice_suplido', 'customer_invoice_event', 'conta_factura_sumied_emitida', 'user_profiles'] loop
    execute format('alter table public.%I disable trigger user', t); end loop;
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'pdfm-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, a, 'Gestoría Inventada SL', 'B99999997', true);
  insert into public.party (id, account_id, name) values (p, a, 'Cliente Inventado');
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on) values (fy, a, em, '2026', '2026-01-01', '2026-12-31');
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source, status) values (cta, a, em, 'pymes', '70500001', '705', 'Cuenta inventada', 'own', 'manual', 'activa');
  for k in 1..c loop
    v := gen_random_uuid(); f := f || v; j := gen_random_uuid();
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status) values (j, a, em, fy, 1, '2026-12-29', 'Inventado', 'manual', 'borrador');
    insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, due_date, party_id, customer,
                                         base, tax, total, entry_id, pdf_path, issued_at, updated_at)
    values (v, a, em, case when k = 8 then 'borrador' else 'emitida' end, 'factura', 'a_mano', '1', 2026, 9000 + k, '2026/1/' || (9000 + k), current_date, current_date, p,
            jsonb_build_object('nombre', 'Cliente Inventado', 'nif', 'B00000000'), 100, 21, 131, case when k <> 9 then j end, case when k = 3 then 'a.pdf' end,
            now() - case k when 2 then interval '1 hour' when 6 then interval '4 days' else interval '3 hours' end, now() - interval '1 hour');
    if k = 7 then insert into public.customer_invoice_event (account_id, company_id, invoice_id, kind, text) values (a, em, v, 'modificada', 'Inventado'); end if;
    insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, tax_rate_id, tax_pct, revenue_account_id, amount, tax_amount)
    values (a, em, v, 1, 'Servicio inventado', 1, 100, v_iva, 21, cta, 100, 21);
    insert into public.customer_invoice_suplido (account_id, company_id, invoice_id, position, concept, amount, company_account_id) values (a, em, v, 1, 'Tasa inventada', 10, cta);
    insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba, emitida_por, pdf_datos)
    values (em, a, '2026-12', '1', 9000 + k, v, k = 4, 'Prueba', case when k <> 5 then
            jsonb_build_object('filas', jsonb_build_array(jsonb_build_object('tipo', 'linea', 'nombre', 'Servicio inventado', 'mes', 'diciembre 2026', 'explicacion', null, 'cantidad', 1, 'precioCent', 10000, 'importeCent', 10000)),
                               'pago', null, 'pagado', null, 'mes_servicio', 'diciembre 2026') end);
  end loop;

  select count(*), max(x.factura::text)::jsonb into n, r from public.conta_facturas_sin_pdf(20) x where x.company_id = em;
  if n <> 1 or (r->>'id')::uuid is distinct from f[1] then raise exception 'PRUEBA pdf del mes · 1: se esperaba solo la primera y salen % (%).', n, r->>'numero'; end if;
  if r ? 'lineas' then raise exception 'PRUEBA pdf del mes · 2: la función de antes podría pintarla con otro PDF.'; end if;
  if (r#>>'{guardada,total_cent}')::int <> 13100 or r#>>'{guardada,suplidos,0,cent}' <> '1000' then raise exception 'PRUEBA pdf del mes · 3: cifras %', r; end if;

  -- Lo mismo, a la letra, que da conta_qbo_pdf_de_emitidas a quien está en la pantalla.
  insert into auth.users (id, email) values (u, 'pdfm-' || left(u::text, 8) || '@example.invalid');
  insert into public.user_profiles (user_id, account_id, role, active) values (u, a, 'admin', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated')::text, true);
  select e into q from jsonb_array_elements(public.conta_qbo_pdf_de_emitidas(em, '2026-12')) e where (e->>'invoice_id')::uuid = f[1];
  if q is null or q is distinct from r->'guardada' then raise exception 'PRUEBA pdf del mes · 4: no es lo mismo que da la pantalla: % / %', q, r->'guardada'; end if;

  if has_function_privilege('authenticated', 'public.conta_facturas_sin_pdf(integer)', 'execute') or has_function_privilege('anon', 'public.conta_facturas_sin_pdf(integer)', 'execute') then
    raise exception 'PRUEBA pdf del mes · 5: la puede llamar la app.'; end if;
  update public.customer_invoice set pdf_path = 'b.pdf' where id = f[1];
  if exists (select 1 from public.conta_facturas_sin_pdf(20) x where x.company_id = em) then raise exception 'PRUEBA pdf del mes · 6: con su PDF, sigue saliendo.'; end if;
  update public.customer_invoice set pdf_path = null where id = f[1];
end $$;
\i supabase/vuelta-atras/20261229T1500_lfbg0u_pdf_de_lo_emitido_del_mes.down.sql
do $$ begin
  if exists (select 1 from public.conta_facturas_sin_pdf(20) x where x.factura ? 'guardada') then raise exception 'PRUEBA pdf del mes · 7: la vuelta atrás no la deja como estaba.'; end if;
  raise notice 'El PDF de lo emitido del mes: bien.';
end $$;
rollback;

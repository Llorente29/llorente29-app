-- supabase/staging/sql/20261226_37z6yz_ret3_retencion_sobre_parte_prueba.sql
--
-- SOLO STAGING. RET3 · La factura del despacho con retención en parte de sus líneas llega a su cliente con la base de esa parte. Todo inventado, en ROLLBACK.
--   1 · 90 € con retención en 70 (10,50): base 70. 2 · retención en toda: toda. 3 · líneas que no dan lo retenido: la de la factura.
--   4 · la que ya había llegado con toda la base se corrige una vez; la que tiene asiento o es de antes del 01/10/2026, no. 5 · la parada se vuelve a intentar. 6 · permisos y vuelta atrás.
-- sin usuario: son funciones solo del servicio (las llama el cron), sin permiso para la app.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA RET3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261226T1000_37z6yz_ret3_retencion_sobre_parte.sql
alter table public.customer_invoice disable trigger user;
alter table public.customer_invoice_line disable trigger user;
create temp table t_ret3 (k int, c uuid, f uuid, v uuid) on commit drop;
do $$
declare
  a uuid := gen_random_uuid(); em uuid := gen_random_uuid(); r uuid; k int; c uuid; p uuid; f uuid; v uuid; e text; x public.supplier_invoice;
  -- importe de la línea con retención, el de la otra y lo retenido
  con numeric[] := array[70, 100, 70]; sin numeric[] := array[20, 0, 20]; ret numeric[] := array[10.5, 15, 13.5]; espera numeric[] := array[70, 100, 90];
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  select id into r from public.withholding_rate where rate = 15 order by company_id nulls first limit 1;
  if r is null then raise exception 'PRUEBA RET3: falta el tipo del 15 %%.'; end if;
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'ret3-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, a, 'Gestoría Inventada SL', 'B99999997', true);
  insert into public.conta_emisor_a_clientes (company_id, account_id, desde, hasta) values (em, a, '2026-10-01', '2027-12-31');
  for k in 1..3 loop
    c := gen_random_uuid(); p := gen_random_uuid(); f := gen_random_uuid();
    insert into public.company (id, account_id, legal_name, tax_id, is_active) values (c, a, 'Cliente Inventado ' || k, 'B0000000' || k, true);
    insert into public.party (id, account_id, name) values (p, a, 'Cliente Inventado ' || k);
    insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id) values (a, '900' || k, 'sumied', c, p);
    insert into public.customer_invoice (id, account_id, company_id, party_id, status, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, withholding_amount, total, pdf_path, pdf_sha256, pdf_bytes, updated_at)
    values (f, a, em, p, 'emitida', '1', 2026, 9200 + k, '2026/1/' || (9200 + k), '2026-12-01', jsonb_build_object('nombre', 'Cliente Inventado ' || k, 'nif', 'B0000000' || k), con[k] + sin[k], (con[k] + sin[k]) * 0.21, ret[k],
            (con[k] + sin[k]) * 1.21 - ret[k], a || '/ventas/r' || k || '.pdf', repeat(k::text, 64), 10, now() - interval '1 hour');
    insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, tax_rate_id, tax_pct, revenue_account_id, amount, tax_amount, withholding_rate_id)
    select a, em, f, n, 'Línea inventada', 1, imp, (select id from public.tax_rate where code = 'iva_general' and company_id is null), 21, (select id from public.company_account limit 1), imp, imp * 0.21, case n when 1 then r end
      from (values (1, con[k]), (2, sin[k])) l(n, imp) where imp <> 0;
    e := public.conta_emitida_a_cliente_apuntar(f, c, a || '/del-despacho/' || c || '/' || f || '.pdf', 10);
    select * into x from public.supplier_invoice where company_id = c;
    if e <> 'nueva' or x.withholding_base is distinct from espera[k] or x.withholding_amount <> ret[k] or x.tax_base_total <> con[k] + sin[k] then raise exception 'PRUEBA RET3 · %: % base % retenido %', k, e, x.withholding_base, x.withholding_amount; end if;
    insert into t_ret3 values (k, c, f, x.id);
  end loop;
  -- 4 y 5 · como habían llegado antes: con toda la base, y la primera parada en la cola
  update public.supplier_invoice s set withholding_base = s.tax_base_total from t_ret3 t where t.v = s.id;
  insert into public.conta_erp10_recibida_cola (invoice_id, account_id, company_id, estado, intentos, ultimo_error, cambiado_en)
  select t.v, a, t.c, 'parada', 0, case when t.k <> 2 then 'Lleva una retención del 11.67 % que aún no está medida en ERP10: sale con el Excel, no por la API.' else 'Otra cosa.' end, now() from t_ret3 t;
  -- la tercera, con su grupo cambiado hace dos horas: no se adelanta por debajo de ese cambio (la cola la mandaría ya, con la función de antes)
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, cambiado_en) select a, t.c, 'recibida', t.v, '14', now() - interval '2 hours' from t_ret3 t where t.k = 3
    on conflict (documento, documento_id) do update set cambiado_en = excluded.cambiado_en;
end $$;
\i supabase/migrations/20261226T1000_37z6yz_ret3_retencion_sobre_parte.sql
do $$
declare m text;
begin
  select string_agg(s.withholding_base::numeric(10,2) || '/' || s.withholding_amount::numeric(10,2) || '/' || coalesce((select (q.cambiado_en < now() - interval '22 hours')::text from public.conta_erp10_recibida_cola q where q.invoice_id = s.id), '-'), ' ' order by t.k)
    into m from t_ret3 t join public.supplier_invoice s on s.id = t.v;
  if m <> '70.00/10.50/true 100.00/15.00/false 90.00/13.50/false' then raise exception 'PRUEBA RET3 · 4: %', m; end if;
  if exists (select 1 from t_ret3 t join public.conta_erp10_recibida_cola q on q.invoice_id = t.v join public.conta_estimacion_grupo g on g.documento = 'recibida' and g.documento_id = t.v where g.cambiado_en > q.cambiado_en) then raise exception 'PRUEBA RET3 · 5: una se mandaría ya.'; end if;
  -- De antes del 01/10/2026: no se toca.
  update public.supplier_invoice s set withholding_base = s.tax_base_total, invoice_date = '2026-09-30' from t_ret3 t where t.v = s.id and t.k = 1;
end $$;
\i supabase/migrations/20261226T1000_37z6yz_ret3_retencion_sobre_parte.sql
do $$ begin
  if (select s.withholding_base from t_ret3 t join public.supplier_invoice s on s.id = t.v where t.k = 1) <> 90 then raise exception 'PRUEBA RET3 · 4: ha tocado una del tercer trimestre.'; end if;
  if has_function_privilege('authenticated', 'public._conta_emitida_base_retencion(uuid)', 'execute') then raise exception 'PRUEBA RET3 · 6: la app llega.'; end if;
  if has_table_privilege('authenticated', 'public.conta_ret3_respaldo', 'select') then raise exception 'PRUEBA RET3 · 6: la app lee el respaldo.'; end if;
  update public.supplier_invoice s set withholding_base = 70 from t_ret3 t where t.v = s.id and t.k = 1;   -- como la dejó la tanda
end $$;
\i supabase/vuelta-atras/20261226T1000_37z6yz_ret3_retencion_sobre_parte.down.sql
do $$ begin
  if pg_get_functiondef('public.conta_emitida_a_cliente_apuntar(uuid,uuid,text,integer,text)'::regprocedure) like '%RET3%' or to_regprocedure('public._conta_emitida_base_retencion(uuid)') is not null then raise exception 'PRUEBA RET3 · 6: la vuelta atrás no la deja como estaba.'; end if;
  if (select s.withholding_base from t_ret3 t join public.supplier_invoice s on s.id = t.v where t.k = 1) <> 90 then raise exception 'PRUEBA RET3 · 7: la base no vuelve a como estaba.'; end if;
  if exists (select 1 from t_ret3 t join public.conta_erp10_recibida_cola q on q.invoice_id = t.v where q.cambiado_en <> now()) then raise exception 'PRUEBA RET3 · 7: el turno no vuelve a como estaba.'; end if;
  if to_regclass('public.conta_ret3_respaldo') is not null then raise exception 'PRUEBA RET3 · 7: queda el respaldo.'; end if;
  raise notice 'PRUEBA RET3: bien.';
end $$;
rollback;

-- supabase/staging/sql/20261230_nqf35m_apuntar_sin_sesion_prueba.sql
--
-- La 20261230T1920: la pasada de las compras seguras, sin sesión (como entra el cron), apunta la de una sociedad; antes no podía. No deja la sesión cambiada y no toca la de una
-- persona. Y la vuelta atrás. SOLO STAGING, en la cuenta D, todo inventado y en ROLLBACK.
-- sin usuario: es una función solo del servicio (la llama el cron), sin permiso para la app.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA sin sesión: esta base tiene cuentas de producción. No se toca nada.'; end if;
end $$;
set local statement_timeout = '300s';
-- Si la tanda ya ha pasado, la de antes vuelve desde su respaldo.
do $$ begin
  if strpos(pg_get_functiondef('public._conta_facturas_apuntar_todas()'::regprocedure), 'request.jwt.claims') > 0 then
    perform public._restaurar_funcion('public._conta_facturas_apuntar_todas()', '20261230T1920_nqf35m_apuntar_sin_sesion'); end if;
end $$;
-- Preparar (todo inventado): un servicio con su ficha completa y sin local por defecto.
do $$
declare
  v_acc constant uuid := 'c01d0000-0000-4000-8000-00000000000d';
  v_e constant uuid := 'c01d0000-0000-4000-8000-0000000000d2';
  v_s uuid; v_g uuid;
begin
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on, status, origin)
  select v_acc, v_e, '2026', date '2026-01-01', date '2026-12-31', 'open', 'folvy'
   where not exists (select 1 from public.fiscal_year where company_id = v_e and current_date between starts_on and ends_on);
  insert into public.company_purchase_setting (company_id, account_id, receives_goods, post_safe_invoices) values (v_e, v_acc, true, true)
  on conflict (company_id) do update set post_safe_invoices = true;
  insert into public.conta_eje_analitico (account_id, company_id, eje, activo, nombre) values (v_acc, v_e, 'local', true, 'Local') on conflict do nothing;
  update public.conta_eje_analitico set activo = true where company_id = v_e and eje = 'local';
  insert into public.supplier (account_id, name, tax_id, tax_id_type, country_code)
  values (v_acc, 'Software Inventado sin sesión, S.L.', 'B00000196', 'nif_es', 'ES') returning id into v_s;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
  values (v_acc, v_e, 'pymes', '41009935', '4100', 'Prueba sin sesión', 'own', 'manual') returning id into v_g;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (v_acc, v_e, v_g, 'supplier', v_s::text, 'principal', 'manual');
  select id into v_g from public.company_account where company_id = v_e and code = '62300000';
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (v_acc, v_e, v_g, 'supplier', v_s::text, 'gasto', 'manual');
  update public.supplier set default_common = true where id = v_s;
  -- Solo esta empresa, en esta prueba.
  update public.company_purchase_setting set post_safe_invoices = false where company_id <> v_e;
  perform set_config('prueba.acc', v_acc::text, true);
  perform set_config('prueba.e', v_e::text, true);
  perform set_config('prueba.s', v_s::text, true);
end $$;

create function pg_temp.factura(p_num text, p_base numeric)
returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.supplier_invoice (account_id, company_id, supplier_id, invoice_number, invoice_date, tax_base_total, tax_total, grand_total, status, source, created_by_name, reading_confidence, reading)
  values (current_setting('prueba.acc')::uuid, current_setting('prueba.e')::uuid, current_setting('prueba.s')::uuid, p_num, date '2026-10-20', p_base, round(p_base * 0.21, 2), p_base + round(p_base * 0.21, 2),
          'en_revision', 'ocr', 'Prueba sin sesión', 'seguro',
          jsonb_build_object('factura', jsonb_build_object('proveedor', jsonb_build_object('nif', 'B00000196'), 'destinatario', jsonb_build_object('nif', 'B12345682')), 'confianza', 'seguro'))
  returning id into v;
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount)
  values (current_setting('prueba.acc')::uuid, v, 21, p_base, round(p_base * 0.21, 2));
  return v;
end $$;

select set_config('prueba.f', pg_temp.factura('SINSESION-0001', 100)::text, true);
set constraints all immediate;

-- 1 · Como estaba: el cron no la apunta. 2 · Con la 1920, sí, y la sesión queda como estaba.
select set_config('request.jwt.claims', '', true);
select public._conta_facturas_apuntar_todas();
do $$ declare v text; begin
  select a.estado || ' ' || a.porque into v from public.supplier_invoice_auto a where a.invoice_id = current_setting('prueba.f')::uuid;
  if v is distinct from 'no No ha salido su asiento: Esa factura no es de tu cuenta.' then raise exception 'PRUEBA sin sesión · 1: antes decía otra cosa: %', v; end if;
end $$;
\i supabase/migrations/20261230T1920_nqf35m_apuntar_sin_sesion.sql
\i supabase/migrations/20261230T1920_nqf35m_apuntar_sin_sesion.sql
select public._conta_facturas_apuntar_todas();
do $$ declare v text; begin
  select a.estado || ' ' || e.status || ' ' || (select string_agg(c.code || ' ' || l.debit || ' ' || l.credit, ' · ' order by l.debit desc) from public.journal_line l join public.company_account c on c.id = l.company_account_id where l.entry_id = e.id) into v
    from public.supplier_invoice_auto a join public.journal_entry e on e.id = a.entry_id where a.invoice_id = current_setting('prueba.f')::uuid;
  if v is null or v not like 'apuntada validado 62300000 100.00 0.00 · 472% 21.00 0.00 · 41009935 0.00 121.00' then raise exception 'PRUEBA sin sesión · 2: no se ha apuntado bien: %', v; end if;
  if coalesce(current_setting('request.jwt.claims', true), '') <> '' then raise exception 'PRUEBA sin sesión · 2: ha dejado la sesión cambiada.'; end if;
  raise notice 'PRUEBA sin sesión · 2: %', v;
end $$;
-- 3 · Con sesión, la suya se queda.
select set_config('request.jwt.claims', '{"role": "service_role", "x": 1}', true);
select public._conta_facturas_apuntar_todas();
do $$ begin
  if current_setting('request.jwt.claims', true) <> '{"role": "service_role", "x": 1}' then raise exception 'PRUEBA sin sesión · 3: ha cambiado la sesión de quien llama.'; end if;
end $$;
-- 4 · La vuelta atrás.
\i supabase/vuelta-atras/20261230T1920_nqf35m_apuntar_sin_sesion.down.sql
do $$ begin
  if strpos(pg_get_functiondef('public._conta_facturas_apuntar_todas()'::regprocedure), 'request.jwt.claims') > 0 then raise exception 'PRUEBA sin sesión · 4: la vuelta atrás no la deja como estaba.'; end if;
  raise notice 'PRUEBA sin sesión: bien.';
end $$;
rollback;

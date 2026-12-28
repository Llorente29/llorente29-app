-- supabase/staging/sql/20261229_4tkmw3_mon1_otra_moneda_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261229T0100 (MON1 · Sumied no toma dólares por euros) y de la 0110 (las de OpenAI de QBO: aquí no está esa empresa y no hace nada), y de
-- sus vueltas atrás. Todo en una transacción con ROLLBACK. Todo inventado: una sociedad, en la cuenta de una persona inventada.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA MON1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
-- En el ensayo de staging la 0100 ya ha pasado: entonces no hay con qué comparar la huella, y basta con que no quede nada de MON1.
create temp table _antes as select p.oid::regprocedure::text as f, case when p.prosrc not like '%MON1%' then md5(pg_get_functiondef(p.oid)) end as h from pg_proc p where p.pronamespace = 'public'::regnamespace
  and p.proname in ('conta_recibida_motivos', '_conta_iva_dudoso_frena', 'conta_factura_espera', 'conta_iva_dudoso_de', 'conta_factura_para_revisar', 'supplier_invoice_repetida');
\i supabase/migrations/20261229T0100_4tkmw3_mon1_otra_moneda.sql
\i supabase/migrations/20261229T0100_4tkmw3_mon1_otra_moneda.sql
\i supabase/migrations/20261229T0110_4tkmw3_mon1_openai_qbo.sql

\set A '''7a0c2000-0000-4000-8000-0000000000a0'''
\set C '''7a0c2000-0000-4000-8000-0000000000b0'''
\set P '''7a0c2000-0000-4000-8000-000000000001'''
\set U '''7a0c2000-0000-4000-8000-0000000000f0'''
set local session_replication_role = replica;   -- las filas de apoyo, sin disparadores; las facturas, después y con ellos
insert into public.accounts (id, name, slug) values (:A, 'Gestoría de Prueba MON1', 'prueba-mon1');
insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (:C, :A, 'Zapatos Ficticios M, S.L.', null, 'B00000034');
insert into public.company_purchase_setting (account_id, company_id, receives_goods, post_safe_invoices) values (:A, :C, false, true);
insert into public.supplier (id, account_id, name, tax_id, country_code, tax_id_type, delivers_goods) values (:P, :A, 'Inventada Software, Inc.', 'EU999999999', 'US', 'foreign', false);
insert into auth.users (id, email) values (:U, 'mon1@prueba.invalid') on conflict do nothing;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values (:U, :A, 'admin', true, 'Persona Inventada');
set local session_replication_role = origin;

create function pg_temp.pon(p_num text, p_moneda text, p_tipos jsonb, p_total numeric, p_ret numeric default null, p_total_papel numeric default null) returns uuid language plpgsql as $$
declare a constant uuid := '7a0c2000-0000-4000-8000-0000000000a0'; i uuid := gen_random_uuid();
begin
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, invoice_number, invoice_date, doc_kind, tax_base_total, tax_total, grand_total, withholding_amount, withholding_rate_id, withholding_base, status, source, reading_confidence, reading)
  values (i, a, '7a0c2000-0000-4000-8000-0000000000b0', '7a0c2000-0000-4000-8000-000000000001', p_num, '2026-12-05', case when p_total < 0 then 'credit_note' else 'invoice' end,
          (select sum((t ->> 'b')::numeric) from jsonb_array_elements(p_tipos) t), (select sum((t ->> 'c')::numeric) from jsonb_array_elements(p_tipos) t), p_total, p_ret, case when p_ret is not null then (select w.id from public.withholding_rate w where w.rate = 15 and w.is_system order by w.sort_order, w.code limit 1) end, case when p_ret is not null then (select sum((t ->> 'b')::numeric) from jsonb_array_elements(p_tipos) t) end,
          'en_revision', 'ocr', case when p_moneda is null then 'seguro' else 'probable' end,
          jsonb_build_object('confianza', 'probable', 'porque', jsonb_build_array('Está en otra moneda.'), 'comprobaciones', jsonb_build_array(jsonb_build_object('id', 'suma', 'ok', true), jsonb_build_object('id', 'moneda', 'ok', p_moneda is null)),
            'factura', jsonb_build_object('numero', p_num, 'total', coalesce(p_total_papel, p_total), 'moneda', p_moneda, 'proveedor', jsonb_build_object('nif', 'EU999999999'))));
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount) select a, i, (t ->> 'p')::numeric, (t ->> 'b')::numeric, (t ->> 'c')::numeric from jsonb_array_elements(p_tipos) t;
  return i;
end $$;
create function pg_temp.suma(p uuid) returns text language sql as $$
  select concat_ws(' ', v.grand_total, v.tax_base_total, v.tax_total, v.withholding_amount, '|', (select string_agg(t.vat_pct || ':' || t.base || '+' || t.vat_amount, ' ' order by t.vat_pct desc) from public.supplier_invoice_tax t where t.supplier_invoice_id = v.id))
    from public.supplier_invoice v where v.id = p $$;
create function pg_temp.falla(p text) returns text language plpgsql as $$ begin execute p; return 'NO HA FALLADO'; exception when others then return sqlerrm; end $$;

do $$
declare usd uuid; eur uuid; dos uuid; isp uuid; abo uuid; ret uuid; sin uuid; t text; j jsonb; n int;
begin
  -- La lectura en euros, o sin moneda: como siempre.
  eur := pg_temp.pon('E-1', 'EUR', '[{"p":0,"b":20,"c":0}]', 20);
  if (select original_currency from public.supplier_invoice where id = eur) is not null or public._conta_otra_moneda(eur) is not null then raise exception 'PRUEBA 1: una en euros se ha tomado por otra moneda.'; end if;
  if pg_temp.falla(format('select public._conta_recibida_en_euros(%L, 10, null)', eur)) not like '%ya está en euros%' then raise exception 'PRUEBA 2'; end if;

  -- En dólares: guarda el papel, espera y lo dice en todas las puertas.
  usd := pg_temp.pon('D-1', 'usd', '[{"p":0,"b":20,"c":0}]', 20);
  t := public._conta_otra_moneda(usd);
  if t is distinct from 'Está en dólares (USD), no en euros: la factura pone 20,00 USD; pon lo que se cargó en el banco o en la tarjeta.' then raise exception 'PRUEBA 3: %', t; end if;
  if not exists (select 1 from public.conta_recibida_motivos(usd) m where m.codigo = 'otra_moneda' and m.motivo = t) then raise exception 'PRUEBA 4: se podría contabilizar por 20,00.'; end if;
  if exists (select 1 from public.conta_recibida_motivos(eur) m where m.codigo = 'otra_moneda') then raise exception 'PRUEBA 5'; end if;
  j := public._conta_iva_dudoso_frena(usd, '{"seguro": true}');
  if j ->> 'clase' is distinct from 'otra_moneda' or (j ->> 'seguro')::boolean then raise exception 'PRUEBA 6: %', j; end if;
  if public._conta_iva_dudoso_frena(usd, '{"seguro": false, "motivo": "Ya tiene su asiento."}') ->> 'motivo' <> 'Ya tiene su asiento.' then raise exception 'PRUEBA 7'; end if;
  t := pg_temp.falla(format('insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo) values (%L, %L, ''recibida'', %L, ''19'')', '7a0c2000-0000-4000-8000-0000000000a0', '7a0c2000-0000-4000-8000-0000000000b0', usd));
  if t not like 'La factura D-1 no entra en los libros. Está en dólares%' then raise exception 'PRUEBA 8: %', t; end if;

  -- Los euros: al céntimo, con quién y cuándo, y ya no espera.
  j := public._conta_recibida_en_euros(usd, 18.59, 'Persona Inventada');
  if pg_temp.suma(usd) <> '18.59 18.59 0.00 | 0.00:18.59+0.00' or j ->> 'texto' <> 'Guardado: 18,59 €, lo que se cargó por 20,00 USD. Ya se puede contabilizar.' then raise exception 'PRUEBA 9: % · %', pg_temp.suma(usd), j; end if;
  if public._conta_otra_moneda(usd) is not null or exists (select 1 from public.conta_recibida_motivos(usd) m where m.codigo in ('otra_moneda', 'no_suma')) then raise exception 'PRUEBA 10: sigue esperando.'; end if;
  if (select reading_confidence || euros_set_by_name || original_total from public.supplier_invoice where id = usd) <> 'seguroPersona Inventada20.00' then raise exception 'PRUEBA 11'; end if;
  if not exists (select 1 from public.supplier_invoice_change c where c.supplier_invoice_id = usd and c.cambios -> 0 ->> 'campo' = 'euros' and c.by_name = 'Persona Inventada') then raise exception 'PRUEBA 12'; end if;
  -- El mismo papel otra vez, en dólares: es repetida aunque la de Sumied ya esté en euros.
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  if (select nivel from public.supplier_invoice_repetida('7a0c2000-0000-4000-8000-0000000000a0', '7a0c2000-0000-4000-8000-000000000001', null, 'D-1', '2026-12-05', 20)) is distinct from 'repetida' then raise exception 'PRUEBA 13: entraría dos veces.'; end if;
  if (select nivel from public.supplier_invoice_repetida('7a0c2000-0000-4000-8000-0000000000a0', '7a0c2000-0000-4000-8000-000000000001', null, 'D-1', '2026-12-05', 18.59)) is distinct from 'repetida' then raise exception 'PRUEBA 14'; end if;
  if exists (select 1 from public.supplier_invoice_repetida('7a0c2000-0000-4000-8000-0000000000a0', '7a0c2000-0000-4000-8000-000000000001', null, 'D-1', '2026-12-06', 21)) then raise exception 'PRUEBA 15'; end if;
  -- Releída después, los euros que dijo una persona se quedan.
  update public.supplier_invoice set reading = jsonb_set(reading, '{factura,moneda}', '"GBP"') where id = usd;
  if (select original_currency || (euros_set_at is not null) from public.supplier_invoice where id = usd) <> 'USDtrue' then raise exception 'PRUEBA 16'; end if;

  -- Dos tipos de IVA: suma el total al céntimo.
  dos := pg_temp.pon('D-2', 'GBP', '[{"p":21,"b":33.33,"c":7.00},{"p":10,"b":66.67,"c":6.67}]', 113.67);
  perform public._conta_recibida_en_euros(dos, 131.01, null);
  select count(*) into n from public.supplier_invoice v where v.id = dos and v.grand_total = 131.01 and v.tax_base_total + v.tax_total = 131.01
     and (select sum(x.base) from public.supplier_invoice_tax x where x.supplier_invoice_id = v.id) = v.tax_base_total and (select sum(x.vat_amount) from public.supplier_invoice_tax x where x.supplier_invoice_id = v.id) = v.tax_total
     and not exists (select 1 from public.supplier_invoice_tax x where x.supplier_invoice_id = v.id and abs(round(x.base * x.vat_pct / 100, 2) - x.vat_amount) > 0.02);
  if n <> 1 then raise exception 'PRUEBA 17: %', pg_temp.suma(dos); end if;
  -- La cuota que declara quien compra no va en el total, ni antes ni después.
  isp := pg_temp.pon('D-3', 'USD', '[{"p":21,"b":100,"c":21}]', 100);
  perform public._conta_recibida_en_euros(isp, 92.5, null);
  if pg_temp.suma(isp) not like '92.5% 92.5% 19.43 | 21.00:92.50+19.43' then raise exception 'PRUEBA 18: %', pg_temp.suma(isp); end if;
  -- Un abono sigue siendo un abono, aunque se escriba en positivo; y con retención, también suma.
  abo := pg_temp.pon('D-4', 'USD', '[{"p":0,"b":-40,"c":0}]', -40);
  perform public._conta_recibida_en_euros(abo, 37.11, null);
  if pg_temp.suma(abo) not like '-37.11 -37.11 0.00 |%' then raise exception 'PRUEBA 19: %', pg_temp.suma(abo); end if;
  ret := pg_temp.pon('D-5', 'USD', '[{"p":21,"b":100,"c":21}]', 106, 15);
  perform public._conta_recibida_en_euros(ret, 97.77, null);
  if (select grand_total - (tax_base_total + tax_total - withholding_amount) from public.supplier_invoice where id = ret) <> 0 then raise exception 'PRUEBA 20: %', pg_temp.suma(ret); end if;
  -- Lo que no se puede: sin importe, sin que sume el papel, o ya apartada.
  if pg_temp.falla(format('select public._conta_recibida_en_euros(%L, 0, null)', isp)) not like 'Pon lo que se cargó%' then raise exception 'PRUEBA 21'; end if;
  sin := pg_temp.pon('D-6', 'USD', '[{"p":21,"b":100,"c":21}]', 150);
  if pg_temp.falla(format('select public._conta_recibida_en_euros(%L, 90, null)', sin)) not like 'Sus bases y su IVA no suman%' then raise exception 'PRUEBA 22'; end if;
  -- Releída y son euros: deja de esperar.
  update public.supplier_invoice set reading = jsonb_set(reading, '{factura,moneda}', 'null') where id = sin;
  if public._conta_otra_moneda(sin) is not null then raise exception 'PRUEBA 23'; end if;
  -- La de fuera de la UE no se marca sola la primera vez.
  if exists (select 1 from public.supplier_invoice where account_id = '7a0c2000-0000-4000-8000-0000000000a0' and vat_operation is not null) then raise exception 'PRUEBA 24'; end if;
end $$;

-- Con una persona: la suya sí, la de otra cuenta no.
do $$
declare v uuid := pg_temp.pon('D-7', 'USD', '[{"p":0,"b":50,"c":0}]', 50); t text; j jsonb;
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"7a0c2000-0000-4000-8000-0000000000ff"}', true);
  set local role authenticated;
  t := pg_temp.falla(format('select public.conta_recibida_en_euros(%L, 44, null)', v));
  if t <> 'Esa factura no es de tu cuenta.' then raise exception 'PRUEBA 25: %', t; end if;
  if has_function_privilege('anon', 'public.conta_recibida_en_euros(uuid, numeric, text)', 'execute') or has_function_privilege('authenticated', 'public._conta_recibida_en_euros(uuid, numeric, text)', 'execute') then raise exception 'PRUEBA 26'; end if;
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"7a0c2000-0000-4000-8000-0000000000f0"}', true);
  if public.belongs_to_account('7a0c2000-0000-4000-8000-0000000000a0') then
    j := public.conta_factura_espera(v);
    if j -> 'moneda' ->> 'codigo' is distinct from 'USD' or (j -> 'moneda' ->> 'total')::numeric <> 50 then raise exception 'PRUEBA 27: %', j; end if;
    j := public.conta_iva_dudoso_de('7a0c2000-0000-4000-8000-0000000000b0', array[v]);
    if j ->> v::text not like 'Está en dólares%' then raise exception 'PRUEBA 28: %', j; end if;
    perform public.conta_recibida_en_euros(v, 44, 'Persona Inventada');
    if public.conta_factura_espera(v) -> 'moneda' <> 'null'::jsonb then raise exception 'PRUEBA 29'; end if;
    j := public.conta_factura_para_revisar(v) -> 'moneda';
    if j ->> 'codigo' <> 'USD' or j ->> 'euros_por' <> 'Persona Inventada' or (j ->> 'total')::numeric <> 50 then raise exception 'PRUEBA 30: %', j; end if;
  else
    raise exception 'PRUEBA MON1: la persona inventada no entra en su cuenta: la prueba no prueba nada.';
  end if;
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;

-- La vuelta atrás, y todo como estaba.
set constraints all immediate;
delete from public.supplier_invoice where account_id = :A;
set constraints all immediate;
\i supabase/vuelta-atras/20261229T0110_4tkmw3_mon1_openai_qbo.down.sql
\i supabase/vuelta-atras/20261229T0100_4tkmw3_mon1_otra_moneda.down.sql
do $$ declare n int; begin
  select count(*) into n from _antes a where (a.h is not null and a.h is distinct from md5(pg_get_functiondef(a.f::regprocedure))) or pg_get_functiondef(a.f::regprocedure) like '%MON1%';
  if n > 0 or (select count(*) from _antes) <> 6 then raise exception 'PRUEBA 31: % función(es) no han vuelto a como estaban.', n; end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'supplier_invoice' and column_name in ('original_currency', 'euros_set_at')) then raise exception 'PRUEBA 32'; end if;
  raise notice 'MON1: 32 comprobaciones bien.';
end $$;
rollback;

-- supabase/staging/sql/20261230_nqf35m_cuatro_del_despacho_prueba.sql
--
-- La 20261230T1820: (a) la factura del despacho con suplidos se apunta sola, con el suplido en la cuenta de suplidos, y con dudas no; (b) su abono en un autónomo, solo si la
-- factura que corrige está en los libros, y en su grupo; (c) el PDF de una traída cuyo PDF de Cegid no vale; (d) la vuelta atrás. Todo inventado, en ROLLBACK.
-- sin usuario: son funciones solo del servicio (las llama el cron), sin permiso para la app.
begin;
-- En una base a la que aún no han llegado las de antes, primero ellas (en este mismo rollback).
select to_regprocedure('public.conta_facturas_sin_pdf(integer)') is null as falta \gset
\if :falta
\i supabase/migrations/20261223T1240_i2azfe_pdf_que_falta.sql
\endif
select pg_get_functiondef('public.conta_facturas_sin_pdf(integer)'::regprocedure) not like '%pdf_por_rehacer%' as falta \gset
\if :falta
\i supabase/migrations/20261229T1500_lfbg0u_pdf_de_lo_emitido_del_mes.sql
\endif
\i supabase/migrations/20261230T1820_nqf35m_cuatro_del_despacho.sql
alter table public.customer_invoice disable trigger user;
alter table public.customer_invoice_line disable trigger user;
do $$
declare
  a uuid := gen_random_uuid(); em uuid := gen_random_uuid(); em_party uuid := gen_random_uuid(); otra_party uuid := gen_random_uuid(); c uuid[] := '{}'; p uuid[] := '{}'; f uuid[] := '{}'; k int; q int; v uuid; e text; r jsonb; j uuid; x text;
  n constant int := 7; v_iva uuid := (select id from public.tax_rate where code = 'iva_general' and is_system); v_irpf uuid := (select id from public.withholding_rate where code = 'profesional' and filed_in = '111' order by account_id nulls first limit 1);
  -- 1, con sus suplidos y su cuenta · 2, sin cuenta de suplidos · 3, con retención y suplidos · 4, sus suplidos no suman · 5, dos cuentas de suplidos · 6, en la 521 · 7, sin suplidos, como siempre
  base_ constant numeric[] := array[100, 100, 100, 100, 100, 100, 100]; ret constant numeric[] := array[0, 0, 15, 0, 0, 0, 0]; sup constant numeric[] := array[34.26, 10, 10, 10, 10, 10, 0];
  quiere constant text[] := array['si', 'Lleva suplidos y la empresa no tiene%', '%suplidos con retención%', 'Va sin IVA%', 'Lleva suplidos y la empresa no tiene%', 'si', 'si'];
  cta text; n_lin int; au uuid := gen_random_uuid(); s uuid; g uuid := gen_random_uuid(); ab uuid := gen_random_uuid(); r_f uuid := gen_random_uuid(); r_ab uuid := gen_random_uuid(); act uuid; t uuid := gen_random_uuid(); x2 record;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'cuatro-' || left(a::text, 8));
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
    if true then insert into public.conta_erp10_traida_sola (company_id, account_id, encendida, ultima_bien_en) values (v, a, true, now()); end if;
    insert into public.customer_invoice (id, account_id, company_id, party_id, status, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, withholding_amount, withholding_rate_id, total, pdf_path, pdf_sha256, pdf_bytes, updated_at, doc_type, corrects_id, correction_kind, suplidos)
    values (f[k], a, em, p[k], 'emitida', '1', 2026, 9100 + k, '2026/1/' || (9100 + k), case when k = 10 then date '2026-09-20' else date '2026-12-04' end, jsonb_build_object('nombre', 'Sociedad Inventada ' || k, 'nif', 'B000001' || lpad(k::text, 2, '0')),
            base_[k], base_[k] * 0.21, ret[k], case when ret[k] <> 0 then v_irpf end, base_[k] * 1.21 - ret[k] + case when k = 4 then 9 else sup[k] end, a || '/ventas/x' || k || '.pdf', repeat(md5(k::text), 2), 10, now() - interval '1 hour', case when base_[k] < 0 then 'rectificativa' else 'factura' end, case when base_[k] < 0 then f[1] end, case when base_[k] < 0 then 'importes' end, nullif(sup[k], 0));
    insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, tax_rate_id, tax_pct, revenue_account_id, amount, tax_amount)
    values (a, em, f[k], 1, 'Gestoría inventada', 1, base_[k], v_iva, 21, (select id from public.company_account limit 1), base_[k], base_[k] * 0.21);
    -- Su cuenta de suplidos: la 1, una; la 5, dos; la 6, en la 521.
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, status)
    select a, v, 'pymes', q1.c, left(q1.c, 3), q1.nom, 'own', 'manual', 'activa' from (values ('55500001', 'SUPLIDOS'), ('55500002', 'Suplido de otro'), ('52100009', 'Suplidos inventados')) q1(c, nom) where (k in (1, 3, 4) and q1.c = '55500001' or k = 5 and q1.c ~ '^555' or k = 6 and q1.c ~ '^521')
       and not exists (select 1 from public.company_account y where y.company_id = v and y.code = q1.c);
    e := public.conta_emitida_a_cliente_apuntar(f[k], v, a || '/del-despacho/' || v || '/' || f[k] || '.pdf', 10);
    if e <> 'nueva' then raise exception 'CUATRO · 0: la % no ha entrado (%)', k, e; end if;
  end loop;
  set constraints all immediate;
  -- a · Los suplidos.
  r := public.conta_del_despacho_apuntar_todas(200);
  for k in 1..n loop
    select u.estado, u.porque into e, x from public.supplier_invoice_auto u join public.supplier_invoice s1 on s1.id = u.invoice_id where s1.company_id = c[k];
    if (quiere[k] = 'si' and e is distinct from 'apuntada') or (quiere[k] <> 'si' and (e is distinct from 'no' or x not like quiere[k])) then raise exception 'CUATRO · a: la % sale % · %', k, e, x; end if;
  end loop;
  for x2 in select * from (values (1, '55500001', 34.26, 155.26, 4), (6, '52100009', 10, 131, 4), (7, null, 0, 121, 3)) t1(k, cta, sup, total, lineas) loop
    select count(*) into n_lin from public.journal_line l join public.journal_entry g1 on g1.id = l.entry_id where g1.company_id = c[x2.k] and g1.source_type = 'supplier_invoice';
    if n_lin <> x2.lineas or (select count(*) from public.journal_entry g1 where g1.company_id = c[x2.k] and g1.source_type = 'supplier_invoice' and g1.status = 'validado'
          and (select sum(l.credit) from public.journal_line l join public.company_account y on y.id = l.company_account_id where l.entry_id = g1.id and y.code ~ '^41') = x2.total
          and (select sum(l.debit) from public.journal_line l join public.company_account y on y.id = l.company_account_id where l.entry_id = g1.id and y.code ~ '^62') = 100
          and (select sum(l.debit) from public.journal_line l join public.company_account y on y.id = l.company_account_id where l.entry_id = g1.id and y.code ~ '^472') = 21
          and coalesce((select sum(l.debit) from public.journal_line l join public.company_account y on y.id = l.company_account_id where l.entry_id = g1.id and y.code = x2.cta), 0) = x2.sup) <> 1 then
      raise exception 'CUATRO · a: el asiento de la % no es el que toca', x2.k; end if;
    if (select count(*) from public.vat_book_entry b where b.company_id = c[x2.k]) > 1 then raise exception 'CUATRO · a: la % lleva el suplido al libro de IVA', x2.k; end if;
  end loop;
  r := public.conta_del_despacho_apuntar_todas(200);
  if (select count(*) from public.journal_entry g1 where g1.company_id = any (c) and g1.source_type = 'supplier_invoice') <> 3 then raise exception 'CUATRO · a: la segunda pasada repite: %', r; end if;

  -- a1 · Con el suplido llevado al gasto, su asiento sigue descuadrado: no se valida a mano.
  r := public._journal_entry_proponer(c[2], jsonb_build_object('series', 2, 'fecha', '2026-12-04', 'concepto', 'Suplido al gasto', 'source_type', 'supplier_invoice', 'source_id', (select s1.id from public.supplier_invoice s1 where s1.company_id = c[2]), 'confianza', 'seguro', 'porque', 'inventado'),
    jsonb_build_array(jsonb_build_object('cuenta', '62300000', 'debe', 110, 'haber', 0, 'comun', true), jsonb_build_object('cuenta', '47200021', 'debe', 21, 'haber', 0, 'comun', true, 'iva', jsonb_build_object('tipo_id', v_iva, 'base', 100, 'libro', 'received', 'deducible', 'yes')),
      jsonb_build_object('cuenta', '41000002', 'debe', 0, 'haber', 131, 'comun', true, 'tercero_id', em_party)), null, 'Prueba', null);
  if not exists (select 1 from public.conta_recibida_motivos((select s1.id from public.supplier_invoice s1 where s1.company_id = c[2]), (r->>'id')::uuid) m where m.codigo = 'no_suma') then raise exception 'CUATRO · a1: con el suplido al gasto no dice que no suma'; end if;

  -- a2 · La traída de Cegid no trae sus suplidos aparte: salen de su asiento en el despacho.
  if public._conta_del_despacho_segura((select s1.id from public.supplier_invoice s1 where s1.company_id = c[4]))->>'motivo' !~ '^Va sin IVA' then raise exception 'CUATRO · a2: no suma y pasa'; end if;
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) select a, em, '2026', '2026-01-01', '2026-12-31' where not exists (select 1 from public.fiscal_year y where y.company_id = em and '2026-12-01' between y.starts_on and y.ends_on);
  foreach cta in array array['43000001', '55500000', '70500000'] loop
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, status)
    select a, em, 'pymes', cta, case when cta ~ '^43' then '4300' else left(cta, 3) end, 'Cuenta inventada ' || cta, 'own', 'manual', 'activa' where not exists (select 1 from public.company_account y where y.company_id = em and y.code = cta);
  end loop;
  r := public._journal_entry_proponer(em, jsonb_build_object('series', 1, 'fecha', '2026-12-04', 'concepto', 'Emitida inventada', 'source_type', 'manual', 'confianza', 'seguro', 'porque', 'inventado'),
    '[{"cuenta":"43000001","debe":130,"haber":0,"comun":true},{"cuenta":"70500000","debe":0,"haber":121,"comun":true},{"cuenta":"55500000","debe":0,"haber":9,"comun":true}]'::jsonb, null, 'Prueba', null);
  update public.customer_invoice set suplidos = null, origin = 'traida', entry_id = (r->>'id')::uuid where id = f[4];
  r := public._conta_del_despacho_segura((select s1.id from public.supplier_invoice s1 where s1.company_id = c[4]));
  if not (r->>'seguro')::boolean or (r->>'suplidos')::numeric <> 9 or r->>'sup_cta' <> '55500001' then raise exception 'CUATRO · a2: la traída con suplidos da %', r; end if;
  update public.customer_invoice set origin = 'a_mano' where id = f[4];
  if (public._conta_del_despacho_segura((select s1.id from public.supplier_invoice s1 where s1.company_id = c[4]))->>'seguro')::boolean then raise exception 'CUATRO · a2: la hecha en Sumied sin suplidos y que no suma pasa'; end if;

  -- b · El abono del despacho en un autónomo.
  insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial, casilla_130) values ('gastos', '01', 'CONSUMOS', '01', '02'), ('gastos', '18', 'OTROS SERVICIOS', '18', '02') on conflict do nothing;
  insert into public.company (id, account_id, legal_name, tax_id) values (au, a, 'Inventada Prueba', 'B00000301');
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (au, a, 'directa_simplificada');
  select s1.supplier_id into s from public.supplier_invoice s1 where s1.company_id = c[1];
  insert into public.customer_invoice (id, account_id, company_id, party_id, series_code, fiscal_year, number, number_text, issue_date, status, doc_type, base, tax, total, corrects_id, correction_kind)
  values (g, a, em, p[1], '1', 2026, 9300, '2026/1/9300', '2026-08-25', 'emitida', 'factura', 40, 8.4, 48.4, null, null), (ab, a, em, p[1], '2', 2026, 9301, '2026/2/9301', '2026-12-10', 'emitida', 'rectificativa', -40, -8.4, -48.4, g, 'importes');
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence, corrects_invoice_id)
  values (r_f, a, au, s, 'invoice', '2026/1/9300', '2026-08-25', 'aprobada', 'ocr', 40, 8.4, 48.4, 'seguro', null), (r_ab, a, au, s, 'credit_note', '2026/2/9301', '2026-12-10', 'en_revision', 'ocr', -40, -8.4, -48.4, 'seguro', r_f);
  -- … con otra suya más reciente, en otro grupo.
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence)
  values (t, a, au, s, 'invoice', '2026/1/9299', '2026-11-25', 'aprobada', 'ocr', 70, 14.7, 84.7, 'seguro');
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero) values (a, au, 'recibida', t, '01', 2);
  insert into public.conta_emitida_a_cliente (emitida_id, recibida_id, account_id, company_id, estado) values (ab, r_ab, a, au, 'nueva');
  if public._conta_estimacion_recibida_segura(r_ab)->>'motivo' !~ '^Es un abono' then raise exception 'CUATRO · b: sin su factura en los libros pasa'; end if;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero) values (a, au, 'recibida', r_f, '18', 1);
  r := public._conta_estimacion_recibida_segura(r_ab);
  if not (r->>'segura')::boolean or r->>'grupo' <> '18' then raise exception 'CUATRO · b: el abono da %', r; end if;
  -- … el IVA de la original, sin deducir; repartida en dos grupos; u otro abono suyo que ya la cubre: una persona.
  update public.supplier_invoice set vat_non_deductible = true where id = r_f;
  if (public._conta_estimacion_recibida_segura(r_ab)->>'segura')::boolean then raise exception 'CUATRO · b: la original no se deducía el IVA y pasa'; end if;
  update public.supplier_invoice set vat_non_deductible = false where id = r_f;
  insert into public.conta_estimacion_linea (account_id, company_id, grupo_id, posicion, grupo, base) select a, au, g1.id, 99, '01', 20 from public.conta_estimacion_grupo g1 where g1.documento_id = r_f;
  if (public._conta_estimacion_recibida_segura(r_ab)->>'segura')::boolean then raise exception 'CUATRO · b: la original va en dos grupos y pasa'; end if;
  delete from public.conta_estimacion_linea where company_id = au and posicion = 99;
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence, corrects_invoice_id)
  values (gen_random_uuid(), a, au, s, 'credit_note', '2026/2/9290', '2026-09-10', 'aprobada', 'ocr', -10, -2.1, -12.1, 'seguro', r_f);
  if (public._conta_estimacion_recibida_segura(r_ab)->>'segura')::boolean then raise exception 'CUATRO · b: con otro abono pasa de la original y pasa'; end if;
  delete from public.supplier_invoice where company_id = au and invoice_number = '2026/2/9290';
  for x2 in select * from (values ('sin decir a cuál corrige', 'corrects_invoice_id = null'), ('de otro importe', 'grand_total = -48.39'), ('en positivo', 'grand_total = 48.4, tax_base_total = 40, tax_total = 8.4')) t1(que, cambio) loop
    begin
      execute 'update public.supplier_invoice set ' || x2.cambio || ' where id = $1' using r_ab;
      if (public._conta_estimacion_recibida_segura(r_ab)->>'segura')::boolean then raise exception 'CUATRO · b: % y pasa', x2.que; end if;
      raise exception using errcode = 'ZZ999';
    exception when sqlstate 'ZZ999' then null; end;
  end loop;
  -- … ni si ya está en Cegid, sin entrar.
  insert into public.conta_erp10_traida_libros_doc (account_id, company_id, tipo, clave, numero, estado, factura, tercero, importe, fecha) values (a, au, 'recibida', 'cuatro', '1', 'espera', 'S/N', 'DESPACHO', 48.4, '2026-12-12');
  if (public._conta_estimacion_recibida_segura(r_ab)->>'segura')::boolean then raise exception 'CUATRO · b: puede estar en Cegid y pasa'; end if;
  update public.conta_erp10_traida_libros_doc set factura = '9301', fecha = '2026-10-20' where company_id = au;
  if (public._conta_estimacion_recibida_segura(r_ab)->>'segura')::boolean then raise exception 'CUATRO · b: puede estar en Cegid con el número corto y pasa'; end if;
  delete from public.conta_erp10_traida_libros_doc where company_id = au;
  -- … y se guarda de verdad.
  insert into public.company_purchase_setting (company_id, account_id, receives_goods, post_safe_invoices) values (au, a, false, true) on conflict (company_id) do update set post_safe_invoices = true;
  r := public._conta_estimacion_recibidas_solas(au);
  if (select g1.grupo from public.conta_estimacion_grupo g1 where g1.documento_id = r_ab) is distinct from '18' or (select status from public.supplier_invoice where id = r_ab) <> 'aprobada' then raise exception 'CUATRO · b: no se guarda: %', r; end if;

  -- c · El PDF de la traída cuyo PDF de Cegid está a nombre de otro.
  t := gen_random_uuid();
  insert into public.customer_invoice (id, account_id, company_id, party_id, status, origin, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, total)
  values (t, a, em, p[1], 'emitida', 'traida', '1', 2026, 9400, '2026/1/9400', '2026-10-20', '{"nombre":"Sociedad Inventada 1","nif":"B00000101"}', 50, 10.5, 60.5);
  insert into public.conta_emitida_erp10_pdf (invoice_id, account_id, company_id, estado) values (t, a, em, 'no_es');
  if exists (select 1 from public.conta_facturas_sin_pdf(20) q1 where q1.id = t) then raise exception 'CUATRO · c: sin decir con qué, sale'; end if;
  update public.conta_emitida_erp10_pdf set con_modelo = '{"cliente":{"calle":"Calle Inventada 1","cp":"28001","ciudad":"Madrid","nif":"X"},"tipo":21,"lineas":[{"concepto":"Certificado inventado","cantidad":1,"precio":50,"descuento":0,"tipo":21,"importe":50}]}' where invoice_id = t;
  select q1.factura into r from public.conta_facturas_sin_pdf(20) q1 where q1.id = t;
  if r is null or r->'cliente'->>'calle' <> 'Calle Inventada 1' or r->'cliente'->>'nif' <> 'B00000101' or (r->>'total')::numeric <> 60.5 or r->'lineas'->0->>'concepto' <> 'Certificado inventado' or (r->'tipos'->0->>'iva')::numeric <> 10.5 then raise exception 'CUATRO · c: sale %', r; end if;
  update public.conta_emitida_erp10_pdf set con_modelo = jsonb_set(con_modelo, '{lineas,0,importe}', '49') where invoice_id = t;
  if exists (select 1 from public.conta_facturas_sin_pdf(20) q1 where q1.id = t) then raise exception 'CUATRO · c: sus líneas no suman y sale'; end if;
  update public.conta_emitida_erp10_pdf set con_modelo = jsonb_set(con_modelo, '{lineas,0,importe}', '50') where invoice_id = t;
  update public.customer_invoice set pdf_path = 'x', pdf_sha256 = repeat('a', 64) where id = t;
  if exists (select 1 from public.conta_facturas_sin_pdf(20) q1 where q1.id = t) then raise exception 'CUATRO · c: ya tiene PDF y sale'; end if;
  if exists (select 1 from unnest(array['public._conta_del_despacho_segura(uuid)', 'public._conta_del_despacho_apuntar(uuid)', 'public._conta_estimacion_recibida_segura(uuid)', 'public.conta_facturas_sin_pdf(integer)']) g1
              where has_function_privilege('authenticated', g1, 'execute') or has_function_privilege('anon', g1, 'execute')) then raise exception 'CUATRO · d: la app llega'; end if;
end $$;
\i supabase/vuelta-atras/20261230T1820_nqf35m_cuatro_del_despacho.down.sql
do $$ begin
  if pg_get_functiondef('public._conta_del_despacho_segura(uuid)'::regprocedure) like '%v_sup_cta%' or pg_get_functiondef('public._conta_del_despacho_apuntar(uuid)'::regprocedure) like '%sup_cta%'
     or pg_get_functiondef('public.conta_recibida_motivos(uuid,uuid)'::regprocedure) like '%lo que falta son sus suplidos%' or pg_get_functiondef('public._conta_estimacion_recibida_segura(uuid)'::regprocedure) like '%hh.id = v_corrige%' or pg_get_functiondef('public.conta_facturas_sin_pdf(integer)'::regprocedure) like '%con_modelo%' then
    raise exception 'CUATRO · d: la vuelta atrás deja algo.'; end if;
  raise notice 'PRUEBA cuatro del despacho: bien.';
end $$;
rollback;

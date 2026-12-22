-- supabase/staging/sql/20261223_i2azfe_siete_de_cegid_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T1230 (QBO · las 7 facturas que solo estaban en la facturación de Cegid) y de su vuelta atrás, con \i
-- dentro de la transacción y ROLLBACK: staging no cambia. La 1230 solo actúa en la empresa de QBO; aquí, DENTRO de la transacción, se crean
-- la cuenta y la empresa con esos ids y, en ellas, clientes, conceptos y NIF INVENTADOS (T11), con los importes y las fechas medidos.
-- Los caminos:
--   1. Sin la empresa de QBO, no hace nada.
--   2. Las guardas: PARA sin tocar nada con otro importe en Cegid, un número ya usado, una retenida de ERP10, un NIF distinto, un cobro ya enlazado y la cadena rota.
--   3. Lo que deja: 7 emitidas con su número y su fecha, el asiento, el libro (F1 y R4, la exenta como E1), los 6 cobros enlazados, las
--      cuentas a cero, los contadores quietos, las series 4 y 5 hacia ERP10 y las dos cadenas (asientos y facturas), bien.
--   3b. La 20261223T1240 (el PDF que falta): qué facturas coge, con qué, y su vuelta atrás.
--   4. Otra vez: PARA.
--   5. La vuelta atrás: PARA si una ya salió a ERP10 y si hay otra emitida después; y, si no, con un asiento validado después, todo como estaba.
--
-- sin usuario: es un cambio de datos que se aplica una vez con la tanda.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA i2azfe-7: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 1 · Sin la empresa de QBO, nada.
\i supabase/migrations/20261223T1230_i2azfe_siete_de_cegid.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_i2azfe_siete) or exists (select 1 from public.customer_invoice where number_text in ('2026/1/2745', '2026/2/37', '2026/4/12')) then
    raise exception 'PRUEBA i2azfe-7 · 1: sin la empresa de QBO ha tocado algo.';
  end if;
  raise notice 'PRUEBA i2azfe-7 · 1: sin la empresa de QBO, nada.';
end $$;

-- 0 · Preparar.
set local session_replication_role = replica;
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_y uuid := gen_random_uuid(); v_run uuid := gen_random_uuid(); v_iva uuid; v_ex uuid; r record; v_c uuid; v_prev text; v_seq int := 0; v_firma uuid := gen_random_uuid();
begin
  select id into v_iva from public.tax_rate where code = 'iva_general' and is_system and rate = 21 and valid_to is null;
  select id into v_ex from public.tax_rate where is_system and treatment = 'exempt' and rate = 0 and valid_to is null order by (code like '%exent%') desc, id limit 1;
  insert into public.accounts (id, name, slug) values (v_acc, 'Gestoría de Prueba i2azfe', 'prueba-i2azfe-' || left(md5(random()::text), 6));
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Gestoría de Prueba i2azfe', 'Gestoría i2azfe', '00000000T');
  insert into auth.users (id, email) values (v_firma, 'prueba-i2azfe@example.com');
  insert into public.user_profiles (user_id, account_id, role, active, display_name) values (v_firma, v_acc, 'admin', true, 'Persona de Prueba');
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, origin) values (v_y, v_acc, v_e, '2026', '2026-01-01', '2026-12-31', 'open', 'folvy');
  insert into public.import_run (id, account_id, company_id, program, kind, status, finished_at) values (v_run, v_acc, v_e, 'erp10', 'carga', 'dada_por_buena', now());
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source) values
    (v_acc, v_e, 'pymes', '70500000', '705', 'Prestaciones de servicios', 'own', 'manual'), (v_acc, v_e, 'pymes', '70500002', '705', 'Prestaciones exentas', 'own', 'manual'),
    (v_acc, v_e, 'pymes', '47700021', '477', 'IVA repercutido 21 %', 'own', 'manual'), (v_acc, v_e, 'pymes', '57200000', '572', 'Banco de prueba', 'own', 'manual');
  insert into public.invoice_series (account_id, company_id, code, name, digits, formato, doc_type, starts_at, reset_yearly)
  select v_acc, v_e, s, 'Serie ' || s, 6, '{año}/{serie}/{número}', 'invoice', 1, true from unnest(array['1', '2', '4']) s;
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number) values (v_e, v_acc, '1', 2026, 3140), (v_e, v_acc, '2', 2026, 39), (v_e, v_acc, '4', 2026, 12);
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por, series_erp10, facturas_al_emitir)
  values (v_e, v_acc, false, '9999', 8, '2026-11-01', v_firma, '{"asientos": "3", "emitidas": {"3": "1"}}', true);

  for r in select * from (values
      ('98031ef0-a398-4221-a4ad-e0e6ebae7bf9'::uuid, 1262, false), ('e4b4dbcf-576d-449e-bee1-a2dac2835435', 159, true), ('944a5e29-d52d-4685-b0a4-983d3091b9ee', 1263, false),
      ('a31db703-9467-4e93-8872-e5267cca7077', 341, true), ('4c2e25d9-8e5a-49d6-b023-628e7da6ff07', 718, true), ('2826bd31-200f-40bc-b109-b131b42e8099', 447, true)) t(p, cod, enlazada) loop
    insert into public.party (id, account_id, name, tax_id) values (r.p, v_acc, 'Cliente Inventado ' || r.cod, lpad(r.cod::text, 8, '0') || 'X');
    v_c := gen_random_uuid();
    insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values (v_c, v_acc, v_e, 'pymes', (43000000 + r.cod)::text, '430', 'Cliente Inventado ' || r.cod, 'own', 'manual');
    if r.enlazada then insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (v_acc, v_e, v_c, 'customer', r.p::text, 'principal', 'manual'); end if;
  end loop;

  -- La copia de la facturación de Cegid.
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, nombre_fiscal, nif, fecha_cegid, base, iva, retencion, total, lineas)
  select v_e, v_acc, 2026, s, n, cli, 'Cliente Inventado ' || cli, lpad(cli::text, 8, '0') || 'x ', d, b, i, 0, b + i,
         case when n = 2746 then '[{"tituloConcepto":"Servicio inventado A","importe":80},{"tituloConcepto":"Servicio inventado B","importe":160},{"tituloConcepto":"Servicio inventado C","importe":1.65},{"tituloConcepto":"Servicio inventado D","importe":82.65},{"tituloConcepto":"Servicio inventado E","importe":120}]'::jsonb
              else jsonb_build_array(jsonb_build_object('tituloConcepto', 'Servicio inventado ' || n, 'importe', b)) end
    from (values ('1', 2745, 1262, 20261117, 900, 189), ('1', 2746, 159, 20261117, 444.3, 93.3), ('1', 2747, 1263, 20261117, 40, 8.4), ('1', 2748, 1263, 20261117, 50, 10.5), ('1', 2749, 341, 20261117, 40, 8.4),
                 ('4', 12, 718, 20261127, 244.38, 0), ('2', 37, 447, 20261210, -40, -8.4)) t(s, n, cli, d, b, i);

  -- Los asientos: uno exento de antes (de ahí sale el tipo), el de la 2026/1/2242 y los seis cobros.
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status, validated_at, validated_by_name, chain_seq, hash) values
    ('a2f70000-0000-4000-8000-000000000001', v_acc, v_e, v_y, 3, 1, '2026-03-01', 'Venta exenta de antes', 'manual', 'validado', now(), 'Prueba', 1, 'x'),
    ('1732c4e9-3eaa-4469-b839-521cd32cc907', v_acc, v_e, v_y, 3, 2, '2026-08-25', '2026/1/2242-Cliente Inventado 447', 'manual', 'validado', now(), 'Prueba', 2, 'x');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, tax_rate_id, tax_base, vat_book)
  select v_acc, v_e, x.e::uuid, x.p, (select id from public.company_account where company_id = v_e and code = x.c), x.d, x.h, x.t, x.b, x.l
    from (values ('a2f70000-0000-4000-8000-000000000001', 1, '43000718', 10, 0, null::uuid, null::numeric, null), ('a2f70000-0000-4000-8000-000000000001', 2, '70500002', 0, 10, v_ex, 10, 'issued'),
                 ('1732c4e9-3eaa-4469-b839-521cd32cc907', 1, '43000447', 48.4, 0, null, null, null), ('1732c4e9-3eaa-4469-b839-521cd32cc907', 2, '70500000', 0, 40, null, null, null),
                 ('1732c4e9-3eaa-4469-b839-521cd32cc907', 3, '47700021', 0, 8.4, v_iva, 40, 'issued')) x(e, p, c, d, h, t, b, l);
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, customer, base, tax, total, entry_id, issued_by_name, import_run_id, import_pending, issued_at)
  values ('fd50b138-455a-4b34-ae79-e039d503fe4a', v_acc, v_e, 'emitida', 'factura', 'traida', '20261', 2026, 2242, '2026/1/2242', '2026-08-25', '2826bd31-200f-40bc-b109-b131b42e8099', '{"nombre":"Cliente Inventado 447"}', 40, 8.4, 48.4,
          '1732c4e9-3eaa-4469-b839-521cd32cc907', 'ERP10 (traída)', v_run, 0, now() - interval '20 days');
  for r in select * from (values
      ('28311146-97bd-49b9-bd33-cf98754c9681'::uuid, '1/2745', date '2026-11-17', '43001262', 1089.00), ('7b602b2a-0c9a-4ae6-9da3-efa43e72b3ad', '1/2746', '2026-11-12', '43000159', 537.60),
      ('034bb904-a70e-4778-89a6-21b68f1f006f', '1/2747', '2026-11-11', '43001263', 48.40), ('a0edc3d7-763d-400b-81f7-02585fbb5840', '1/2748', '2026-11-12', '43001263', 60.50),
      ('010293c5-2715-42fe-903b-9a0ecd44e952', '1/2749', '2026-11-13', '43000341', 48.40), ('189eb5e4-b269-457f-ac13-5248ad50d9fa', '4/12', '2026-11-11', '43000718', 244.38)) t(e, num, d, c, i) loop
    v_seq := v_seq + 1;
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, source_id, status, validated_at, validated_by_name, chain_seq, hash)
    values (r.e, v_acc, v_e, v_y, 4, v_seq, r.d, 'Cobro de prueba', 'customer_payment', gen_random_uuid(), 'validado', now(), 'Prueba', 2 + v_seq, 'x');
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit) values
      (v_acc, v_e, r.e, 1, (select id from public.company_account where company_id = v_e and code = '57200000'), r.i, 0), (v_acc, v_e, r.e, 2, (select id from public.company_account where company_id = v_e and code = r.c), 0, r.i);
    insert into public.conta_erp10_cobro_asiento (company_id, account_id, clave, clase, fecha, importe, cuenta, concepto, entry_id)
    values (v_e, v_acc, 'antes:mov:' || r.e, 'factura_de_antes', r.d, r.i, r.c, '2026/' || r.num || '-sin nombre', r.e);
  end loop;
  update public.journal_line set created_at = now() - interval '1 day' where company_id = v_e;
  v_prev := null;
  for r in select e.id from public.journal_entry e where e.company_id = v_e order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
end $$;
set local session_replication_role = origin;

create function pg_temp.foto() returns text language sql as $f$
  select md5(concat_ws('|',
    (select string_agg(md5((to_jsonb(x) - 'updated_at')::text), '' order by x.id) from public.customer_invoice x where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(md5(to_jsonb(x)::text), '' order by x.id) from public.customer_invoice_line x where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(md5(to_jsonb(x)::text), '' order by x.id) from public.customer_invoice_event x where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(md5(to_jsonb(x)::text), '' order by x.id) from public.customer_invoice_payment x where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(md5((to_jsonb(x) - 'updated_at')::text), '' order by x.id) from public.journal_entry x where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(md5(to_jsonb(x)::text), '' order by x.id) from public.journal_line x where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(md5(to_jsonb(x)::text), '' order by x.id) from public.vat_book_entry x where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(md5(to_jsonb(x)::text), '' order by x.id) from public.company_account_link x where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(md5(to_jsonb(x)::text), '' order by x.series_code) from public.customer_invoice_counter x where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select md5(to_jsonb(x)::text) from public.conta_erp10_salida_empresa x where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')))
$f$;
create temp table _foto on commit drop as select pg_temp.foto() as h;

-- 2 · Las guardas. Cada una, en su punto de guardado: tiene que fallar y no dejar nada.
\set ON_ERROR_STOP 0
\set siete 'supabase/migrations/20261223T1230_i2azfe_siete_de_cegid.sql'
create temp table _g (caso text, estado text, texto text) on commit drop;

savepoint g;
update public.conta_cegid_factura set base = 901, total = 1090 where codigo = 2745 and company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
\i :siete
\set g1 :LAST_ERROR_MESSAGE
rollback to g;
insert into public.customer_invoice (account_id, company_id, status, series_code, fiscal_year, number, number_text, issue_date) values ('f4e8032d-510a-4e57-914c-4b67732d8655', '58e574ec-012a-4483-9f5b-3501cc023ba4', 'emitida', '20261', 2026, 2747, '2026/1/2747', '2026-11-17');
\i :siete
\set g2 :LAST_ERROR_MESSAGE
rollback to g;
update public.party set tax_id = '99999999X' where id = '4c2e25d9-8e5a-49d6-b023-628e7da6ff07';
\i :siete
\set g3 :LAST_ERROR_MESSAGE
rollback to g;
insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, entry_id) values ('f4e8032d-510a-4e57-914c-4b67732d8655', '58e574ec-012a-4483-9f5b-3501cc023ba4', 'fd50b138-455a-4b34-ae79-e039d503fe4a', '2026-11-13', 48.40, 'Banco', '010293c5-2715-42fe-903b-9a0ecd44e952');
\i :siete
\set g4 :LAST_ERROR_MESSAGE
rollback to g;
set local session_replication_role = replica;
update public.journal_entry set hash = 'rota' where id = '1732c4e9-3eaa-4469-b839-521cd32cc907';
set local session_replication_role = origin;
\i :siete
\set g5 :LAST_ERROR_MESSAGE
rollback to g;
insert into public.conta_erp10_traida_sola_doc (company_id, account_id, clave, fecha, numero, factura, estado) values ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'f4e8032d-510a-4e57-914c-4b67732d8655', 'prueba', '2026-11-17', '1/4999', '1/2748', 'retenido');
\i :siete
\set g6 :LAST_ERROR_MESSAGE
rollback to g;
\set ON_ERROR_STOP 1
insert into _g values ('retenida de ERP10', 'la 2026/1/2748 ya está en Sumied, viene de ERP10', :'g6'), ('importe', 'no está en la copia de Cegid', :'g1'), ('número', 'ya está en Sumied', :'g2'), ('NIF', 'NIF', :'g3'), ('cobro', 'el cobro de la 2026/1/2749', :'g4'), ('cadena', 'cadena de huellas no cuadra antes', :'g5');
do $$ declare r record; begin
  for r in select * from _g loop
    if position(r.estado in r.texto) = 0 then raise exception 'PRUEBA i2azfe-7 · 2: la guarda «%» no ha parado como debe: %', r.caso, r.texto; end if;
  end loop;
  if pg_temp.foto() <> (select h from _foto) then raise exception 'PRUEBA i2azfe-7 · 2: una guarda ha dejado algo cambiado.'; end if;
  raise notice 'PRUEBA i2azfe-7 · 2: las seis guardas paran.';
end $$;

-- 3 · La 1230.
\i :siete
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v jsonb;
begin
  if (select jsonb_object_agg(number_text, jsonb_build_array(issue_date, base, tax, total, doc_type, status)) from public.customer_invoice where company_id = v_e and origin = 'a_mano') <> '{
      "2026/1/2745": ["2026-11-17", 900.00, 189.00, 1089.00, "factura", "emitida"], "2026/1/2746": ["2026-11-17", 444.30, 93.30, 537.60, "factura", "emitida"],
      "2026/1/2747": ["2026-11-17", 40.00, 8.40, 48.40, "factura", "emitida"], "2026/1/2748": ["2026-11-17", 50.00, 10.50, 60.50, "factura", "emitida"],
      "2026/1/2749": ["2026-11-17", 40.00, 8.40, 48.40, "factura", "emitida"], "2026/4/12": ["2026-11-27", 244.38, 0, 244.38, "factura", "emitida"],
      "2026/2/37": ["2026-12-10", -40.00, -8.40, -48.40, "rectificativa", "emitida"]}'::jsonb then
    raise exception 'PRUEBA i2azfe-7 · 3: las facturas no son las siete: %', (select jsonb_agg(jsonb_build_array(number_text, issue_date, base, tax, total, doc_type, status)) from public.customer_invoice where company_id = v_e and origin = 'a_mano');
  end if;
  select jsonb_object_agg(i.number_text, jsonb_build_array(v.invoice_type, v.tax_base, v.tax_rate, v.tax_amount, v.exempt_cause, v.corrects_ref)) into v
    from public.vat_book_entry v join public.customer_invoice i on i.entry_id = v.entry_id where v.company_id = v_e and i.origin = 'a_mano' and v.book = 'issued';
  if v->'2026/1/2746' <> '["F1", 444.30, 21, 93.30, null, null]' or v->'2026/4/12' <> '["F1", 244.38, 0, 0, "E1", null]' or v->'2026/2/37' <> '["R4", -40, 21, -8.40, null, "2026/1/2242"]' then
    raise exception 'PRUEBA i2azfe-7 · 3: el libro no es el que debe: %', v;
  end if;
  if exists (select 1 from public.company_account a join public.journal_line l on l.company_account_id = a.id where a.company_id = v_e and a.code in ('43001262', '43001263', '43000159', '43000341') group by a.code having sum(l.debit - l.credit) <> 0)
     or (select sum(l.debit - l.credit) from public.company_account a join public.journal_line l on l.company_account_id = a.id where a.company_id = v_e and a.code = '43000447') <> 0
     or (select count(*) from public.customer_invoice_payment p join public.customer_invoice i on i.id = p.invoice_id and i.total = p.amount where p.company_id = v_e and p.entry_id is not null) <> 6 then
    raise exception 'PRUEBA i2azfe-7 · 3: las cuentas de los clientes o los cobros no quedan bien.';
  end if;
  if (select jsonb_object_agg(series_code, last_number) from public.customer_invoice_counter where company_id = v_e) <> '{"1": 3140, "2": 39, "4": 12}' then raise exception 'PRUEBA i2azfe-7 · 3: se ha movido un contador.'; end if;
  if (select series_erp10 from public.conta_erp10_salida_empresa where company_id = v_e) <> '{"asientos": "3", "emitidas": {"3": "1", "4": "1", "5": "1"}}' then raise exception 'PRUEBA i2azfe-7 · 3: las series de ERP10.'; end if;
  if public._conta_cadena_rota(v_e) <> 0 or (select count(*) from public.customer_invoice a join public.customer_invoice b on b.prev_hash = a.hash where a.company_id = v_e and b.company_id = v_e) <> 6 then
    raise exception 'PRUEBA i2azfe-7 · 3: una cadena de huellas no cuadra.';
  end if;
  if exists (select 1 from public.customer_invoice i where i.company_id = v_e and i.origin = 'a_mano' and (i.sent_at is not null or i.email_to is not null)) then raise exception 'PRUEBA i2azfe-7 · 3: algo figura como enviado.'; end if;
  raise notice 'PRUEBA i2azfe-7 · 3: las 7 con su asiento, su libro y sus cobros.';
end $$;
set constraints all immediate;
set constraints all deferred;

-- 3b · El PDF que falta (1240): las 7 lo esperan, con lo que pinta su PDF; ni las recién emitidas, ni las que ya lo tienen, ni las de una
-- empresa que no espera al PDF; y una sesión de persona no puede leerlo.
savepoint pdf;
\i supabase/migrations/20261223T1240_i2azfe_pdf_que_falta.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v jsonb;
begin
  update public.conta_erp10_salida_empresa set encendida = true where company_id = v_e;
  if exists (select 1 from public.conta_facturas_sin_pdf(20)) then raise exception 'PRUEBA i2azfe-7 · 3b: coge facturas de una empresa sin «Facturar el mes» o recién emitidas.'; end if;
  set local session_replication_role = replica;
  insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id) select company_id, account_id, '2026-08', '1', 447, id from public.customer_invoice where number_text = '2026/1/2242' and company_id = v_e;
  set local session_replication_role = origin;
  if exists (select 1 from public.conta_facturas_sin_pdf(20)) then raise exception 'PRUEBA i2azfe-7 · 3b: coge las recién emitidas (las hace el navegador).'; end if;
  set local session_replication_role = replica;
  update public.customer_invoice set issued_at = issued_at - interval '15 minutes', updated_at = now() - interval '15 minutes' where company_id = v_e and origin = 'a_mano';
  set local session_replication_role = origin;
  select jsonb_object_agg(factura->>'numero', factura) into v from public.conta_facturas_sin_pdf(20);
  if (select count(*) from jsonb_object_keys(v)) <> 7 or jsonb_array_length(v->'2026/1/2746'->'lineas') <> 5 or v->'2026/4/12'->>'porque' <> 'E1' or v->'2026/2/37'->'corrige'->>'numero' <> '2026/1/2242'
     or v->'2026/2/37'->'tipos'->0->>'iva' <> '-8.40' or jsonb_array_length(v->'2026/1/2747'->'cobros') <> 1 then
    raise exception 'PRUEBA i2azfe-7 · 3b: lo que pinta el PDF no es lo que debe: %', v;
  end if;
  perform set_config('prueba.pdf', v::text, true);
  if (select count(*) from public.conta_facturas_sin_pdf(3)) <> 3 then raise exception 'PRUEBA i2azfe-7 · 3b: el límite.'; end if;
  update public.customer_invoice set pdf_path = 'x' where company_id = v_e and number_text = '2026/1/2745';
  if (select count(*) from public.conta_facturas_sin_pdf(20)) <> 6 then raise exception 'PRUEBA i2azfe-7 · 3b: coge una que ya tiene su PDF.'; end if;
  update public.conta_erp10_salida_empresa set facturas_al_emitir = false where company_id = v_e;
  perform public.conta_facturas_sin_pdf_despertar(); -- nada que hacer: no llama a nadie
  if has_function_privilege('authenticated', 'public.conta_facturas_sin_pdf(integer)', 'execute') or has_function_privilege('anon', 'public.conta_facturas_sin_pdf_despertar()', 'execute') then
    raise exception 'PRUEBA i2azfe-7 · 3b: la puede llamar una persona.';
  end if;
  raise notice 'PRUEBA i2azfe-7 · 3b: el PDF que falta, bien.';
end $$;
\i supabase/vuelta-atras/20261223T1240_i2azfe_pdf_que_falta.down.sql
do $$ begin if to_regprocedure('public.conta_facturas_sin_pdf(integer)') is not null then raise exception 'PRUEBA i2azfe-7 · 3b: la vuelta atrás deja la función.'; end if; end $$;
rollback to pdf;

-- 4 y 5 · Otra vez, y la vuelta atrás.
\set ON_ERROR_STOP 0
\set atras 'supabase/vuelta-atras/20261223T1230_i2azfe_siete_de_cegid.down.sql'
savepoint g;
\i :siete
\set g1 :LAST_ERROR_MESSAGE
rollback to g;
insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento) select account_id, company_id, entry_id, 'emitida', 'en_erp10', '2026', '1', 1 from public.customer_invoice where number_text = '2026/1/2745' and company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
\i :atras
\set g2 :LAST_ERROR_MESSAGE
rollback to g;
insert into public.customer_invoice (account_id, company_id, status, series_code, fiscal_year, number, number_text, issue_date, prev_hash, hash)
select account_id, company_id, 'emitida', '1', 2026, 3141, '2026/1/3141', '2026-12-22', hash, 'x' from public.customer_invoice where number_text = '2026/2/37' and company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
\i :atras
\set g3 :LAST_ERROR_MESSAGE
rollback to g;
\set ON_ERROR_STOP 1
-- La vuelta atrás sigue tras su «do» con los disparadores: al parar, el último error es el de la transacción ya parada (su motivo sale en el
-- registro). Cada caso solo se distingue de la vuelta atrás buena, más abajo, en la fila que se añade.
truncate _g;
insert into _g values ('otra vez', 'ya se aplicó', :'g1'), ('en ERP10', 'transaction is aborted', :'g2'), ('otra después', 'transaction is aborted', :'g3');
do $$ declare r record; begin
  for r in select * from _g loop
    if position(r.estado in r.texto) = 0 then raise exception 'PRUEBA i2azfe-7 · 4: «%» no ha parado como debe: %', r.caso, r.texto; end if;
  end loop;
end $$;
-- Un asiento de otra cosa, validado después: se vuelve a encadenar.
do $$ declare v_r jsonb; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; begin
  v_r := public._journal_entry_proponer(v_e, '{"series": 1, "fecha": "2026-12-20", "source_type": "manual", "concepto": "Otro asiento de prueba", "confianza": "seguro", "porque": "Prueba"}',
    '[{"cuenta": "57200000", "debe": 5, "haber": 0, "concepto": "x"}, {"cuenta": "43000447", "debe": 0, "haber": 5, "concepto": "x"}]', null, 'Prueba', null);
  perform public._journal_entry_validar((v_r->>'id')::uuid, 'Prueba');
  perform set_config('prueba.otro', v_r->>'id', true);
end $$;
set constraints all immediate;
\i supabase/vuelta-atras/20261223T1230_i2azfe_siete_de_cegid.down.sql
do $$ declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; begin
  if public._conta_cadena_rota(v_e) <> 0 or not exists (select 1 from public.journal_entry where id = current_setting('prueba.otro')::uuid and status = 'validado') then
    raise exception 'PRUEBA i2azfe-7 · 5: el asiento de después o la cadena no han quedado bien.';
  end if;
  set constraints all immediate;
  set local session_replication_role = replica;
  delete from public.journal_line where entry_id = current_setting('prueba.otro')::uuid;
  delete from public.journal_entry where id = current_setting('prueba.otro')::uuid;
  set local session_replication_role = origin;
  if pg_temp.foto() <> (select h from _foto) then raise exception 'PRUEBA i2azfe-7 · 5: la vuelta atrás no lo deja todo como estaba.'; end if;
  if to_regclass('public.conta_respaldo_i2azfe_siete') is not null then raise exception 'PRUEBA i2azfe-7 · 5: queda el respaldo.'; end if;
  raise notice 'PRUEBA i2azfe-7 · 5: la vuelta atrás lo deja todo como estaba.';
end $$;
\echo 'PRUEBA i2azfe-7 · BIEN'
rollback;

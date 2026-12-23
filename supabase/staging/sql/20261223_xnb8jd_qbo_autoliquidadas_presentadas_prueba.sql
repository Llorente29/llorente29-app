-- supabase/staging/sql/20261223_xnb8jd_qbo_autoliquidadas_presentadas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T1900 (QBO · las 85 autoliquidadas de los trimestres presentados) y de su vuelta atrás, con \i dentro de la transacción y
-- ROLLBACK: staging no cambia. La 1900 solo actúa en la empresa de QBO; aquí, DENTRO de la transacción, se crean la cuenta y la empresa con esos
-- ids y, en ellas, todo INVENTADO (T11), con los números de asiento y los importes medidos en producción el 23/12.
-- Los caminos:
--   1. Sin la empresa de QBO, la 1900 no hace nada.
--   2. Las guardas: PARA sin tocar nada con una autoliquidada de más, con un importe distinto, con un proveedor que ya no es de la UE, con la
--      cadena rota, con un 303 de esos trimestres presentado y si el devengado no es el de la liquidación de ERP10.
--   3. La 1900: los apuntes, el libro igual que lo escribiría conta_vat_book_desde_asiento, el 303, y sin tocar la normal, la que ya estaba bien
--      ni la del 4T de 2026. El 347 y el 349, igual.
--   4. Otra vez: PARA (el respaldo ya tiene filas).
--   5. La vuelta atrás: PARA con un 303 presentado; y, sin eso, todo como en el paso 0.
--
-- sin usuario: es un cambio de datos que se aplica una vez con la tanda.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA xnb8jd: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
-- Como en producción: allí el jit está apagado (encendido, cada 349 tarda 5 s en compilarse).
set local jit = off;
-- El 347 y el 349, como están en producción: staging puede tener los de antes (allí solo pasaron sus pruebas).
\i supabase/migrations/20261223T1000_z4r10c_347_lo_traido_con_su_nif.sql
\i supabase/migrations/20261223T1130_z4r10c_347_sin_los_suplidos.sql
\i supabase/migrations/20261223T1400_xnb8jd_traer_autoliquidadas.sql

-- 1 · Sin la empresa de QBO, nada.
create temp table _p1 on commit drop as select md5(string_agg(to_jsonb(v)::text, ';' order by v.id)) as h from public.vat_book_entry v;
\i supabase/migrations/20261223T1900_xnb8jd_qbo_autoliquidadas_presentadas.sql
do $$ begin
  if (select h from _p1) is distinct from (select md5(string_agg(to_jsonb(v)::text, ';' order by v.id)) from public.vat_book_entry v)
     or exists (select 1 from public.conta_respaldo_xnb8jd_presentados) then
    raise exception 'PRUEBA xnb8jd · 1: sin la empresa de QBO ha tocado algo.';
  end if;
  raise notice 'PRUEBA xnb8jd · 1: sin la empresa de QBO, nada.';
end $$;
drop table public.conta_respaldo_xnb8jd_presentados;

-- 0 · Preparar (como postgres, sin disparadores ni claves ajenas) ------------------------------------------------------------
set local session_replication_role = replica;
-- quien: 1 de aquí, 2 de otro país de la UE con NIF-IVA. clase: «mal» (autoliquidada con el tipo corriente), «bien» (con el suyo) o «normal».
create temp table _a on commit drop as
select gen_random_uuid() as id, * from (values
  (33, date '2025-02-24', 16.48, 3.46, 1, 'mal'), (34, date '2025-02-24', 16.49, 3.46, 1, 'mal'), (44, date '2025-03-03', 62.84, 13.20, 1, 'mal'), (62, date '2025-03-23', 50.59, 10.62, 1, 'mal'),
  (67, date '2025-04-01', 62.84, 13.20, 1, 'mal'), (72, date '2025-04-25', 18.39, 3.86, 1, 'mal'), (77, date '2025-04-30', 1300.00, 273.00, 1, 'mal'), (80, date '2025-04-21', 58.99, 12.39, 1, 'mal'),
  (81, date '2025-04-18', 31.48, 6.61, 1, 'mal'), (82, date '2025-04-18', 12.48, 2.62, 1, 'mal'), (92, date '2025-05-11', 23.84, 5.01, 1, 'mal'), (93, date '2025-05-02', 62.84, 13.20, 1, 'mal'),
  (97, date '2025-05-21', 31.96, 6.71, 1, 'mal'), (98, date '2025-05-21', 15.48, 3.25, 1, 'mal'), (99, date '2025-05-21', 12.95, 2.72, 1, 'mal'), (100, date '2025-05-21', 17.49, 3.67, 1, 'mal'),
  (101, date '2025-05-21', 10.82, 2.27, 1, 'mal'), (102, date '2025-05-22', 38.47, 8.08, 1, 'mal'), (103, date '2025-05-25', 18.47, 3.88, 1, 'mal'), (130, date '2025-06-25', 18.06, 3.79, 1, 'mal'),
  (140, date '2025-06-02', 62.84, 13.20, 1, 'mal'), (161, date '2025-07-01', 62.84, 13.20, 1, 'mal'), (166, date '2025-07-02', 9.82, 2.06, 1, 'mal'), (167, date '2025-07-01', 21.82, 4.58, 1, 'mal'),
  (168, date '2025-07-02', 25.43, 5.34, 1, 'mal'), (169, date '2025-07-01', 39.58, 8.31, 1, 'mal'), (170, date '2025-07-01', 6.82, 1.43, 1, 'mal'), (178, date '2025-07-01', 1900.00, 399.00, 1, 'mal'),
  (180, date '2025-07-26', 32.94, 6.92, 1, 'mal'), (181, date '2025-07-25', 17.72, 3.72, 1, 'mal'), (183, date '2025-07-29', 29.68, 6.23, 1, 'mal'), (185, date '2025-07-30', 5.25, 1.10, 1, 'mal'),
  (190, date '2025-07-14', 37.00, 7.77, 1, 'mal'), (193, date '2025-08-01', 62.84, 13.20, 1, 'mal'), (206, date '2025-08-14', 37.00, 7.77, 1, 'mal'), (214, date '2025-08-27', 59.43, 12.48, 1, 'mal'),
  (216, date '2025-07-31', 14.49, 3.04, 1, 'mal'), (217, date '2025-08-01', -14.49, -3.04, 1, 'mal'), (220, date '2025-08-25', 17.95, 3.77, 1, 'mal'), (225, date '2025-09-09', 15.65, 3.29, 1, 'mal'),
  (231, date '2025-09-01', 62.84, 13.20, 1, 'mal'), (241, date '2025-09-25', 17.72, 3.72, 1, 'mal'), (246, date '2025-07-31', 2534.00, 532.14, 1, 'mal'), (249, date '2025-08-26', 2600.00, 546.00, 1, 'mal'),
  (250, date '2025-09-14', 40.00, 8.40, 1, 'mal'), (251, date '2025-09-30', 2300.00, 483.00, 1, 'mal'), (259, date '2025-10-02', 68.11, 14.30, 1, 'mal'), (271, date '2025-10-14', 25.48, 5.35, 1, 'mal'),
  (278, date '2025-10-14', 40.00, 8.40, 1, 'mal'), (279, date '2025-10-20', 150.00, 31.50, 1, 'mal'), (289, date '2025-10-01', 62.84, 13.20, 1, 'mal'), (290, date '2025-10-25', 17.92, 3.76, 1, 'mal'),
  (321, date '2025-11-04', 62.84, 13.20, 1, 'mal'), (325, date '2025-11-25', 18.08, 3.80, 1, 'mal'), (349, date '2025-12-04', 62.84, 13.20, 1, 'mal'), (375, date '2025-11-28', 1980.00, 415.80, 1, 'mal'),
  (376, date '2025-12-26', 1980.00, 415.80, 1, 'mal'), (19, date '2026-01-31', 14.98, 3.15, 1, 'mal'), (20, date '2026-01-09', 11.37, 2.39, 1, 'mal'), (27, date '2026-01-09', 61.23, 12.86, 1, 'mal'),
  (29, date '2026-01-02', 62.84, 13.20, 1, 'mal'), (31, date '2026-01-25', 17.72, 3.72, 1, 'mal'), (54, date '2026-02-02', 62.84, 13.20, 1, 'mal'), (81, date '2026-03-02', 62.84, 13.20, 1, 'mal'),
  (98, date '2026-03-01', 2500.00, 525.00, 1, 'mal'), (140, date '2026-04-07', 40.00, 8.40, 1, 'mal'), (141, date '2026-04-01', 2640.00, 554.40, 1, 'mal'), (142, date '2026-04-30', 1550.00, 325.50, 1, 'mal'),
  (146, date '2026-04-25', 188.99, 39.69, 1, 'mal'), (147, date '2026-05-04', 24.17, 5.08, 1, 'mal'), (150, date '2026-05-05', 18.49, 3.88, 1, 'mal'), (152, date '2026-05-06', 49.44, 10.38, 1, 'mal'),
  (156, date '2026-05-07', 40.00, 8.40, 1, 'mal'), (184, date '2026-05-27', 44.64, 9.37, 1, 'mal'), (195, date '2026-05-31', 2100.00, 441.00, 1, 'mal'), (251, date '2026-07-07', 40.00, 8.40, 1, 'mal'),
  (262, date '2026-07-13', 105.67, 22.19, 1, 'mal'), (297, date '2026-08-07', 40.00, 8.40, 1, 'mal'), (315, date '2026-09-07', 40.00, 8.40, 1, 'mal'), (328, date '2026-09-17', 152.79, 32.09, 1, 'mal'),
  (332, date '2026-09-17', -20.35, -4.27, 1, 'mal'), (333, date '2026-09-17', -2.35, -0.49, 1, 'mal'), (347, date '2026-07-08', 364.23, 76.49, 2, 'mal'), (349, date '2026-09-29', 200.00, 42.00, 1, 'mal'),
  (350, date '2026-07-25', 18.30, 3.84, 1, 'mal'),
  (375, date '2026-02-09', 21.58, 4.53, 1, 'bien'), (380, date '2025-10-12', 100.00, 21.00, 1, 'normal'), (363, date '2026-10-03', 107.90, 22.66, 1, 'mal')) x(doc, dia, base, cuota, quien, clase);
-- Lo que ERP10 devengó en cada trimestre: su asiento de liquidación (serie 9).
create temp table _liq on commit drop as
select gen_random_uuid() as id, (date_trunc('quarter', dia) + interval '3 months - 1 day')::date as dia, sum(cuota) as cuota, row_number() over (order by date_trunc('quarter', dia)) + 1000 as doc
  from _a where clase <> 'normal' and dia < date '2026-10-01' group by date_trunc('quarter', dia);
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_run constant uuid := gen_random_uuid(); v_f uuid := gen_random_uuid(); v_f5 uuid := gen_random_uuid(); s uuid[] := array[gen_random_uuid(), gen_random_uuid()]; c40 uuid[] := array[gen_random_uuid(), gen_random_uuid()];
  c629 uuid := gen_random_uuid(); c472 uuid := gen_random_uuid(); c477 uuid := gen_random_uuid(); c475 uuid := gen_random_uuid(); v_21 uuid; v_isp uuid; r record; v_prev text;
begin
  select id into v_21 from public.tax_rate where code = 'iva_general' and is_system and rate = 21 and valid_to is null;
  select id into v_isp from public.tax_rate where code = 'isp' and is_system and rate = 21 and valid_to is null;
  insert into public.accounts (id, name, slug) values (v_acc, 'Gestoría de Prueba xnb8jd', 'prueba-xnb8jd-' || left(md5(random()::text), 6));
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Gestoría de Prueba xnb8jd', 'Gestoría xnb8jd', '00000000T');
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, origin) values (v_f, v_acc, v_e, '2026', '2026-01-01', '2026-12-31', 'open', 'folvy'), (v_f5, v_acc, v_e, '2025', '2025-01-01', '2025-12-31', 'open', 'folvy');
  insert into public.import_run (id, account_id, company_id, program, kind, status, finished_at) values (v_run, v_acc, v_e, 'erp10', 'carga', 'dada_por_buena', now());
  insert into public.supplier (id, account_id, name, tax_id, country_code, tax_id_type) values
    (s[1], v_acc, 'Proveedor Inventado 1', 'B00000010', 'ES', null), (s[2], v_acc, 'Proveedor Inventado de la UE', 'DE000000000', 'DE', 'vat_eu');
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (c40[1], v_acc, v_e, 'pymes', '40000001', '400', 'Proveedor Inventado 1', 'own', 'manual'), (c40[2], v_acc, v_e, 'pymes', '40000002', '400', 'Proveedor Inventado de la UE', 'own', 'manual'),
    (c629, v_acc, v_e, 'pymes', '62900000', '629', 'Otros servicios', 'own', 'manual'), (c472, v_acc, v_e, 'pymes', '47200021', '472', 'IVA soportado 21 %', 'own', 'manual'),
    (c477, v_acc, v_e, 'pymes', '47700021', '477', 'IVA repercutido 21 %', 'own', 'manual'), (c475, v_acc, v_e, 'pymes', '47500000', '4750', 'HP acreedora IVA', 'own', 'manual');
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, document_ref, external_program, external_series, external_number, external_year, import_run_id, status, validated_at, validated_by_name, chain_seq, hash)
  select a.id, v_acc, v_e, case when a.dia < date '2026-01-01' then v_f5 else v_f end, a.serie, a.doc, a.dia, a.txt, 'migrated', a.doc::text, 'ERP10', a.serie::text, a.doc::text, extract(year from a.dia)::text, v_run, 'validado', now(), 'Prueba xnb8jd',
         row_number() over (order by a.dia, a.serie, a.doc), 'x'
    from (select id, doc, dia, 2 as serie, 'F-' || doc || '-Proveedor Inventado' as txt from _a union all select id, doc, dia, 9, 'Liquidación I.V.A.' from _liq) a;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, tax_rate_id, tax_base, vat_book, vat_deductible)
  select v_acc, v_e, a.id, 1, c629, a.base, 0, null::uuid, null::numeric, null, null from _a a
  union all select v_acc, v_e, a.id, 2, c472, a.cuota, 0, case when a.clase = 'bien' then v_isp else v_21 end, a.base, 'received', 'yes' from _a a
  union all select v_acc, v_e, a.id, 3, c477, 0, a.cuota, null, null, null, null from _a a where a.clase <> 'normal'
  union all select v_acc, v_e, a.id, 4, c40[a.quien], 0, a.base + case when a.clase = 'normal' then a.cuota else 0 end, null, null, null, null from _a a
  union all select v_acc, v_e, q.id, 1, c477, q.cuota, 0, null, null, null, null from _liq q
  union all select v_acc, v_e, q.id, 2, c475, 0, q.cuota, null, null, null, null from _liq q;
  insert into public.supplier_invoice (code, account_id, company_id, supplier_id, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, journal_entry_id, needs_review, issuer_name, import_run_id, import_pending)
  select 'X8-' || extract(year from a.dia) || '-' || a.doc, v_acc, v_e, s[a.quien], 'F-' || a.doc, a.dia, 'pagada', 'traida', q.base, a.cuota, q.base + case when a.clase = 'normal' then a.cuota else 0 end, a.id, false, 'Como en ERP10', v_run, 0
    from _a a cross join lateral (select case when a.quien = 2 then 318.78 else a.base end as base) q;
  for r in select e.id from public.journal_entry e where e.company_id = v_e order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
  for r in select id from _a loop perform public.conta_vat_book_desde_asiento(r.id); end loop;
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(concat_ws('#',
    (select string_agg(to_jsonb(i)::text, ';' order by i.id) from public.supplier_invoice i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg((to_jsonb(e) - 'updated_at')::text, ';' order by e.id) from public.journal_entry e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(l)::text, ';' order by l.id) from public.journal_line l where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(v)::text, ';' order by v.id) from public.vat_book_entry v where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')))
$$;
create temp table _h on commit drop as select pg_temp.huella() h;
-- Lo que no se toca: la normal, la que ya estaba bien y la del 4T de 2026.
create temp table _quietas on commit drop as
select md5(string_agg(to_jsonb(v)::text || to_jsonb(l)::text, ';' order by v.id)) h from public.vat_book_entry v join public.journal_line l on l.id = v.line_id join _a a on a.id = v.entry_id where (a.clase <> 'mal' or a.dia >= date '2026-10-01');

-- 2 · Las guardas: PARA (arriba, su error) sin tocar nada. Si no para, la división por cero corta la prueba. --------------------
savepoint guarda;
set local session_replication_role = replica;
update public.journal_line set tax_rate_id = (select id from public.tax_rate where code = 'iva_general' and is_system and rate = 21 and valid_to is null)
 where vat_book = 'received' and entry_id = (select id from _a where clase = 'bien');
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1900_xnb8jd_qbo_autoliquidadas_presentadas.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA xnb8jd · 2: otra autoliquidada mal puesta en esos trimestres: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
update public.supplier_invoice set tax_total = 8.41 where code = 'X8-2026-140' and company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1900_xnb8jd_qbo_autoliquidadas_presentadas.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA xnb8jd · 2: una factura con otro importe: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
update public.supplier set country_code = 'ES', tax_id_type = null where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and tax_id_type = 'vat_eu';
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1900_xnb8jd_qbo_autoliquidadas_presentadas.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA xnb8jd · 2: el proveedor de la UE, sin su NIF-IVA: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
update public.journal_entry set concept = 'Cambiado sin encadenar' where id = (select id from _a where clase = 'normal');
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1900_xnb8jd_qbo_autoliquidadas_presentadas.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA xnb8jd · 2: la cadena rota: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
create or replace function public.conta_iva_presentado(p_company uuid, p_fecha date) returns jsonb language sql stable security definer set search_path = public
as $f$ select case when p_fecha = date '2025-04-01' then '{"periodo":"2T"}'::jsonb end $f$;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1900_xnb8jd_qbo_autoliquidadas_presentadas.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA xnb8jd · 2: un 303 de esos trimestres, presentado en Sumied: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
update public.journal_line set debit = debit + 1 where entry_id = (select id from _liq where dia = date '2025-09-30') and debit > 0;
update public.journal_line set credit = credit + 1 where entry_id = (select id from _liq where dia = date '2025-09-30') and credit > 0;
do $r$ declare r record; v_prev text; begin
  for r in select id from public.journal_entry where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' order by chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
end $r$;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1900_xnb8jd_qbo_autoliquidadas_presentadas.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA xnb8jd · 2: el devengado no es el de la liquidación de ERP10: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
do $$ begin
  if pg_temp.huella() <> (select h from _h) then raise exception 'PRUEBA xnb8jd · 2: las guardas han dejado algo cambiado.'; end if;
end $$;

-- 3 · La 1900. --------------------------------------------------------------------------------------------------------------
create temp table _303 on commit drop as
select d::date as dia, extract(year from d)::integer as anio, extract(quarter from d)::integer as trim,
       public.conta_impuesto_303_desde_libro('58e574ec-012a-4483-9f5b-3501cc023ba4', extract(year from d)::integer, extract(quarter from d) || 'T') as x
  from generate_series(date '2025-01-01', date '2026-10-01', interval '3 months') d;
\i supabase/migrations/20261223T1900_xnb8jd_qbo_autoliquidadas_presentadas.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v text; x jsonb; r record;
begin
  select string_agg(k.que || '=' || k.n, ' ' order by k.que) into v
    from (select t.code || ':' || v1.reverse_charge || ':' || v1.operation_key || ':' || v1.qualification || ':' || (v1.surcharge_rate is null) as que, count(*) as n
            from _a a join public.journal_line l on l.entry_id = a.id and l.vat_book = 'received' join public.tax_rate t on t.id = l.tax_rate_id join public.vat_book_entry v1 on v1.line_id = l.id
           where a.clase = 'mal' and a.dia < date '2026-10-01' group by 1) k;
  if v <> 'isp:true:01:S2:true=85' then raise exception 'PRUEBA xnb8jd · 3: los apuntes no han quedado bien: %', v; end if;
  if (select h from _quietas) <> (select md5(string_agg(to_jsonb(v1)::text || to_jsonb(l)::text, ';' order by v1.id)) from public.vat_book_entry v1 join public.journal_line l on l.id = v1.line_id join _a a on a.id = v1.entry_id where (a.clase <> 'mal' or a.dia >= date '2026-10-01')) then
    raise exception 'PRUEBA xnb8jd · 3: ha tocado la normal, la que ya estaba bien o la del 4T de 2026.';
  end if;
  -- Los 303, con las cuotas escritas a mano: cuánto más devenga cada trimestre, y lo mismo a deducir.
  select string_agg(q.anio || '-' || q.trim || '=' || round((n.y->>'27')::numeric - (q.x->>'27')::numeric, 2) || '/' || round((n.y->>'45')::numeric - (q.x->>'45')::numeric, 2), ' ' order by q.dia) into v
    from _303 q cross join lateral (select public.conta_impuesto_303_desde_libro(v_e, q.anio, q.trim || 'T') as y) n;
  if v <> '2025-1=30.74/0.00 2025-2=377.46/0.00 2025-3=2086.63/0.00 2025-4=938.31/0.00 2026-1=586.72/0.00 2026-2=1406.10/0.00 2026-3=197.05/0.00 2026-4=0.00/0.00' then
    raise exception 'PRUEBA xnb8jd · 3: los 303 no suben lo suyo: %', v;
  end if;
  x := public.conta_impuesto_303_desde_libro(v_e, 2026, '3T')->'casillas';
  if x ? '10' or (x->>'12')::numeric <> 938.29 or (x->>'13')::numeric <> 197.05 or (x->>'29')::numeric <> 197.05 then
    raise exception 'PRUEBA xnb8jd · 3: el 303 del 3T de 2026 no sale bien: %', x;
  end if;
  if exists (select 1 from public._conta_349_lineas(v_e, 2026, '3T')) then raise exception 'PRUEBA xnb8jd · 3: el 349 del 3T de 2026 se ha movido.'; end if;
  if public._conta_cadena_rota(v_e) <> 0 then raise exception 'PRUEBA xnb8jd · 3: la cadena no cuadra.'; end if;
  raise notice 'PRUEBA xnb8jd · 3: las 85, autoliquidadas; cada 303, lo suyo más; el 4T de 2026 y las demás, sin tocar; la cadena, entera.';
end $$;
-- El libro, igual que si lo escribiera ahora la función de siempre a partir del asiento.
savepoint libro;
set local session_replication_role = replica;
do $$
declare v_1 text; v_2 text; r record;
begin
  select string_agg((to_jsonb(v) - array['id', 'created_at', 'updated_at'])::text, ';' order by v.line_id) into v_1 from public.vat_book_entry v join _a a on a.id = v.entry_id;
  create temp table _libro on commit drop as select v.line_id, to_jsonb(v) f from public.vat_book_entry v join _a a on a.id = v.entry_id;
  delete from public.vat_book_entry v using _a a where v.entry_id = a.id;
  for r in select id from _a loop perform public.conta_vat_book_desde_asiento(r.id); end loop;
  select string_agg((to_jsonb(v) - array['id', 'created_at', 'updated_at'])::text, ';' order by v.line_id) into v_2 from public.vat_book_entry v join _a a on a.id = v.entry_id;
  if v_1 is distinct from v_2 then
    raise exception 'PRUEBA xnb8jd · 3: el libro no es el que escribiría conta_vat_book_desde_asiento: %', (select string_agg(k1.key || ' ' || k1.value::text || ' <> ' || (x2.f->k1.key)::text, '; ')
      from _libro x1 join (select v.line_id, to_jsonb(v) f from public.vat_book_entry v) x2 on x2.line_id = x1.line_id cross join lateral jsonb_each(x1.f) k1 where k1.key not in ('id', 'created_at', 'updated_at') and x2.f->k1.key is distinct from k1.value);
  end if;
  raise notice 'PRUEBA xnb8jd · 3: el libro, igual que el que escribe conta_vat_book_desde_asiento.';
end $$;
rollback to savepoint libro;

-- 4 · Otra vez. -------------------------------------------------------------------------------------------------------------
create temp table _h2 on commit drop as select pg_temp.huella() h;
savepoint guarda;
set local session_replication_role = replica;
select 1;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1900_xnb8jd_qbo_autoliquidadas_presentadas.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA xnb8jd · 4: otra vez: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
do $$ begin if pg_temp.huella() <> (select h from _h2) then raise exception 'PRUEBA xnb8jd · 4: la segunda vez ha cambiado algo.'; end if; end $$;

-- 5 · La vuelta atrás. -------------------------------------------------------------------------------------------------------
savepoint guarda;
set local session_replication_role = replica;
create or replace function public.conta_iva_presentado(p_company uuid, p_fecha date) returns jsonb language sql stable security definer set search_path = public
as $f$ select case when p_fecha = date '2025-04-01' then '{"periodo":"2T"}'::jsonb end $f$;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261223T1900_xnb8jd_qbo_autoliquidadas_presentadas.down.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA xnb8jd · 5: con un 303 de esos trimestres presentado en Sumied: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
\i supabase/vuelta-atras/20261223T1900_xnb8jd_qbo_autoliquidadas_presentadas.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_xnb8jd_presentados') is not null then raise exception 'PRUEBA xnb8jd · 5: la vuelta atrás tiene que quitar la tabla de respaldo.'; end if;
  if pg_temp.huella() <> (select h from _h) then raise exception 'PRUEBA xnb8jd · 5: la vuelta atrás no lo deja como estaba.'; end if;
  if public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4') <> 0 then raise exception 'PRUEBA xnb8jd · 5: la cadena no cuadra.'; end if;
  raise notice 'PRUEBA xnb8jd · 5: vuelta atrás: todo como antes y sin la tabla de respaldo.';
end $$;

rollback;

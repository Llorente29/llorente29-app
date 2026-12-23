-- supabase/staging/sql/20261223_xnb8jd_qbo_autoliquidadas_4t_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T1410 (QBO · las 6 autoliquidadas del 4T de 2026) y de su vuelta atrás, con \i dentro de la transacción y
-- ROLLBACK: staging no cambia. La 1410 solo actúa en la empresa de QBO; aquí, DENTRO de la transacción, se crean la cuenta y la empresa con esos
-- ids y, en ellas, todo INVENTADO (T11), con los números de asiento y los importes medidos en producción el 22/12.
-- Los caminos:
--   1. Sin la empresa de QBO, la 1410 no hace nada.
--   2. Las guardas: PARA sin tocar nada con una autoliquidada de más, con un importe distinto, con un proveedor que ya no es de la UE, con la
--      cadena rota y con el 303 presentado.
--   3. La 1410: los apuntes, el libro igual que lo escribiría conta_vat_book_desde_asiento, el 303, y sin tocar la normal, la que ya estaba bien
--      ni la del 3T.
--   4. Otra vez: PARA (el respaldo ya tiene filas).
--   5. La vuelta atrás: PARA con el 303 presentado; y, sin eso, todo como en el paso 0.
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

-- 1 · Sin la empresa de QBO, nada.
create temp table _p1 on commit drop as select md5(string_agg(to_jsonb(v)::text, ';' order by v.id)) as h from public.vat_book_entry v;
\i supabase/migrations/20261223T1410_xnb8jd_qbo_autoliquidadas_4t.sql
do $$ begin
  if (select h from _p1) is distinct from (select md5(string_agg(to_jsonb(v)::text, ';' order by v.id)) from public.vat_book_entry v)
     or exists (select 1 from public.conta_respaldo_xnb8jd_autoliquidadas) then
    raise exception 'PRUEBA xnb8jd · 1: sin la empresa de QBO ha tocado algo.';
  end if;
  raise notice 'PRUEBA xnb8jd · 1: sin la empresa de QBO, nada.';
end $$;
drop table public.conta_respaldo_xnb8jd_autoliquidadas;

-- 0 · Preparar (como postgres, sin disparadores ni claves ajenas) ------------------------------------------------------------
set local session_replication_role = replica;
-- quien: 1 de aquí, 2 de otro país de la UE con NIF-IVA. clase: «mal» (autoliquidada con el tipo corriente), «bien» (con el suyo) o «normal».
create temp table _a on commit drop as
select gen_random_uuid() as id, * from (values
  (363, date '2026-10-03', 107.90, 22.66, 1, 'mal'), (372, date '2026-10-07', 40.00, 8.40, 1, 'mal'), (367, date '2026-10-17', 152.79, 32.09, 1, 'mal'),
  (391, date '2026-10-17', 152.79, 32.09, 1, 'mal'), (394, date '2026-10-19', 201.83, 42.38, 2, 'mal'), (407, date '2026-11-17', 152.79, 32.09, 1, 'mal'),
  (371, date '2026-10-09', 21.58, 4.53, 1, 'bien'), (380, date '2026-10-12', 100.00, 21.00, 1, 'normal'), (300, date '2026-08-05', 50.00, 10.50, 1, 'mal')) x(doc, dia, base, cuota, quien, clase);
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_run constant uuid := gen_random_uuid(); v_f uuid := gen_random_uuid(); s uuid[] := array[gen_random_uuid(), gen_random_uuid()]; c40 uuid[] := array[gen_random_uuid(), gen_random_uuid()];
  c629 uuid := gen_random_uuid(); c472 uuid := gen_random_uuid(); c477 uuid := gen_random_uuid(); v_21 uuid; v_isp uuid; r record; v_prev text;
begin
  select id into v_21 from public.tax_rate where code = 'iva_general' and is_system and rate = 21 and valid_to is null;
  select id into v_isp from public.tax_rate where code = 'isp' and is_system and rate = 21 and valid_to is null;
  insert into public.accounts (id, name, slug) values (v_acc, 'Gestoría de Prueba xnb8jd', 'prueba-xnb8jd-' || left(md5(random()::text), 6));
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Gestoría de Prueba xnb8jd', 'Gestoría xnb8jd', '00000000T');
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, origin) values (v_f, v_acc, v_e, '2026', '2026-01-01', '2026-12-31', 'open', 'folvy');
  insert into public.import_run (id, account_id, company_id, program, kind, status, finished_at) values (v_run, v_acc, v_e, 'erp10', 'carga', 'dada_por_buena', now());
  insert into public.supplier (id, account_id, name, tax_id, country_code, tax_id_type) values
    (s[1], v_acc, 'Proveedor Inventado 1', 'B00000010', 'ES', null), (s[2], v_acc, 'Proveedor Inventado de la UE', 'DE000000000', 'DE', 'vat_eu');
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (c40[1], v_acc, v_e, 'pymes', '40000001', '400', 'Proveedor Inventado 1', 'own', 'manual'), (c40[2], v_acc, v_e, 'pymes', '40000002', '400', 'Proveedor Inventado de la UE', 'own', 'manual'),
    (c629, v_acc, v_e, 'pymes', '62900000', '629', 'Otros servicios', 'own', 'manual'), (c472, v_acc, v_e, 'pymes', '47200021', '472', 'IVA soportado 21 %', 'own', 'manual'),
    (c477, v_acc, v_e, 'pymes', '47700021', '477', 'IVA repercutido 21 %', 'own', 'manual');
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, document_ref, external_program, external_series, external_number, external_year, import_run_id, status, validated_at, validated_by_name, chain_seq, hash)
  select a.id, v_acc, v_e, v_f, 2, a.doc, a.dia, 'F-' || a.doc || '-Proveedor Inventado', 'migrated', a.doc::text, 'ERP10', '2', a.doc::text, '2026', v_run, 'validado', now(), 'Prueba xnb8jd',
         row_number() over (order by a.dia, a.doc), 'x' from _a a;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, tax_rate_id, tax_base, vat_book, vat_deductible)
  select v_acc, v_e, a.id, 1, c629, a.base, 0, null::uuid, null::numeric, null, null from _a a
  union all select v_acc, v_e, a.id, 2, c472, a.cuota, 0, case when a.clase = 'bien' then v_isp else v_21 end, a.base, 'received', 'yes' from _a a
  union all select v_acc, v_e, a.id, 3, c477, 0, a.cuota, null, null, null, null from _a a where a.clase <> 'normal'
  union all select v_acc, v_e, a.id, 4, c40[a.quien], 0, a.base + case when a.clase = 'normal' then a.cuota else 0 end, null, null, null, null from _a a;
  insert into public.supplier_invoice (code, account_id, company_id, supplier_id, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, journal_entry_id, needs_review, issuer_name, import_run_id, import_pending)
  select 'X8-' || a.doc, v_acc, v_e, s[a.quien], 'F-' || a.doc, a.dia, 'pagada', 'traida', a.base, a.cuota, a.base + case when a.clase = 'normal' then a.cuota else 0 end, a.id, false, 'Como en ERP10', v_run, 0 from _a a;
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
-- Lo que no se toca: la normal, la que ya estaba bien y la del 3T.
create temp table _quietas on commit drop as
select md5(string_agg(to_jsonb(v)::text || to_jsonb(l)::text, ';' order by v.id)) h from public.vat_book_entry v join public.journal_line l on l.id = v.line_id join _a a on a.id = v.entry_id where a.doc in (300, 371, 380);

-- 2 · Las guardas: PARA (arriba, su error) sin tocar nada. Si no para, la división por cero corta la prueba. --------------------
savepoint guarda;
set local session_replication_role = replica;
update public.journal_line set tax_rate_id = (select id from public.tax_rate where code = 'iva_general' and is_system and rate = 21 and valid_to is null)
 where vat_book = 'received' and entry_id = (select id from _a where doc = 371);
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1410_xnb8jd_qbo_autoliquidadas_4t.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA xnb8jd · 2: otra autoliquidada mal puesta en el trimestre: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
update public.supplier_invoice set tax_total = 8.41 where code = 'X8-372' and company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1410_xnb8jd_qbo_autoliquidadas_4t.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA xnb8jd · 2: una factura con otro importe: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
update public.supplier set country_code = 'ES', tax_id_type = null where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and tax_id_type = 'vat_eu';
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1410_xnb8jd_qbo_autoliquidadas_4t.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA xnb8jd · 2: el proveedor de la UE, sin su NIF-IVA: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
update public.journal_entry set concept = 'Cambiado sin encadenar' where id = (select id from _a where doc = 380);
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1410_xnb8jd_qbo_autoliquidadas_4t.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA xnb8jd · 2: la cadena rota: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
create or replace function public.conta_iva_presentado(p_company uuid, p_fecha date) returns jsonb language sql stable security definer set search_path = public
as $f$ select case when p_fecha = date '2026-10-01' then '{"periodo":"4T"}'::jsonb end $f$;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1410_xnb8jd_qbo_autoliquidadas_4t.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA xnb8jd · 2: el 303 del 4T, presentado en Sumied: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
do $$ begin
  if pg_temp.huella() <> (select h from _h) then raise exception 'PRUEBA xnb8jd · 2: las guardas han dejado algo cambiado.'; end if;
end $$;

-- 3 · La 1410. --------------------------------------------------------------------------------------------------------------
create temp table _303 on commit drop as select public.conta_impuesto_303_desde_libro('58e574ec-012a-4483-9f5b-3501cc023ba4', 2026, '4T') x, public.conta_impuesto_303_desde_libro('58e574ec-012a-4483-9f5b-3501cc023ba4', 2026, '3T') t3;
\i supabase/migrations/20261223T1410_xnb8jd_qbo_autoliquidadas_4t.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v text; x jsonb; v_libro text; r record;
begin
  select string_agg(a.doc || ':' || t.code || ':' || v1.reverse_charge || ':' || v1.operation_key || ':' || v1.qualification, ' ' order by a.doc) into v
    from _a a join public.journal_line l on l.entry_id = a.id and l.vat_book = 'received' join public.tax_rate t on t.id = l.tax_rate_id join public.vat_book_entry v1 on v1.line_id = l.id where a.clase = 'mal' and a.doc <> 300;
  if v <> '363:isp:true:01:S2 367:isp:true:01:S2 372:isp:true:01:S2 391:isp:true:01:S2 394:ue_compra:true:09:S2 407:isp:true:01:S2' then raise exception 'PRUEBA xnb8jd · 3: los apuntes no han quedado bien: %', v; end if;
  if (select h from _quietas) <> (select md5(string_agg(to_jsonb(v1)::text || to_jsonb(l)::text, ';' order by v1.id)) from public.vat_book_entry v1 join public.journal_line l on l.id = v1.line_id join _a a on a.id = v1.entry_id where a.doc in (300, 371, 380)) then
    raise exception 'PRUEBA xnb8jd · 3: ha tocado la normal, la que ya estaba bien o la del 3T.';
  end if;
  -- El 303 del 4T: 174,24 devengados y 195,24 a deducir (con los 21 de la normal); antes, 4,53 y 195,24: 169,71 más.
  x := public.conta_impuesto_303_desde_libro(v_e, 2026, '4T');
  if (x->'casillas'->>'10')::numeric <> 201.83 or (x->'casillas'->>'11')::numeric <> 42.38 or (x->'casillas'->>'37')::numeric <> 42.38 or (x->'casillas'->>'13')::numeric <> 131.86 or (x->'casillas'->>'29')::numeric <> 152.86 or (x->>'46')::numeric <> -21.00
     or (x->>'46')::numeric - (select (z.x->>'46')::numeric from _303 z) <> 169.71 then raise exception 'PRUEBA xnb8jd · 3: el 303 del 4T no sale bien: %', x; end if;
  if public.conta_impuesto_303_desde_libro(v_e, 2026, '3T') is distinct from (select t3 from _303) then raise exception 'PRUEBA xnb8jd · 3: ha cambiado el 303 del 3T.'; end if;
  if public._conta_cadena_rota(v_e) <> 0 then raise exception 'PRUEBA xnb8jd · 3: la cadena no cuadra.'; end if;
  raise notice 'PRUEBA xnb8jd · 3: las 6, autoliquidadas; el 303 del 4T, 169,71 más; el 3T y las demás, sin tocar; la cadena, entera.';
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
\i supabase/migrations/20261223T1410_xnb8jd_qbo_autoliquidadas_4t.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA xnb8jd · 4: otra vez: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
do $$ begin if pg_temp.huella() <> (select h from _h2) then raise exception 'PRUEBA xnb8jd · 4: la segunda vez ha cambiado algo.'; end if; end $$;

-- 5 · La vuelta atrás. -------------------------------------------------------------------------------------------------------
savepoint guarda;
set local session_replication_role = replica;
create or replace function public.conta_iva_presentado(p_company uuid, p_fecha date) returns jsonb language sql stable security definer set search_path = public
as $f$ select case when p_fecha = date '2026-10-01' then '{"periodo":"4T"}'::jsonb end $f$;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261223T1410_xnb8jd_qbo_autoliquidadas_4t.down.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA xnb8jd · 5: con el 303 del 4T presentado en Sumied: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
\i supabase/vuelta-atras/20261223T1410_xnb8jd_qbo_autoliquidadas_4t.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_xnb8jd_autoliquidadas') is not null then raise exception 'PRUEBA xnb8jd · 5: la vuelta atrás tiene que quitar la tabla de respaldo.'; end if;
  if pg_temp.huella() <> (select h from _h) then raise exception 'PRUEBA xnb8jd · 5: la vuelta atrás no lo deja como estaba.'; end if;
  if public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4') <> 0 then raise exception 'PRUEBA xnb8jd · 5: la cadena no cuadra.'; end if;
  raise notice 'PRUEBA xnb8jd · 5: vuelta atrás: todo como antes y sin la tabla de respaldo.';
end $$;

rollback;

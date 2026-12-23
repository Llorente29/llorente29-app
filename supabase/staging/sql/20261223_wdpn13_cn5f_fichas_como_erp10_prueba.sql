-- supabase/staging/sql/20261223_wdpn13_cn5f_fichas_como_erp10_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261223T1900 (el NIF heredado del proveedor) y de la 20261223T1910 (QBO · 41 fichas como en
-- ERP10), con \i dentro de la transacción y ROLLBACK: staging no cambia. La 1910 solo actúa en la empresa de QBO; aquí, DENTRO de la
-- transacción, se crean la cuenta y la empresa con esos ids y, en ellas, todo INVENTADO (T11), con los recuentos y la suma medidos el 23/12.
--   1. Sin la empresa de QBO, la 1910 no hace nada.
--   2. La función dice «nifHeredado» solo en una traída de ERP10 que no trae su NIF; y sigue siendo solo del servicio.
--   3. Las guardas: PARA sin tocar nada con una retención que no es el 1 %, o con una fecha que ya no es la medida.
--   4. La 1910: 37 con su retención, 4 con su fecha, y ni un asiento ni una línea del libro distintos. Otra vez: PARA.
--   5. La vuelta atrás: PARA si alguien ha cambiado una después; y, sin eso, todo como estaba, y la función también.
--
-- sin usuario: un cambio de datos que se aplica una vez con la tanda, y una función que es solo del servicio.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CN5f: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table cn5f_antes as
  select coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261223T1900_wdpn13_cn5f_nif_de_la_ficha' and r.firma like '%conta_erp10_cuadre_sociedad_recibidas%'),
                  md5(pg_get_functiondef('public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date)'::regprocedure))) as huella;
\i supabase/migrations/20261223T1900_wdpn13_cn5f_nif_de_la_ficha.sql
\i supabase/migrations/20261223T1900_wdpn13_cn5f_nif_de_la_ficha.sql

-- 1 · Sin la empresa de QBO, nada.
\i supabase/migrations/20261223T1910_wdpn13_cn5f_fichas_como_erp10.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_wdpn13_fichas) then raise exception 'PRUEBA CN5f · 1: sin la empresa de QBO ha tocado algo.'; end if;
  raise notice 'PRUEBA CN5f · 1 OK';
end $$;

-- 0 · Preparar (como postgres, sin disparadores ni claves ajenas)
set local session_replication_role = replica;
create temp table _f on commit drop as
select gen_random_uuid() as id, gen_random_uuid() as inv, n, 'ret' as clase, case when n <= 5 then 2025 else 2026 end as anio, (500 + n)::text as numero,
       (case when n <= 5 then date '2025-12-01' + n else date '2026-01-10' + n * 7 end) as dia, null::date as buena,
       (case when n = 37 then 3383.00 else 1800.00 end)::numeric as base, (case when n = 37 then 33.83 else 18.00 end)::numeric as ret from generate_series(1, 37) n
union all
select gen_random_uuid(), gen_random_uuid(), 100 + n, 'fecha', a, num, d, b, 100, 0
  from (values (1, 2025, '11', date '2025-01-01', date '2024-11-30'), (2, 2026, '30', date '2026-01-01', date '2025-12-25'),
               (3, 2026, '77', date '2026-03-16', date '2025-11-13'), (4, 2026, '248', date '2026-07-01', date '2022-07-01')) v(n, a, num, d, b);
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_f25 uuid := gen_random_uuid(); v_f26 uuid := gen_random_uuid(); v_s uuid := gen_random_uuid();
  c40 uuid := gen_random_uuid(); c629 uuid := gen_random_uuid(); c472 uuid := gen_random_uuid(); c4751 uuid := gen_random_uuid(); v_21 uuid; r record;
begin
  select id into v_21 from public.tax_rate where code = 'iva_general' and is_system and rate = 21 and valid_to is null;
  insert into public.accounts (id, name, slug) values (v_acc, 'Gestoría de Prueba CN5f', 'prueba-cn5f-' || left(md5(random()::text), 6));
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Gestoría de Prueba CN5f', 'Gestoría CN5f', '00000000T');
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, origin) values
    (v_f25, v_acc, v_e, '2025', '2025-01-01', '2025-12-31', 'open', 'folvy'), (v_f26, v_acc, v_e, '2026', '2026-01-01', '2026-12-31', 'open', 'folvy');
  insert into public.supplier (id, account_id, name, tax_id) values (v_s, v_acc, 'Proveedor Inventado CN5f', 'B00000010');
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (c40, v_acc, v_e, 'pymes', '40000001', '400', 'Proveedor Inventado CN5f', 'own', 'manual'), (c629, v_acc, v_e, 'pymes', '62900000', '629', 'Otros servicios', 'own', 'manual'),
    (c472, v_acc, v_e, 'pymes', '47200021', '472', 'IVA soportado 21 %', 'own', 'manual'), (c4751, v_acc, v_e, 'pymes', '47510001', '4751', 'Retenciones', 'own', 'manual');
  for r in select * from _f order by dia, n loop
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, document_ref, concept, source_type, status, confidence, reason,
                                      external_program, external_year, external_series, external_number, validated_at, hash, chain_seq)
    values (r.id, v_acc, v_e, case r.anio when 2025 then v_f25 else v_f26 end, 1, 880000 + r.n, r.dia, 'F-' || r.n, 'Prueba CN5f', 'migrated', 'validado', 'seguro', 'Prueba CN5f',
            'erp10', r.anio::text, '2', r.numero, now(), 'prueba-cn5f-' || r.n, 880000 + r.n);
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, tax_rate_id, tax_base, vat_book) values
      (v_acc, v_e, r.id, 1, c629, r.base, 0, 'gasto', null, null, null), (v_acc, v_e, r.id, 2, c472, round(r.base * 0.21, 2), 0, 'iva', v_21, r.base, 'received'),
      (v_acc, v_e, r.id, 3, c40, 0, r.base + round(r.base * 0.21, 2) - r.ret, 'proveedor', null, null, null);
    if r.ret > 0 then insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values (v_acc, v_e, r.id, 4, c4751, 0, r.ret, 'retención'); end if;
    insert into public.vat_book_entry (account_id, company_id, entry_id, book, invoice_type, number, issue_date, received_date, operation_key, tax_base, tax_amount, source_type, source_id)
    values (v_acc, v_e, r.id, 'received', 'F1', 'F-' || r.n, r.dia, r.dia, '01', r.base, round(r.base * 0.21, 2), 'migrated', r.id);
    insert into public.supplier_invoice (id, account_id, company_id, supplier_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind, source, journal_entry_id)
    values (r.inv, v_acc, v_e, v_s, 'F-' || r.n, r.dia, case when r.n = 101 then null when r.n = 102 then ' ' else 'B00000010' end, r.base, round(r.base * 0.21, 2),
            r.base + round(r.base * 0.21, 2) - r.ret, 'pagada', 'invoice', 'traida', r.id);
  end loop;
end $$;
set local session_replication_role = origin;
create temp table _antes on commit drop as
  select (select md5(string_agg((to_jsonb(i) - 'updated_at')::text, '|' order by id)) from public.supplier_invoice i) fichas,
         (select md5(string_agg(to_jsonb(j)::text, '|' order by id)) from public.journal_entry j) asientos, (select md5(string_agg(to_jsonb(l)::text, '|' order by id)) from public.journal_line l) apuntes,
         (select md5(string_agg(to_jsonb(v)::text, '|' order by id)) from public.vat_book_entry v) libro;

-- 2 · El NIF heredado
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; k text;
begin
  select string_agg((x ->> 'documento') || '=' || (x ->> 'nif') || '=' || (x ->> 'nifHeredado'), ' ' order by (x ->> 'documento')::int) into k
    from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_recibidas(v_e, '2025-01-01', '2026-12-31')) x where x ->> 'documento' in ('11', '30', '77');
  if k is distinct from '11=B00000010=true 30=B00000010=true 77=B00000010=false' then raise exception 'PRUEBA CN5f · 2: %', k; end if;
  -- La misma, como si hubiera nacido en Sumied: su NIF es el del proveedor, y si ERP10 no lo tiene, se ha perdido.
  set local session_replication_role = replica;
  update public.journal_entry set external_number = null where id = (select id from _f where n = 101);
  select x ->> 'nifHeredado' into k from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_recibidas(v_e, '2025-01-01', '2025-01-01')) x where x ->> 'factura' = 'F-101';
  update public.journal_entry set external_number = '11' where id = (select id from _f where n = 101);
  set local session_replication_role = origin;
  if k is distinct from 'false' then raise exception 'PRUEBA CN5f · 2: una nacida en Sumied no hereda el NIF: %', k; end if;
  if has_function_privilege('anon', 'public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date)', 'execute') or has_function_privilege('authenticated', 'public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date)', 'execute')
     or not has_function_privilege('service_role', 'public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date)', 'execute') then raise exception 'PRUEBA CN5f · 2: solo del servicio.'; end if;
  raise notice 'PRUEBA CN5f · 2 OK';
end $$;

-- 3 · Las guardas
savepoint g1;
set local session_replication_role = replica;
update public.supplier_invoice set tax_base_total = tax_base_total + 100 where id = (select inv from _f where n = 1);
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1910_wdpn13_cn5f_fichas_como_erp10.sql
\set g1 :LAST_ERROR_MESSAGE
rollback to savepoint g1;
\set ON_ERROR_STOP 1
savepoint g2;
set local session_replication_role = replica;
update public.supplier_invoice set invoice_date = invoice_date + 1 where id = (select inv from _f where n = 104);
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1910_wdpn13_cn5f_fichas_como_erp10.sql
\set g2 :LAST_ERROR_MESSAGE
rollback to savepoint g2;
\set ON_ERROR_STOP 1
select set_config('cn5f.g1', :'g1', true), set_config('cn5f.g2', :'g2', true);
do $$ begin
  if current_setting('cn5f.g1') !~ 'las de retención no son las medidas' then raise exception 'PRUEBA CN5f · 3: con una que no es el 1 %%, tenía que parar: %', current_setting('cn5f.g1'); end if;
  if current_setting('cn5f.g2') !~ 'no son las 4 medidas' then raise exception 'PRUEBA CN5f · 3: con otra fecha, tenía que parar: %', current_setting('cn5f.g2'); end if;
  if (select fichas from _antes) <> (select md5(string_agg((to_jsonb(i) - 'updated_at')::text, '|' order by id)) from public.supplier_invoice i) then raise exception 'PRUEBA CN5f · 3: ha tocado algo.'; end if;
  raise notice 'PRUEBA CN5f · 3 OK';
end $$;

-- 4 · La 1910
\i supabase/migrations/20261223T1910_wdpn13_cn5f_fichas_como_erp10.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; k int; x record;
begin
  select count(*) into k from _f f join public.supplier_invoice i on i.id = f.inv join public.withholding_rate w on w.id = i.withholding_rate_id
   where f.clase = 'ret' and i.withholding_amount = f.ret and i.withholding_base = f.base and w.code = 'estimacion_objetiva' and w.account_id is null and i.invoice_date = f.dia;
  if k <> 37 then raise exception 'PRUEBA CN5f · 4: con su retención, % de 37.', k; end if;
  select count(*) into k from _f f join public.supplier_invoice i on i.id = f.inv where f.clase = 'fecha' and i.invoice_date = f.buena and i.withholding_amount is null;
  if k <> 4 then raise exception 'PRUEBA CN5f · 4: con su fecha, % de 4.', k; end if;
  select (select md5(string_agg(to_jsonb(j)::text, '|' order by id)) from public.journal_entry j) = asientos as a, (select md5(string_agg(to_jsonb(l)::text, '|' order by id)) from public.journal_line l) = apuntes as l,
         (select md5(string_agg(to_jsonb(v)::text, '|' order by id)) from public.vat_book_entry v) = libro as v into x from _antes;
  if not (x.a and x.l and x.v) then raise exception 'PRUEBA CN5f · 4: ha tocado los libros: %', to_jsonb(x); end if;
  -- El cuadre lo ve: la retención en céntimos y la fecha de la factura.
  select count(*) into k from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_recibidas(v_e, '2025-01-01', '2026-12-31')) z join _f f on f.numero = z ->> 'documento' and f.anio::text = z ->> 'ejercicio'
   where (z ->> 'retencion')::numeric = round(f.ret * 100) and z ->> 'fechaFactura' = coalesce(f.buena, f.dia)::text;
  if k <> 41 then raise exception 'PRUEBA CN5f · 4: el cuadre ve % de 41.', k; end if;
end $$;
savepoint g3;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1910_wdpn13_cn5f_fichas_como_erp10.sql
\set g3 :LAST_ERROR_MESSAGE
rollback to savepoint g3;
\set ON_ERROR_STOP 1
select set_config('cn5f.g3', :'g3', true);
do $$ begin
  if current_setting('cn5f.g3') !~ 'ya aplicada' then raise exception 'PRUEBA CN5f · 4: la segunda vez tenía que parar: %', current_setting('cn5f.g3'); end if;
  raise notice 'PRUEBA CN5f · 4 OK';
end $$;

-- 5 · La vuelta atrás
savepoint g4;
update public.supplier_invoice set withholding_amount = 1 where id = (select inv from _f where n = 2);
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261223T1910_wdpn13_cn5f_fichas_como_erp10.down.sql
\set g4 :LAST_ERROR_MESSAGE
rollback to savepoint g4;
\set ON_ERROR_STOP 1
select set_config('cn5f.g4', :'g4', true);
\i supabase/vuelta-atras/20261223T1910_wdpn13_cn5f_fichas_como_erp10.down.sql
\i supabase/vuelta-atras/20261223T1900_wdpn13_cn5f_nif_de_la_ficha.down.sql
do $$ begin
  if current_setting('cn5f.g4') !~ '40 de 41' then raise exception 'PRUEBA CN5f · 5: con una cambiada, tenía que parar: %', current_setting('cn5f.g4'); end if;
  if (select fichas from _antes) <> (select md5(string_agg((to_jsonb(i) - 'updated_at')::text, '|' order by id)) from public.supplier_invoice i) then raise exception 'PRUEBA CN5f · 5: las fichas no han quedado como estaban.'; end if;
  if to_regclass('public.conta_respaldo_wdpn13_fichas') is not null then raise exception 'PRUEBA CN5f · 5: queda el respaldo.'; end if;
  if md5(pg_get_functiondef('public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date)'::regprocedure)) is distinct from (select huella from cn5f_antes) then
    raise exception 'PRUEBA CN5f · 5: la vuelta atrás tiene que dejar la función como estaba.'; end if;
  raise notice 'PRUEBA CN5f: comprobaciones en verde';
end $$;
rollback;

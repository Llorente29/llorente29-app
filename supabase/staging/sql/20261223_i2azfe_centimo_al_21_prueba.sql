-- supabase/staging/sql/20261223_i2azfe_centimo_al_21_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T1900 (QBO · tres emitidas con un céntimo de base, al 21 % como en ERP10) y de su vuelta atrás, con \i
-- dentro de la transacción y ROLLBACK: staging no cambia. Solo actúa en la empresa de QBO; aquí, DENTRO de la transacción, se crean la cuenta y
-- la empresa con esos ids y, en ellas, todo INVENTADO (T11): las tres como las dejó la 0910, otra exenta de verdad, una con IVA y un banco.
--   1. Sin la empresa de QBO, no hace nada.
--   2. PARA sin tocar nada con una de las tres cambiada y con la cadena rota.
--   3. Lo que deja: las tres al 21 % con cuota 0, los asientos cuadrados, la exenta igual, la cadena bien, y el cuadre las ve como ERP10.
--   4. Otra vez: PARA.
--   5. La vuelta atrás después de borrar un asiento anterior (la cadena se corre): también pasa.
--   6. La vuelta atrás, con un asiento validado después: todo como antes.
--
-- sin usuario: es un cambio de datos que se aplica una vez con la tanda.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA i2azfe: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Sin la empresa de QBO, nada.
\i supabase/migrations/20261223T1900_i2azfe_centimo_al_21.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_i2azfe_centimo) then raise exception 'PRUEBA i2azfe · 1: sin la empresa de QBO ha tocado algo.'; end if;
end $$;
drop table public.conta_respaldo_i2azfe_centimo;

-- 0 · Preparar (como postgres, sin disparadores ni claves ajenas).
set local session_replication_role = replica;
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_run constant uuid := gen_random_uuid(); v_f26 constant uuid := gen_random_uuid(); v_p constant uuid := gen_random_uuid();
  c43 constant uuid := gen_random_uuid(); c705 constant uuid := gen_random_uuid(); c477 constant uuid := gen_random_uuid(); c521 constant uuid := gen_random_uuid(); c572 constant uuid := gen_random_uuid();
  v_iva uuid; v_exento uuid; v_prev text; r record;
begin
  select id into v_iva from public.tax_rate where code = 'iva_general' and is_system and rate = 21 and valid_to is null;
  select id into v_exento from public.tax_rate where code = 'exento' and is_system and rate = 0 and treatment = 'exempt' and valid_to is null;
  insert into public.accounts (id, name, slug) values (v_acc, 'Gestoría de Prueba i2azfe', 'prueba-i2azfe-' || left(md5(random()::text), 6));
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Gestoría de Prueba i2azfe', 'Gestoría i2azfe', '00000000T');
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, origin) values (v_f26, v_acc, v_e, '2026', '2026-01-01', '2026-12-31', 'open', 'folvy');
  insert into public.import_run (id, account_id, company_id, program, kind, status, finished_at) values (v_run, v_acc, v_e, 'erp10', 'carga', 'dada_por_buena', now());
  insert into public.party (id, account_id, name, tax_id) values (v_p, v_acc, 'Cliente Inventado', '00000001X');
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (c43, v_acc, v_e, 'pymes', '43000001', '430', 'Cliente Inventado', 'own', 'manual'), (c705, v_acc, v_e, 'pymes', '70500000', '705', 'Prestaciones de servicios', 'own', 'manual'),
    (c477, v_acc, v_e, 'pymes', '47700021', '477', 'IVA repercutido 21 %', 'own', 'manual'), (c521, v_acc, v_e, 'pymes', '52100000', '521', 'Suplidos', 'own', 'manual'), (c572, v_acc, v_e, 'pymes', '57200002', '572', 'Banco de prueba', 'own', 'manual');
  create temp table _m on commit drop as
  select * from (values (1, date '2026-01-02', '2026/1/1', 100::numeric, 21::numeric, 0::numeric), (2, '2026-03-01', '2026/1/466', 0.01, 0, 113.51), (3, '2026-03-10', '2026/1/500', 80, 0, 0),
                        (4, '2026-03-21', '2026/1/522', 0.01, 0, 132.57), (5, '2026-08-20', '2026/1/2070', 0.01, 0, 241.69), (6, '2026-09-01', '2026/1/2100', 50, 10.50, 0)) z(n, dia, num, base, cuota, sup);
  alter table _m add id uuid default gen_random_uuid();
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, document_ref, external_program, external_series, external_number, external_year, import_run_id, status, validated_at, validated_by_name, chain_seq, hash)
  select m.id, v_acc, v_e, v_f26, 8, 100 + m.n, m.dia, m.num || '-Cliente Inventado', 'migrated', m.n::text, 'ERP10', '1', m.n::text, '2026', v_run, 'validado', now(), 'Prueba i2azfe', m.n, 'x' from _m m;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, party_id, tax_rate_id, tax_base, vat_book)
  select v_acc, v_e, m.id, 1, c705, 0, m.base, 'Inventado', null::uuid, case when m.cuota = 0 then v_exento end, case when m.cuota = 0 then m.base end, case when m.cuota = 0 then 'issued' end from _m m
  union all select v_acc, v_e, m.id, 2, c521, 0, m.sup, 'Inventado', null, null, null, null from _m m where m.sup <> 0
  union all select v_acc, v_e, m.id, 2, c477, 0, m.cuota, 'Inventado', null, v_iva, m.base, 'issued' from _m m where m.cuota <> 0
  union all select v_acc, v_e, m.id, 3, c43, m.base + m.cuota + m.sup, 0, 'Inventado', v_p, null, null, null from _m m;
  for r in select id from public.journal_entry where company_id = v_e order by chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
    perform public.conta_vat_book_desde_asiento(r.id);
  end loop;
  insert into public.customer_invoice (account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, customer, base, tax, total, entry_id, issued_by_name, import_run_id, import_pending)
  select v_acc, v_e, 'emitida', 'factura', 'traida', '20261', 2026, substring(m.num from '[0-9]+$')::int, m.num, m.dia, v_p, jsonb_build_object('nombre', 'Cliente Inventado', 'nif', '00000001X'), m.base, m.cuota, m.base + m.cuota + m.sup, m.id, 'ERP10 (traída)', v_run, 0 from _m m;
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(concat_ws('#',
    (select string_agg(to_jsonb(i)::text, ';' order by i.id) from public.customer_invoice i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg((to_jsonb(e) - 'updated_at')::text, ';' order by e.id) from public.journal_entry e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.chain_seq <= 6),
    (select string_agg(to_jsonb(l)::text, ';' order by l.id) from public.journal_line l join public.journal_entry e on e.id = l.entry_id where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.chain_seq <= 6),
    (select string_agg(to_jsonb(v)::text, ';' order by v.id) from public.vat_book_entry v where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')))
$$;
create temp table _h on commit drop as select pg_temp.huella() h;

-- 2 · Las guardas: PARA (arriba, su error). Si no para, la división por cero corta la prueba.
savepoint guarda;
set local session_replication_role = replica;
update public.vat_book_entry set tax_base = 0.02 where entry_id = (select id from _m where num = '2026/1/522');
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1900_i2azfe_centimo_al_21.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA i2azfe · 2: una de las tres cambiada: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
update public.journal_entry set concept = 'Cambiado sin encadenar' where id = (select id from _m where n = 1);
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1900_i2azfe_centimo_al_21.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA i2azfe · 2: la cadena rota: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;

-- 3 · Lo que deja.
\i supabase/migrations/20261223T1900_i2azfe_centimo_al_21.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_x text;
begin
  select string_agg(concat_ws(' ', m.num, v.tax_base, v.tax_rate, v.tax_amount, v.total, coalesce(v.qualification, v.exempt_cause)), ' · ' order by m.n) into v_x from _m m join public.vat_book_entry v on v.entry_id = m.id;
  if v_x is distinct from '2026/1/1 100.00 21.00 21.00 121.00 S1 · 2026/1/466 0.01 21.00 0.00 0.01 S1 · 2026/1/500 80.00 0.00 0.00 80.00 E1 · 2026/1/522 0.01 21.00 0.00 0.01 S1 · 2026/1/2070 0.01 21.00 0.00 0.01 S1 · 2026/1/2100 50.00 21.00 10.50 60.50 S1' then
    raise exception 'PRUEBA i2azfe · 3: el libro no es el que tiene que ser: %', v_x;
  end if;
  -- Lo mismo que haría la función de siempre desde el asiento, por si algún día se rehace el libro.
  create temp table _antes on commit drop as select entry_id, tax_base, tax_rate, tax_amount, total, qualification, exempt_cause, line_id, book, operation_key, issue_date, number, invoice_type from public.vat_book_entry where company_id = v_e;
  begin
    delete from public.vat_book_entry where company_id = v_e;
    perform public.conta_vat_book_desde_asiento(id) from _m;
    if exists (select * from _antes except select entry_id, tax_base, tax_rate, tax_amount, total, qualification, exempt_cause, line_id, book, operation_key, issue_date, number, invoice_type from public.vat_book_entry where company_id = v_e) then
      raise exception 'PRUEBA i2azfe · 3: el libro no es el que da el asiento.';
    end if;
    raise exception using errcode = 'ZZ001';
  exception when sqlstate 'ZZ001' then null; end;
  if public._conta_cadena_rota(v_e) <> 0 then raise exception 'PRUEBA i2azfe · 3: la cadena no cuadra.'; end if;
  if exists (select 1 from pg_trigger where tgrelid in ('public.journal_line'::regclass, 'public.journal_entry'::regclass) and tgenabled = 'D') then raise exception 'PRUEBA i2azfe · 3: un candado se ha quedado apagado.'; end if;
  raise notice 'PRUEBA i2azfe · 3: las tres al 21 %% con cuota 0 y lo demás igual.';
end $$;

-- 4 · Otra vez: PARA.
savepoint guarda;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1900_i2azfe_centimo_al_21.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA i2azfe · 4: otra vez: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;

-- 5 · La vuelta atrás, después de borrar un asiento anterior a las tres (la cadena se corre un sitio): también pasa.
savepoint corrida;
set local session_replication_role = replica;
delete from public.vat_book_entry where entry_id = (select id from _m where n = 1);
delete from public.journal_line where entry_id = (select id from _m where n = 1);
delete from public.journal_entry where id = (select id from _m where n = 1);
do $$ declare r record; v_prev text; begin
  for r in select id from public.journal_entry where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' order by chain_seq loop
    update public.journal_entry set chain_seq = chain_seq - 1, prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
end $$;
set local session_replication_role = origin;
\i supabase/vuelta-atras/20261223T1900_i2azfe_centimo_al_21.down.sql
do $$ begin
  if public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4') <> 0 or (select count(*) from public.vat_book_entry where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and exempt_cause = 'E1') <> 4 then
    raise exception 'PRUEBA i2azfe · 5: la vuelta atrás con la cadena corrida no lo deja bien.';
  end if;
end $$;
rollback to savepoint corrida;

-- 6 · La vuelta atrás, con un asiento validado después: todo como antes.
set local session_replication_role = replica;
insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status, validated_at, validated_by_name, chain_seq, hash)
select 'a2f00000-0000-4000-8000-000000000007', account_id, company_id, fiscal_year_id, 3, 7, '2026-12-10', 'Banco de prueba', 'bank', 'validado', now(), 'Prueba i2azfe', 7, 'x' from public.journal_entry where id = (select id from _m where n = 6);
update public.journal_entry e set prev_hash = a.hash, hash = public.journal_huella(a.hash, public.journal_entry_canonico(e.id))
  from public.journal_entry a where e.id = 'a2f00000-0000-4000-8000-000000000007' and a.id = (select id from _m where n = 6);
set local session_replication_role = origin;
\i supabase/vuelta-atras/20261223T1900_i2azfe_centimo_al_21.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_i2azfe_centimo') is not null then raise exception 'PRUEBA i2azfe · 6: la vuelta atrás tiene que quitar la tabla de respaldo.'; end if;
  if pg_temp.huella() <> (select h from _h) then raise exception 'PRUEBA i2azfe · 6: la vuelta atrás no lo deja como estaba.'; end if;
  if public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4') <> 0 then raise exception 'PRUEBA i2azfe · 6: la cadena no cuadra con el asiento de después.'; end if;
  raise notice 'PRUEBA i2azfe · 6: vuelta atrás: todo como antes.';
end $$;

rollback;

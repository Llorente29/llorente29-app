-- supabase/staging/sql/20261223_i2azfe_emitidas_fuera_del_libro_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T0900 (el cuadre cuenta las que solo llevan suplidos: conta_erp10_cuadre_sociedad_emitidas) y de la
-- 20261223T0910 (QBO · las 394 emitidas que no cuadraban con ERP10) y de sus vueltas atrás, con \i dentro de la transacción y ROLLBACK:
-- staging no cambia. La 0910 solo actúa en la empresa de QBO; aquí, DENTRO de la transacción, se crean la cuenta y la empresa con esos ids
-- y, en ellas, todo INVENTADO (T11), con los recuentos y las sumas medidos en producción el 22/12: 386 asientos traídos de ERP10 sin libro
-- (354 con IVA, 28 exentos, 4 de solo suplidos), 29 con su factura, 87 con la factura suelta (una de ellas, dos veces) y 270 sin ella; 7
-- facturas con el número de otra; y la 2026/1/2729 del cliente de antes.
-- Los caminos:
--   1. Sin la empresa de QBO, la 0910 no hace nada.
--   2. Las guardas: PARA sin tocar nada con una cuenta de cliente que no está a cero, con una factura de más y con la cadena rota.
--   3. La 0910: lo que deja (el libro, las fichas con el NIF que lleva ERP10, los números, la 2026/1/2729, la cadena) y lo que ve el cuadre.
--   4. Otra vez: PARA (el respaldo ya tiene filas).
--   5. La vuelta atrás: PARA si una de las facturas nuevas ya tiene un cobro; y con un asiento validado después y un PDF puesto a una de las 7,
--      todo como en el paso 0, y la cadena entera bien.
--   6. La vuelta atrás con otro asiento modificado (y vuelto a encadenar) después de la tanda: también pasa, y la cadena cuadra.
--
-- sin usuario: la 0910 es un cambio de datos que se aplica una vez con la tanda; la función de la 0900 solo la llama el servidor.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA i2azfe: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
\i supabase/migrations/20261223T0900_i2azfe_cn5a_solo_suplidos.sql

-- 1 · Sin la empresa de QBO, nada.
create temp table _p1 on commit drop as select (select count(*) from public.customer_invoice) ci, (select count(*) from public.vat_book_entry) vb;
\i supabase/migrations/20261223T0910_i2azfe_emitidas_fuera_del_libro.sql
do $$ begin
  if (select ci from _p1) <> (select count(*) from public.customer_invoice) or (select vb from _p1) <> (select count(*) from public.vat_book_entry)
     or exists (select 1 from public.conta_respaldo_i2azfe_emitidas) then
    raise exception 'PRUEBA i2azfe · 1: sin la empresa de QBO ha tocado algo.';
  end if;
  raise notice 'PRUEBA i2azfe · 1: sin la empresa de QBO, nada.';
end $$;
drop table public.conta_respaldo_i2azfe_emitidas;

-- 0 · Preparar (como postgres, sin disparadores ni claves ajenas) ------------------------------------------------------------
set local session_replication_role = replica;
create temp table _a on commit drop as
-- Con IVA: 350 de 10,00 € (11 con un céntimo más de cuota: el redondeo de ERP10), un abono de 10,00 € y una que completa las sumas medidas; y
-- 2 de octubre de 2026, de 70,00 €.
select gen_random_uuid() as id, n, date '2025-01-10' + (n * 610 / 352) as dia, 'iva' as clase,
       case when n = 1 then 22160.61 when n = 2 then -10 else 10 end::numeric as base,
       case when n = 1 then 4653.73 when n = 2 then -2.10 when n <= 13 then 2.11 else 2.10 end::numeric as cuota, 0::numeric as sup
  from generate_series(1, 352) n
union all select gen_random_uuid(), n, date '2026-10-10', 'iva', 70, 14.70, 0 from generate_series(353, 354) n
union all select gen_random_uuid(), n, date '2025-02-01' + (n - 354) * 10, 'exenta', case when n = 355 then 0.01 else 50 end, 0, case when n = 355 then 113.51 else 0 end from generate_series(355, 382) n
union all select gen_random_uuid(), n, date '2025-03-01' + (n - 382) * 20, 'suplido', 0, 0, 100.26 from generate_series(383, 386) n;
alter table _a add como text, add cli int, add num text, add y int;
update _a set y = extract(year from dia), num = extract(year from dia)::int || '/1/' || n,
  como = case when clase = 'iva' and n % 4 = 0 and n <= 340 then 'suelta' when clase = 'iva' then 'nueva'
              when n in (381, 385) then 'suelta' when n = 386 then 'nueva' else 'tenía' end;
-- Los clientes: el 1, con el mismo NIF en ERP10 y en la ficha; el 2, con otro NIF en ERP10 (por eso no casaron); el 3, sin ninguna factura casada.
update _a set cli = case when como = 'suelta' then 2 when como = 'nueva' and n % 8 = 1 then 2 else 1 end;
update _a set cli = 3 where n in (select n from _a where como = 'nueva' and cli = 1 and n > 20 order by n limit 11);

do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_run constant uuid := gen_random_uuid(); v_f25 uuid := gen_random_uuid(); v_f26 uuid := gen_random_uuid();
  v_vieja constant uuid := '5aba93f6-e2e7-4174-ade5-4a69eda71324'; v_nueva constant uuid := '597f3bf4-51df-4f61-b8ff-250239b478be';
  p uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), v_vieja, v_nueva];
  c uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  c705 uuid := gen_random_uuid(); c477 uuid := gen_random_uuid(); c521 uuid := gen_random_uuid(); c572 uuid := gen_random_uuid();
  v_iva uuid; r record; v_prev text; v_id uuid; k int;
begin
  if (select array[count(*) filter (where como = 'suelta'), count(*) filter (where como = 'nueva'), count(*) filter (where como = 'tenía')] from _a) <> array[87, 270, 29]::bigint[] then
    raise exception 'PRUEBA i2azfe · 0: los datos inventados no tienen los recuentos medidos: %', (select jsonb_object_agg(como, n) from (select como, count(*) n from _a group by 1) z);
  end if;
  select id into v_iva from public.tax_rate where code = 'iva_general' and is_system and rate = 21 and valid_to is null;
  insert into public.accounts (id, name, slug) values (v_acc, 'Gestoría de Prueba i2azfe', 'prueba-i2azfe-' || left(md5(random()::text), 6));
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Gestoría de Prueba i2azfe', 'Gestoría i2azfe', '00000000T');
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, origin) values
    (v_f25, v_acc, v_e, '2025', '2025-01-01', '2025-12-31', 'open', 'folvy'), (v_f26, v_acc, v_e, '2026', '2026-01-01', '2026-12-31', 'open', 'folvy');
  insert into public.import_run (id, account_id, company_id, program, kind, status, finished_at) values (v_run, v_acc, v_e, 'erp10', 'carga', 'dada_por_buena', now());
  for k in 1..5 loop
    insert into public.party (id, account_id, name, tax_id) values (p[k], v_acc, 'Cliente Inventado ' || k, '0000000' || k || 'X');
    insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source)
    values (c[k], v_acc, v_e, 'pymes', '4300000' || k, '430', 'Cliente Inventado ' || k, 'own', 'manual');
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (v_acc, v_e, c[k], 'customer', p[k]::text, 'principal', 'manual');
  end loop;
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (c705, v_acc, v_e, 'pymes', '70500000', '705', 'Prestaciones de servicios', 'own', 'manual'), (c477, v_acc, v_e, 'pymes', '47700021', '477', 'IVA repercutido 21 %', 'own', 'manual'),
    (c521, v_acc, v_e, 'pymes', '52100000', '521', 'Suplidos', 'own', 'manual'), (c572, v_acc, v_e, 'pymes', '57200002', '572', 'Banco de prueba', 'own', 'manual');

  -- Un asiento del banco delante; los 386; 7 bien casados pero con el número de otra; las del cliente 1 y del 773, bien; y la 2026/1/2729.
  create temp table _m on commit drop as
  select id, 100 + n as doc, dia, num, num as fnum, cli, base, cuota, sup, false as marcado, como, false as repetida from _a
  union all select gen_random_uuid(), 900 + g, date '2025-01-15' + g, '2025/3/' || (100 + g), '2025/3/' || (200 + g), 1, 10, 2.10, 0, true, 'mal', true from generate_series(1, 7) g
  union all select gen_random_uuid(), 920 + g, date '2025-01-15' + g, '2025/3/' || (200 + g), '2025/3/' || (200 + g), 1, 10, 2.10, 0, true, 'bien', true from generate_series(1, 7) g
  union all select gen_random_uuid(), 950, date '2025-06-01', '2025/1/950', '2025/1/950', 1, 100, 21, 0, true, 'bien', false
  union all select gen_random_uuid(), 951, date '2026-05-01', '2026/1/951', '2026/1/951', 5, 100, 21, 0, true, 'bien', false
  union all select gen_random_uuid(), 2916, date '2026-10-20', '2026/1/2729', '2026/1/2729', 4, 50, 10.50, 0, true, 'drx', false;
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, document_ref, external_program, external_series, external_number, external_year, import_run_id, status, validated_at, validated_by_name, chain_seq, hash)
  select m.id, v_acc, v_e, case when m.dia < '2026-01-01' then v_f25 else v_f26 end, 8, m.doc, m.dia, m.num || '-Cliente Inventado ' || m.cli, 'migrated', m.doc::text, 'ERP10', '1', m.doc::text, extract(year from m.dia)::text,
         v_run, 'validado', now(), 'Prueba i2azfe', 1 + row_number() over (order by m.dia, m.doc), 'x' from _m m;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, party_id, tax_rate_id, tax_base, vat_book)
  select v_acc, v_e, m.id, 1, c705, 0, m.base, null::uuid, null::uuid, null::numeric, null from _m m where m.base <> 0
  union all select v_acc, v_e, m.id, 2, c521, 0, m.sup, null, null, null, null from _m m where m.sup <> 0
  union all select v_acc, v_e, m.id, 3, c477, 0, m.cuota, null, case when m.marcado then v_iva end, case when m.marcado then m.base end, case when m.marcado then 'issued' end from _m m where m.cuota <> 0
  union all select v_acc, v_e, m.id, 4, c[m.cli], m.base + m.cuota + m.sup, 0, p[m.cli], null, null, null from _m m;
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status, validated_at, validated_by_name, chain_seq, hash) values
    ('a2f00000-0000-4000-8000-000000000001', v_acc, v_e, v_f25, 3, 1, '2025-01-02', 'Banco de prueba', 'bank', 'validado', now(), 'Prueba i2azfe', 1, 'x'),
    ('a2f00000-0000-4000-8000-000000000002', v_acc, v_e, v_f26, 3, 2, '2026-10-31', 'Todo cobrado', 'bank', 'validado', now(), 'Prueba i2azfe', 1000, 'x');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit) values
    (v_acc, v_e, 'a2f00000-0000-4000-8000-000000000001', 1, c572, 10, 0), (v_acc, v_e, 'a2f00000-0000-4000-8000-000000000001', 2, c521, 0, 10);
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
  select v_acc, v_e, 'a2f00000-0000-4000-8000-000000000002', m.cli, c[m.cli], 0, sum(m.base + m.cuota + m.sup) from _m m group by m.cli;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
  select v_acc, v_e, 'a2f00000-0000-4000-8000-000000000002', 9, c572, sum(m.base + m.cuota + m.sup), 0 from _m m;
  v_prev := null;
  for r in select e.id from public.journal_entry e where e.company_id = v_e order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
  for r in select id from _m where marcado loop perform public.conta_vat_book_desde_asiento(r.id); end loop;

  -- Las fichas: enlazadas (con el NIF de la ficha del cliente), o sueltas (con el que lleva ERP10; en una, vacío; y otra, dos veces).
  insert into public.customer_invoice (account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, customer, base, tax, total, entry_id,
                                       issued_by_name, import_run_id, import_mark, import_pending, import_repeated)
  select v_acc, v_e, 'emitida', 'factura', 'traida', replace(regexp_replace(m.fnum, '/[0-9]+$', ''), '/', ''), extract(year from m.dia)::int, substring(m.fnum from '[0-9]+$')::int, m.fnum, m.dia,
         case when m.como = 'suelta' and m.doc % 3 = 0 then p[1] when m.como = 'suelta' then null else p[m.cli] end,
         case when m.como = 'suelta' then jsonb_build_object('nombre', 'Como en ERP10', 'nif', case when m.num = '2025/1/4' then null else '09999999X' end)
              else jsonb_build_object('nombre', 'Cliente Inventado ' || m.cli, 'nif', '0000000' || m.cli || 'X') end,
         m.base, m.cuota, m.base + m.cuota + m.sup, case when m.como = 'suelta' then null else m.id end, 'ERP10 (traída)', v_run,
         case when m.como = 'suelta' then 'sin_casar' end, case when m.como = 'suelta' then null else 0 end, m.repetida or (m.como = 'suelta' and m.doc = 108)
    from _m m cross join generate_series(1, 2) g where m.como <> 'nueva' and (g = 1 or (m.como = 'suelta' and m.doc = 108));
  update public.customer_invoice set id = 'bf7bb3fb-53e7-4b8a-8dfe-6ae19bcd50e8' where company_id = v_e and number_text = '2026/1/2729';
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(concat_ws('#',
    (select string_agg(to_jsonb(i)::text, ';' order by i.id) from public.customer_invoice i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg((to_jsonb(e) - 'updated_at')::text, ';' order by e.id) from public.journal_entry e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.chain_seq <= 1000),
    (select string_agg(to_jsonb(l)::text, ';' order by l.id) from public.journal_line l join public.journal_entry e on e.id = l.entry_id where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.chain_seq <= 1000),
    (select string_agg(to_jsonb(v)::text, ';' order by v.id) from public.vat_book_entry v where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(h)::text, ';' order by h.id) from public.customer_invoice_event h where h.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')))
$$;
create temp table _h on commit drop as select pg_temp.huella() h;

-- 2 · Las guardas: PARA (arriba, su error) sin tocar nada. Si no para, la división por cero corta la prueba. --------------------
savepoint guarda;
set local session_replication_role = replica;
update public.journal_line set credit = credit - 1 where entry_id = 'a2f00000-0000-4000-8000-000000000002' and position = 2;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T0910_i2azfe_emitidas_fuera_del_libro.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA i2azfe · 2: una cuenta de cliente que no está a cero: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
update public.customer_invoice set number_text = '2025/1/9999', number = 9999 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and number_text = '2025/1/12';
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T0910_i2azfe_emitidas_fuera_del_libro.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA i2azfe · 2: una factura suelta que ya no casa: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
update public.journal_entry set concept = 'Banco de prueba (cambiado sin encadenar)' where id = 'a2f00000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T0910_i2azfe_emitidas_fuera_del_libro.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA i2azfe · 2: la cadena rota: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
create or replace function public.conta_iva_presentado(p_company uuid, p_fecha date) returns jsonb language sql stable security definer set search_path = public
as $f$ select case when p_fecha = date '2025-07-01' then '{"periodo":"3T"}'::jsonb end $f$;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T0910_i2azfe_emitidas_fuera_del_libro.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA i2azfe · 2: el 303 de uno de esos trimestres, presentado en Sumied: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
do $$ begin
  if pg_temp.huella() <> (select h from _h) then raise exception 'PRUEBA i2azfe · 2: las guardas han dejado algo cambiado.'; end if;
end $$;

-- 3 · La 0910. --------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261223T0910_i2azfe_emitidas_fuera_del_libro.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v record; n int; x jsonb;
begin
  -- El libro: 354 con IVA y 28 exentas, por las sumas medidas; de las exentas, ninguna cuota.
  select count(*) filter (where vb.tax_rate = 21) con, sum(vb.tax_base) filter (where vb.tax_rate = 21) base, sum(vb.tax_amount) cuota, count(*) filter (where vb.exempt_cause = 'E1' and vb.tax_amount = 0) exentas
    into v from public.vat_book_entry vb join _a a on a.id = vb.entry_id where vb.book = 'issued';
  if v.con <> 354 or v.base <> 25790.61 or v.cuota <> 5416.14 or v.exentas <> 28 then raise exception 'PRUEBA i2azfe · 3: el libro no ha quedado bien: %', to_jsonb(v); end if;
  -- El abono, en negativo a los dos lados; la exenta con suplido, solo su venta.
  if not exists (select 1 from public.vat_book_entry vb join _a a on a.id = vb.entry_id where a.n = 2 and vb.tax_base = -10 and vb.tax_amount = -2.10)
     or not exists (select 1 from public.vat_book_entry vb join _a a on a.id = vb.entry_id where a.n = 355 and vb.tax_base = 0.01 and vb.tax_amount = 0) then
    raise exception 'PRUEBA i2azfe · 3: el abono o la exenta con suplido no están bien en el libro.';
  end if;
  -- Las fichas: una por asiento, nada pendiente; el NIF, el de ERP10: en las del cliente 2, el de sus sueltas y no el de su ficha; en las del 3,
  -- el de la ficha; y la suelta sin NIF sigue sin él.
  select count(*) into n from _a a join public.customer_invoice i on i.entry_id = a.id
   where i.number_text = a.num and i.issue_date = a.dia and i.total = a.base + a.cuota + a.sup and i.import_pending = 0 and i.import_mark is null and i.party_id is not null;
  if n <> 386 then raise exception 'PRUEBA i2azfe · 3: % de 386 asientos con su factura.', n; end if;
  if exists (select 1 from _a a join public.customer_invoice i on i.entry_id = a.id
              where coalesce(i.customer->>'nif', '') <> case when a.num = '2025/1/4' then '' when a.cli = 2 and not (a.como = 'nueva' and a.n in (1, 9)) then '09999999X' when a.cli = 2 then coalesce(i.customer->>'nif', '')
                                                             else '0000000' || a.cli || 'X' end) then
    raise exception 'PRUEBA i2azfe · 3: una factura no lleva el NIF que tiene en ERP10.';
  end if;
  -- Cada una, en la ficha del cliente de su cuenta (también las sueltas que estaban en la de otro).
  if exists (select 1 from _a a join public.customer_invoice i on i.entry_id = a.id join public.company_account c on c.company_id = v_e and c.code = '4300000' || a.cli
               join public.company_account_link k on k.company_account_id = c.id and k.role = 'principal' where i.party_id::text <> k.entity_id) then
    raise exception 'PRUEBA i2azfe · 3: una factura no está en la ficha del cliente de su cuenta.';
  end if;
  -- La suelta que estaba dos veces: una enlazada y la otra, como estaba.
  if (select array[count(*) filter (where entry_id is not null), count(*) filter (where entry_id is null and import_mark = 'sin_casar')] from public.customer_invoice where company_id = v_e and number_text = '2025/1/8') <> array[1, 1]::bigint[] then
    raise exception 'PRUEBA i2azfe · 3: la factura suelta que estaba dos veces no ha quedado con una enlazada.';
  end if;
  -- Los números y la 2026/1/2729.
  select count(*) into n from public.customer_invoice i join _m m on m.id = i.entry_id where m.como = 'mal' and i.number_text = m.num and i.number = substring(m.num from '[0-9]+$')::int and i.series_code = '20253';
  if n <> 7 then raise exception 'PRUEBA i2azfe · 3: % de 7 números corregidos.', n; end if;
  if not exists (select 1 from public.customer_invoice where id = 'bf7bb3fb-53e7-4b8a-8dfe-6ae19bcd50e8' and party_id = '597f3bf4-51df-4f61-b8ff-250239b478be' and customer->>'nif' = '00000005X' and total = 60.50) then
    raise exception 'PRUEBA i2azfe · 3: la 2026/1/2729 no tiene el cliente nuevo.';
  end if;
  if (select count(*) from public.customer_invoice_event where company_id = v_e) <> 8 then raise exception 'PRUEBA i2azfe · 3: el historial de las 8 corregidas no está.'; end if;
  if public._conta_cadena_rota(v_e) <> 0 then raise exception 'PRUEBA i2azfe · 3: la cadena no cuadra.'; end if;
  if (select count(*) from public.conta_respaldo_i2azfe_emitidas where tabla = 'journal_line') <> 382 then raise exception 'PRUEBA i2azfe · 3: el respaldo no tiene los 382 apuntes.'; end if;
  -- Lo que ve el cuadre (0900): ninguna fuera del libro; las de solo suplidos, con su total y sin tramos; la que no lleva NIF en ERP10, sin él.
  x := public.conta_erp10_cuadre_sociedad_emitidas(v_e, '2025-01-01', '2026-12-31');
  if exists (select 1 from jsonb_array_elements(x) f where (f->>'fueraDelLibro')::boolean) or jsonb_array_length(x) <> 386 + 7 + 7 + 3 then
    raise exception 'PRUEBA i2azfe · 3: el cuadre ve % facturas, % fuera del libro.', jsonb_array_length(x), (select count(*) from jsonb_array_elements(x) f where (f->>'fueraDelLibro')::boolean);
  end if;
  if (select count(*) from jsonb_array_elements(x) f where f->'tramos' = '[]' and (f->>'total')::int = 10026) <> 4
     or (select f->>'nif' from jsonb_array_elements(x) f where f->>'factura' = '2025/1/4') <> '' then
    raise exception 'PRUEBA i2azfe · 3: el cuadre no ve bien las de solo suplidos, o tapa un NIF vacío.';
  end if;
  raise notice 'PRUEBA i2azfe · 3: 386 asientos con su factura, 382 en el libro, 7 números, la 2026/1/2729, la cadena entera y el cuadre sin ninguna fuera.';
end $$;

-- 4 · Otra vez. -------------------------------------------------------------------------------------------------------------
create temp table _h2 on commit drop as select pg_temp.huella() h;
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T0910_i2azfe_emitidas_fuera_del_libro.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
select 'PRUEBA i2azfe · 4: otra vez: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
do $$ begin if pg_temp.huella() <> (select h from _h2) then raise exception 'PRUEBA i2azfe · 4: la segunda vez ha cambiado algo.'; end if; end $$;

-- 5 y 6 · La vuelta atrás. ---------------------------------------------------------------------------------------------------
savepoint cobrada;
insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount)
select i.account_id, i.company_id, i.id, '2026-12-22', 1 from public.customer_invoice i join _a a on a.id = i.entry_id where a.n = 3;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261223T0910_i2azfe_emitidas_fuera_del_libro.down.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint cobrada;
select 'PRUEBA i2azfe · 5: con un cobro en una de las nuevas: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;

savepoint modificado;
set local session_replication_role = replica;
update public.journal_entry set concept = 'Todo cobrado (modificado)' where id = 'a2f00000-0000-4000-8000-000000000002';
update public.journal_entry e set hash = public.journal_huella(e.prev_hash, public.journal_entry_canonico(e.id)) where e.id = 'a2f00000-0000-4000-8000-000000000002';
set local session_replication_role = origin;
\i supabase/vuelta-atras/20261223T0910_i2azfe_emitidas_fuera_del_libro.down.sql
do $$ begin
  if public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4') <> 0 or exists (select 1 from public.vat_book_entry vb join _a a on a.id = vb.entry_id) then
    raise exception 'PRUEBA i2azfe · 6: con otro asiento modificado, la vuelta atrás no deja la cadena bien.';
  end if;
  raise notice 'PRUEBA i2azfe · 6: con otro asiento modificado después, la vuelta atrás pasa y la cadena cuadra.';
end $$;
rollback to savepoint modificado;

set local session_replication_role = replica;
insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status, validated_at, validated_by_name, chain_seq, hash)
select 'a2f00000-0000-4000-8000-000000000003', account_id, company_id, fiscal_year_id, 3, 3, '2026-12-10', 'Banco de prueba 3', 'bank', 'validado', now(), 'Prueba i2azfe', 1001, 'x'
  from public.journal_entry where id = 'a2f00000-0000-4000-8000-000000000002';
update public.journal_entry e set prev_hash = a.hash, hash = public.journal_huella(a.hash, public.journal_entry_canonico(e.id))
  from public.journal_entry a where e.id = 'a2f00000-0000-4000-8000-000000000003' and a.id = 'a2f00000-0000-4000-8000-000000000002';
update public.customer_invoice i set pdf_path = 'prueba.pdf', pdf_sha256 = md5('a') || md5('b'), pdf_bytes = 10 from _m m where m.id = i.entry_id and m.como = 'mal';
insert into public.journal_entry_document (account_id, company_id, entry_id, kind, storage_path, file_name, sha256, size_bytes, created_at)
select 'f4e8032d-510a-4e57-914c-4b67732d8655', '58e574ec-012a-4483-9f5b-3501cc023ba4', m.id, 'factura_expedida', 'prueba-' || m.id || '.pdf', 'prueba.pdf', md5('a') || md5('b'), 10, now() + interval '1 minute' from _m m where m.como = 'mal';
set local session_replication_role = origin;
\i supabase/vuelta-atras/20261223T0910_i2azfe_emitidas_fuera_del_libro.down.sql
\i supabase/vuelta-atras/20261223T0900_i2azfe_cn5a_solo_suplidos.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_i2azfe_emitidas') is not null then raise exception 'PRUEBA i2azfe · 5: la vuelta atrás tiene que quitar la tabla de respaldo.'; end if;
  if pg_temp.huella() <> (select h from _h) then raise exception 'PRUEBA i2azfe · 5: la vuelta atrás no lo deja como estaba.'; end if;
  if exists (select 1 from public.journal_entry_document where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then raise exception 'PRUEBA i2azfe · 5: queda el PDF puesto después.'; end if;
  if public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4') <> 0 then raise exception 'PRUEBA i2azfe · 5: la cadena no cuadra con el asiento de después.'; end if;
  if (select count(*) from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_emitidas('58e574ec-012a-4483-9f5b-3501cc023ba4', '2025-01-01', '2026-12-31')) f where (f->>'fueraDelLibro')::boolean) <> 386 then
    raise exception 'PRUEBA i2azfe · 5: la función del cuadre no ha vuelto a la de antes.';
  end if;
  raise notice 'PRUEBA i2azfe · 5: vuelta atrás: todo como antes, sin la tabla de respaldo, y el asiento de después encadenado detrás.';
end $$;

rollback;

-- supabase/staging/sql/20261223_z4r10c_recibidas_fuera_del_libro_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T1240 (QBO · las 91 compras que no estaban como en ERP10) y de su vuelta atrás, con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. La 1240 solo actúa en la empresa de QBO; aquí, DENTRO de la transacción, se crean la cuenta y la
-- empresa con esos ids y, en ellas, todo INVENTADO (T11), con los recuentos y las sumas medidos en producción el 22/12: 91 asientos traídos de
-- ERP10 (32 autoliquidados, 47 con IVA, 19 de ellos con varios apuntes y uno en negativo, y 12 sin IVA); 11 con su factura, 71 con la factura
-- suelta, 4 con ella en otro asiento y 5 sin ella; y el 2/390, que no se toca.
-- Los caminos:
--   1. Sin la empresa de QBO, la 1240 no hace nada.
--   2. Las guardas: PARA sin tocar nada con una factura de más, con un tramo que no casa, con una cuenta sin pagar, con la cadena rota y con
--      el 303 presentado.
--   3. La 1240: lo que deja (el libro, las fichas, la cadena, lo pendiente sin tocar, el 2/390 como estaba) y el 303.
--   4. Otra vez: PARA (el respaldo ya tiene filas).
--   5. La vuelta atrás: PARA con el 303 presentado o si una de las nuevas ya tiene un pago; y, sin eso, todo como en el paso 0.
--
-- sin usuario: es un cambio de datos que se aplica una vez con la tanda.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA z4r10c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Sin la empresa de QBO, nada.
create temp table _p1 on commit drop as select (select count(*) from public.supplier_invoice) si, (select count(*) from public.vat_book_entry) vb;
\i supabase/migrations/20261223T1240_z4r10c_recibidas_fuera_del_libro.sql
do $$ begin
  if (select si from _p1) <> (select count(*) from public.supplier_invoice) or (select vb from _p1) <> (select count(*) from public.vat_book_entry)
     or exists (select 1 from public.conta_respaldo_z4r10c_recibidas) then
    raise exception 'PRUEBA z4r10c · 1: sin la empresa de QBO ha tocado algo.';
  end if;
  raise notice 'PRUEBA z4r10c · 1: sin la empresa de QBO, nada.';
end $$;
drop table public.conta_respaldo_z4r10c_recibidas;

-- 0 · Preparar (como postgres, sin disparadores ni claves ajenas) ------------------------------------------------------------
set local session_replication_role = replica;
create temp table _a on commit drop as
select gen_random_uuid() as id, n, case when n <= 32 then 'auto' when n <= 79 then 'iva' else 'exenta' end as clase,
       case when n between 33 and 43 then 'tenía' when n in (53, 80, 81, 82) then 'movida' when n in (2, 54, 55, 83, 84) then 'nueva' else 'suelta' end as como,
       case when n in (2, 54, 55, 84) then 'N' || n when n = 83 then 'FACTURA' when n = 53 then 'A200' else 'F-' || n end as num,
       case when n = 32 or n between 75 and 79 then date '2026-10-10'
            when row_number() over (order by n in (32, 75, 76, 77, 78, 79), n % 2, n) <= 44 then date '2025-01-10' + n * 3 else date '2026-01-10' + n * 2 end as dia
  from generate_series(1, 91) n;
-- Los apuntes de IVA: 1 por asiento, y 19 con dos o tres (al 21, al 10, al 4 y uno en negativo).
create temp table _t on commit drop as
select n, 1 as k, 21 as pct, case n when 1 then 12228.76 when 52 then 13451.00 else case when n between 75 and 79 then 70.76 else 100 end end::numeric as base,
       case n when 1 then 2568.04 when 52 then 2824.71 else case when n between 75 and 79 then 14.86 else 21 end end::numeric as cuota from generate_series(1, 79) n
union all select n, 2, 10, 10, 1 from generate_series(33, 44) n
union all select n, 2, 21, -5, -1.05 from generate_series(45, 51) n
union all select n, 3, 4, 25, 1 from generate_series(45, 51) n
union all select n, 1, 0, 50, 0 from generate_series(80, 91) n;

do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_run constant uuid := gen_random_uuid(); v_f24 uuid := gen_random_uuid(); v_f25 uuid := gen_random_uuid(); v_f26 uuid := gen_random_uuid();
  s uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];   -- el 1, el de fuera (2) y una ficha repetida del 1 (3)
  c40 uuid[] := array[gen_random_uuid(), gen_random_uuid()];
  c629 uuid := gen_random_uuid(); c472 uuid := gen_random_uuid(); c477 uuid := gen_random_uuid(); c572 uuid := gen_random_uuid();
  v_21 uuid; r record; v_prev text;
begin
  select id into v_21 from public.tax_rate where code = 'iva_general' and is_system and rate = 21 and valid_to is null;
  insert into public.accounts (id, name, slug) values (v_acc, 'Gestoría de Prueba z4r10c', 'prueba-z4r10c-' || left(md5(random()::text), 6));
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Gestoría de Prueba z4r10c', 'Gestoría z4r10c', '00000000T');
  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, origin) values
    (v_f24, v_acc, v_e, '2024', '2024-01-01', '2024-12-31', 'open', 'folvy'), (v_f25, v_acc, v_e, '2025', '2025-01-01', '2025-12-31', 'open', 'folvy'), (v_f26, v_acc, v_e, '2026', '2026-01-01', '2026-12-31', 'open', 'folvy');
  insert into public.import_run (id, account_id, company_id, program, kind, status, finished_at) values (v_run, v_acc, v_e, 'erp10', 'carga', 'dada_por_buena', now());
  insert into public.supplier (id, account_id, name, tax_id) values (s[1], v_acc, 'Proveedor Inventado 1', 'B00000010'), (s[2], v_acc, 'Proveedor Inventado de Fuera', null), (s[3], v_acc, 'PROVEEDOR INVENTADO 1', null);
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (c40[1], v_acc, v_e, 'pymes', '40000001', '400', 'Proveedor Inventado 1', 'own', 'manual'), (c40[2], v_acc, v_e, 'pymes', '40000002', '400', 'Proveedor Inventado de Fuera', 'own', 'manual'),
    (c629, v_acc, v_e, 'pymes', '62900000', '629', 'Otros servicios', 'own', 'manual'), (c472, v_acc, v_e, 'pymes', '47200021', '472', 'IVA soportado 21 %', 'own', 'manual'),
    (c477, v_acc, v_e, 'pymes', '47700021', '477', 'IVA repercutido 21 %', 'own', 'manual'), (c572, v_acc, v_e, 'pymes', '57200002', '572', 'Banco de prueba', 'own', 'manual');
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values
    (v_acc, v_e, c40[1], 'supplier', s[1]::text, 'principal', 'manual'), (v_acc, v_e, c40[2], 'supplier', s[2]::text, 'principal', 'manual');

  -- Los 91; el de otra factura del mismo importe que tiene la ficha del 53 (en el libro); el 2/390; uno de 2024 con el número «FACTURA»; y los
  -- tres pagos que tienen la ficha de su factura.
  create temp table _m on commit drop as
  select a.id, a.n as doc, a.dia, a.num, a.clase, false as marcado from _a a
  union all select gen_random_uuid(), 900, date '2026-02-01', 'A100', 'iva', true
  union all select gen_random_uuid(), 390, date '2026-10-01', 'R-390', 'iva', false
  union all select gen_random_uuid(), 901, date '2024-11-04', 'FACTURA', 'exenta', false;
  insert into _t values (900, 1, 21, 100, 21), (390, 1, 21, 100, 21), (901, 1, 0, 50, 0);
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, document_ref, external_program, external_series, external_number, external_year, import_run_id, status, validated_at, validated_by_name, chain_seq, hash)
  select m.id, v_acc, v_e, case extract(year from m.dia)::int when 2024 then v_f24 when 2025 then v_f25 else v_f26 end, 2, m.doc, m.dia, m.num || '-Proveedor Inventado', 'migrated', m.doc::text, 'ERP10', '2', m.doc::text, extract(year from m.dia)::text,
         v_run, 'validado', now(), 'Prueba z4r10c', 3 + row_number() over (order by m.dia, m.doc), 'x' from _m m;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, tax_rate_id, tax_base, vat_book, vat_deductible)
  select v_acc, v_e, m.id, 1, c629, sum(t.base), 0, null::uuid, null::numeric, null, null from _m m join _t t on t.n = m.doc group by m.id
  union all select v_acc, v_e, m.id, 1 + t.k, c472, t.cuota, 0, case when m.marcado then v_21 end, case when m.marcado then t.base end, case when m.marcado then 'received' end, case when m.marcado then 'yes' end
    from _m m join _t t on t.n = m.doc where t.cuota <> 0
  union all select v_acc, v_e, m.id, 8, c477, 0, sum(t.cuota), null, null, null, null from _m m join _t t on t.n = m.doc where m.clase = 'auto' group by m.id
  union all select v_acc, v_e, m.id, 9, case when m.clase = 'auto' then c40[2] else c40[1] end, 0, sum(t.base) + case when m.clase = 'auto' then 0 else sum(t.cuota) end, null, null, null, null
    from _m m join _t t on t.n = m.doc group by m.id, m.clase;
  -- Todo pagado: de uno en uno los tres que tienen ficha, y el resto junto.
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, external_program, external_series, external_number, external_year, import_run_id, status, validated_at, validated_by_name, chain_seq, hash)
  select ('a2f00000-0000-4000-8000-0000000000' || n)::uuid, v_acc, v_e, v_f25, 3, n, date '2025-01-02', 'F-' || n || '-Proveedor Inventado', 'migrated', 'ERP10', '3', n::text, '2025', v_run, 'validado', now(), 'Prueba z4r10c', n - 79, 'x' from generate_series(80, 82) n
  union all select 'a2f00000-0000-4000-8000-000000000001', v_acc, v_e, v_f26, 3, 1, date '2026-10-31', 'Todo pagado', 'bank', null, null, null, null, null, 'validado', now(), 'Prueba z4r10c', 1000, 'x';
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
  select v_acc, v_e, ('a2f00000-0000-4000-8000-0000000000' || n)::uuid, 1, c40[1], 50, 0 from generate_series(80, 82) n
  union all select v_acc, v_e, ('a2f00000-0000-4000-8000-0000000000' || n)::uuid, 2, c572, 0, 50 from generate_series(80, 82) n;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
  select v_acc, v_e, 'a2f00000-0000-4000-8000-000000000001', k, c40[k], x.debe, 0 from generate_series(1, 2) k
    cross join lateral (select sum(l.credit - l.debit) as debe from public.journal_line l where l.company_account_id = c40[k]) x;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
  select v_acc, v_e, 'a2f00000-0000-4000-8000-000000000001', 9, c572, 0, sum(l.debit) from public.journal_line l where l.entry_id = 'a2f00000-0000-4000-8000-000000000001';
  v_prev := null;
  for r in select e.id from public.journal_entry e where e.company_id = v_e order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
  for r in select id from _m where marcado loop perform public.conta_vat_book_desde_asiento(r.id); end loop;

  -- Las fichas: la de su asiento; suelta (algunas en la repetida, unas pagadas y otras por pagar o sin nada puesto); o en otro asiento.
  insert into public.supplier_invoice (id, code, account_id, company_id, supplier_id, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, journal_entry_id,
                                       needs_review, created_by_name, issuer_name, issuer_tax_id, import_run_id, import_mark, import_pending)
  select gen_random_uuid(), 'Z4-' || m.doc, v_acc, v_e, case when m.clase = 'auto' then s[2] when a.como = 'suelta' and m.doc % 3 = 0 then s[3] else s[1] end, m.num,
         m.dia - case when a.como = 'tenía' then 0 else 5 end, case when a.como = 'suelta' and m.doc % 2 = 0 then 'aprobada' else 'pagada' end, 'traida', x.base, x.cuota,
         x.base + case when m.clase = 'auto' then 0 else x.cuota end,
         case when m.doc = 901 or a.como = 'tenía' then m.id when m.doc = 53 then (select id from _m where doc = 900) when a.como = 'movida' then ('a2f00000-0000-4000-8000-0000000000' || m.doc)::uuid end,
         false, 'ERP10 (traída)', 'Como en ERP10', case when m.clase = 'auto' then null else 'B00000010' end, v_run,
         case when m.doc in (900, 390) or a.como = 'suelta' then 'sin_casar' end, case when a.como = 'suelta' and m.doc % 4 = 0 then null when a.como = 'suelta' and m.doc % 2 = 0 then x.base else 0 end
    from _m m left join _a a on a.id = m.id cross join lateral (select sum(t.base) as base, sum(t.cuota) as cuota from _t t where t.n = m.doc) x
   where a.como is distinct from 'nueva';
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount, import_position)
  select v_acc, i.id, t.pct, t.base, t.cuota, t.k from public.supplier_invoice i join _t t on 'Z4-' || t.n = i.code where i.company_id = v_e;
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(concat_ws('#',
    (select string_agg(to_jsonb(i)::text, ';' order by i.id) from public.supplier_invoice i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(t)::text, ';' order by t.id) from public.supplier_invoice_tax t where t.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'),
    (select string_agg((to_jsonb(e) - 'updated_at')::text, ';' order by e.id) from public.journal_entry e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(l)::text, ';' order by l.id) from public.journal_line l where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(v)::text, ';' order by v.id) from public.vat_book_entry v where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')))
$$;
create temp table _h on commit drop as select pg_temp.huella() h;
create temp table _antes on commit drop as select id, code, status, import_pending, journal_entry_id from public.supplier_invoice where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';

-- 2 · Las guardas: PARA (arriba, su error) sin tocar nada. Si no para, la división por cero corta la prueba. --------------------
savepoint guarda;
set local session_replication_role = replica;
update public.supplier_invoice set invoice_number = 'F-9999' where code = 'Z4-3' and company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1240_z4r10c_recibidas_fuera_del_libro.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA z4r10c · 2: una factura suelta que ya no casa: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
update public.supplier_invoice_tax set vat_amount = 20.5 where supplier_invoice_id = (select id from _antes where code = 'Z4-56');
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1240_z4r10c_recibidas_fuera_del_libro.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA z4r10c · 2: un tramo que no casa con su apunte: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
delete from public.journal_line where entry_id = 'a2f00000-0000-4000-8000-000000000001' and position = 1;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1240_z4r10c_recibidas_fuera_del_libro.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA z4r10c · 2: la cuenta de una de las que faltan, sin pagar: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
update public.journal_entry set concept = 'Todo pagado (cambiado sin encadenar)' where id = 'a2f00000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1240_z4r10c_recibidas_fuera_del_libro.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA z4r10c · 2: la cadena rota: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
create or replace function public.conta_iva_presentado(p_company uuid, p_fecha date) returns jsonb language sql stable security definer set search_path = public
as $f$ select case when p_fecha = date '2026-10-01' then '{"periodo":"4T"}'::jsonb end $f$;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1240_z4r10c_recibidas_fuera_del_libro.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA z4r10c · 2: el 303 de uno de esos trimestres, presentado en Sumied: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
do $$ begin
  if pg_temp.huella() <> (select h from _h) then raise exception 'PRUEBA z4r10c · 2: las guardas han dejado algo cambiado.'; end if;
end $$;

-- 3 · La 1240. --------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261223T1240_z4r10c_recibidas_fuera_del_libro.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v record; n int; x jsonb;
begin
  select count(*) c, sum(vb.tax_amount) cuota, sum(vb.tax_amount) filter (where vb.reverse_charge and vb.qualification = 'S2') isp, count(*) filter (where vb.tax_rate = 10) al10,
         count(*) filter (where vb.tax_rate = 4) al4, count(*) filter (where vb.tax_base = -5 and vb.tax_amount = -1.05 and vb.deductible_amount = -1.05) negativos
    into v from public.vat_book_entry vb join _a a on a.id = vb.entry_id where vb.book = 'received';
  if to_jsonb(v) <> '{"c": 105, "cuota": 6990.70, "isp": 3219.04, "al10": 12, "al4": 7, "negativos": 7}'::jsonb then raise exception 'PRUEBA z4r10c · 3: el libro no ha quedado bien: %', to_jsonb(v); end if;
  -- El 303 del 4T: la autoliquidada, a los dos lados; las otras cinco, a deducir. Neto: 74,30 € más.
  x := public.conta_impuesto_303_desde_libro(v_e, 2026, '4T');
  if (x->'casillas'->>'13')::numeric <> 21 or (x->'casillas'->>'29')::numeric <> 95.30 or (x->>'46')::numeric <> -74.30 then raise exception 'PRUEBA z4r10c · 3: el 303 del 4T no sale bien: %', x; end if;
  -- Una ficha por asiento, con su número y en el proveedor de su cuenta (también las de la repetida).
  select count(*) into n from _a a join public.supplier_invoice i on i.journal_entry_id = a.id join public.supplier s on s.id = i.supplier_id
   where i.invoice_number = a.num and i.import_mark is null and s.name = case when a.clase = 'auto' then 'Proveedor Inventado de Fuera' else 'Proveedor Inventado 1' end;
  if n <> 91 then raise exception 'PRUEBA z4r10c · 3: % de 91 asientos con su factura.', n; end if;
  -- El asiento que tenía la ficha de otra, con la suya; y los pagos, sin ficha.
  if (select i.invoice_number from public.supplier_invoice i join _m m on m.id = i.journal_entry_id where m.doc = 900) is distinct from 'A100'
     or exists (select 1 from public.supplier_invoice where journal_entry_id::text like 'a2f00000%') then raise exception 'PRUEBA z4r10c · 3: las que estaban en otro asiento no han quedado bien.'; end if;
  -- Lo pendiente y el estado de las que ya estaban, sin tocar.
  if exists (select 1 from _antes b join public.supplier_invoice i on i.id = b.id where i.status <> b.status or i.import_pending is distinct from b.import_pending) then
    raise exception 'PRUEBA z4r10c · 3: ha cambiado lo pendiente o el estado de una factura.';
  end if;
  -- Las nuevas: pagadas, con su tramo; la que repite número, marcada como que no es la misma.
  if (select jsonb_agg(jsonb_build_array(i.invoice_number, i.status, i.import_pending, i.grand_total, t.vat_pct, t.vat_amount, i.not_duplicate_confirmed_at is not null) order by a.n)
        from _a a join public.supplier_invoice i on i.journal_entry_id = a.id join public.supplier_invoice_tax t on t.supplier_invoice_id = i.id where a.como = 'nueva')
     <> '[["N2","pagada",0,100,21,21,false],["N54","pagada",0,121,21,21,false],["N55","pagada",0,121,21,21,false],["FACTURA","pagada",0,50,0,0,true],["N84","pagada",0,50,0,0,false]]'::jsonb then
    raise exception 'PRUEBA z4r10c · 3: las nuevas no han quedado bien.';
  end if;
  -- El 2/390, como estaba: sin libro y su ficha, suelta.
  if exists (select 1 from public.vat_book_entry vb join _m m on m.id = vb.entry_id where m.doc = 390) or not exists (select 1 from public.supplier_invoice where company_id = v_e and code = 'Z4-390' and journal_entry_id is null and import_mark = 'sin_casar') then
    raise exception 'PRUEBA z4r10c · 3: ha tocado el 2/390.';
  end if;
  if public._conta_cadena_rota(v_e) <> 0 then raise exception 'PRUEBA z4r10c · 3: la cadena no cuadra.'; end if;
  raise notice 'PRUEBA z4r10c · 3: 91 asientos con su factura, 79 en el libro, el 303 del 4T con la autoliquidada a los dos lados y la cadena entera.';
end $$;

-- 4 · Otra vez. -------------------------------------------------------------------------------------------------------------
create temp table _h2 on commit drop as select pg_temp.huella() h;
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1240_z4r10c_recibidas_fuera_del_libro.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
select 'PRUEBA z4r10c · 4: otra vez: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
do $$ begin if pg_temp.huella() <> (select h from _h2) then raise exception 'PRUEBA z4r10c · 4: la segunda vez ha cambiado algo.'; end if; end $$;

-- 5 · La vuelta atrás. -------------------------------------------------------------------------------------------------------
savepoint presentado;
set local session_replication_role = replica;
create or replace function public.conta_iva_presentado(p_company uuid, p_fecha date) returns jsonb language sql stable security definer set search_path = public
as $f$ select case when p_fecha = date '2026-10-01' then '{"periodo":"4T"}'::jsonb end $f$;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261223T1240_z4r10c_recibidas_fuera_del_libro.down.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint presentado;
select 'PRUEBA z4r10c · 5: con el 303 de uno de esos trimestres presentado en Sumied: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint pagada;
set local session_replication_role = replica;
insert into public.supplier_invoice_payment (account_id, company_id, invoice_id, paid_on, amount)
select i.account_id, i.company_id, i.id, '2026-12-22', 1 from public.supplier_invoice i join _a a on a.id = i.journal_entry_id where a.n = 54;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261223T1240_z4r10c_recibidas_fuera_del_libro.down.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint pagada;
select 'PRUEBA z4r10c · 5: con un pago en una de las nuevas: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
\i supabase/vuelta-atras/20261223T1240_z4r10c_recibidas_fuera_del_libro.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_z4r10c_recibidas') is not null then raise exception 'PRUEBA z4r10c · 5: la vuelta atrás tiene que quitar la tabla de respaldo.'; end if;
  if pg_temp.huella() <> (select h from _h) then raise exception 'PRUEBA z4r10c · 5: la vuelta atrás no lo deja como estaba.'; end if;
  if public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4') <> 0 then raise exception 'PRUEBA z4r10c · 5: la cadena no cuadra.'; end if;
  raise notice 'PRUEBA z4r10c · 5: vuelta atrás: todo como antes y sin la tabla de respaldo.';
end $$;

rollback;

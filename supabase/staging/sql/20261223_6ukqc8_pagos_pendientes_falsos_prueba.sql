-- supabase/staging/sql/20261223_6ukqc8_pagos_pendientes_falsos_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T1100 (QBO · lo que Pagos enseña por pagar y no se debe) y de su vuelta atrás, con \i dentro de la transacción y
-- ROLLBACK: staging no cambia. La 1100 solo actúa en la empresa de QBO; aquí, DENTRO de la transacción, se crean la cuenta y la empresa con esos ids y,
-- en ellas, todo INVENTADO (T11), con los recuentos y las sumas medidos en producción el 22/12.
-- Los caminos:
--   1. Sin la empresa de QBO, no hace nada.
--   2. Las guardas: PARA sin tocar nada con un pago de más en una cuenta, con uno ya apuntado en Sumied, con deuda en una cuenta sin factura por pagar
--      y con una suelta que casa con dos asientos.
--   3. La 1100: lo que deja (y vale igual si otra tanda ya ha enlazado una suelta).
--   4. Otra vez: PARA (el respaldo ya tiene filas).
--   5. La vuelta atrás: PARA con un pago apuntado después; y sin él, todo como en el paso 0, también con el plazo del proveedor puesto. Lo que
--      otra tanda haya enlazado después se respeta.
--
-- sin usuario: es un cambio de datos que se aplica una vez con la tanda.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA 6ukqc8: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Sin la empresa de QBO, nada.
create temp table _p1 on commit drop as select count(*) ci from public.supplier_invoice;
\i supabase/migrations/20261223T1100_6ukqc8_pagos_pendientes_falsos.sql
do $$ begin
  if (select ci from _p1) <> (select count(*) from public.supplier_invoice) or exists (select 1 from public.conta_respaldo_6ukqc8_pagos) then
    raise exception 'PRUEBA 6ukqc8 · 1: sin la empresa de QBO ha tocado algo.';
  end if;
  raise notice 'PRUEBA 6ukqc8 · 1: sin la empresa de QBO, nada.';
end $$;
drop table public.conta_respaldo_6ukqc8_pagos;

-- 0 · Preparar (como postgres, sin disparadores ni claves ajenas). prov: 1, a cero; 2, con una apuntada dos veces y la segunda, suelta, ya borrada en ERP10; 3, el resto. ------
set local session_replication_role = replica;
create temp table _f on commit drop as
select 'cero' as que, n, 'Z/' || n as num, date '2025-01-02' + n as dia, case when n <= 20 then 3 else 1 end as prov,
       case when n = 259 then 256277.28 else 100 end::numeric as total, case when n > 206 then null else case when n = 259 then 256277.28 else 100 end end::numeric as pend, n > 206 as suelta
  from generate_series(1, 259) n
union all select 'borrada', 300, '1896', date '2026-10-01', 2, 139.88, 120.31, true
union all select 'debe', 300 + row_number() over (), num, date '2026-10-02' + (row_number() over ())::int, 3, t, t, false
  from (values ('8818', 314.60), ('00428', 200), ('4471', 1403), ('5717', 39.85), ('4748', 76.44), ('159/2026', 36.30), ('166', 36.30), ('166/2026', 36.30), ('159', 36.30), ('9574', 66.66),
               ('1338', 12.65), ('3151', 20.42), ('0006', 152.79), ('0007', 152.79), ('5157', 32.78), ('9297', 17.54), ('1441', 16.43), ('1781', 0.15)) v(num, t)
union all select 'pagada', 400, 'A-0001896', date '2026-09-23', 2, 139.88, 0, false;
alter table _f add id uuid default gen_random_uuid(), add doc serial;

do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_run constant uuid := gen_random_uuid(); v_fy uuid[] := array[gen_random_uuid(), gen_random_uuid()];
  s uuid[]; c uuid[]; c629 uuid := gen_random_uuid(); c572 uuid := gen_random_uuid(); k int; v_x record;
begin
  -- Lo que enseña Pagos de una suelta sin nada puesto es su total; de la que lleva la retención restada dos veces, menos.
  select count(*) n, sum(coalesce(pend, total)) s into v_x from _f where que <> 'pagada';
  if v_x.n <> 278 or v_x.s <> 284848.89 then raise exception 'PRUEBA 6ukqc8 · 0: los datos inventados no suman lo medido: %', to_jsonb(v_x); end if;
  insert into public.accounts (id, name, slug) values (v_acc, 'Gestoría de Prueba 6ukqc8', 'prueba-6ukqc8-' || left(md5(random()::text), 6));
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Gestoría de Prueba 6ukqc8', 'Gestoría 6ukqc8', '00000000T');
  for k in 1..2 loop
    insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, origin)
    values (v_fy[k], v_acc, v_e, (2024 + k)::text, make_date(2024 + k, 1, 1), make_date(2024 + k, 12, 31), 'open', 'folvy');
  end loop;
  insert into public.import_run (id, account_id, company_id, program, kind, status, finished_at) values (v_run, v_acc, v_e, 'erp10', 'carga', 'dada_por_buena', now());
  for k in 1..4 loop
    s[k] := gen_random_uuid(); c[k] := md5('prov' || k)::uuid;
    insert into public.supplier (id, account_id, name, payment_terms_days) values (s[k], v_acc, 'Proveedor Inventado ' || k, 30);
    insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values (c[k], v_acc, v_e, 'pymes', '4000000' || k, '400', 'Proveedor Inventado ' || k, 'own', 'manual');
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (v_acc, v_e, c[k], 'supplier', s[k]::text, 'principal', 'manual');
  end loop;
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (c629, v_acc, v_e, 'pymes', '62900000', '629', 'Otros servicios', 'own', 'manual'), (c572, v_acc, v_e, 'pymes', '57200002', '572', 'Banco de prueba', 'own', 'manual');

  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, document_ref, external_program, external_series, external_number, external_year, import_run_id, status, validated_at, validated_by_name, chain_seq, hash)
  select f.id, v_acc, v_e, v_fy[extract(year from f.dia)::int - 2024], 8, f.doc, f.dia, f.num || '-Proveedor Inventado ' || f.prov, 'migrated', f.doc::text, 'ERP10', '2', case when f.que = 'borrada' then '390' else (10000 + f.doc)::text end, extract(year from f.dia)::text,
         v_run, 'validado', now(), 'Prueba 6ukqc8', f.doc, 'x' || f.doc from _f f;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
  select v_acc, v_e, f.id, 1, c629, f.total, 0 from _f f union all select v_acc, v_e, f.id, 2, c[f.prov], 0, f.total from _f f;
  -- Los pagos, juntos y sin nombrar ninguna factura.
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, external_program, external_series, external_number, external_year, status, validated_at, validated_by_name, chain_seq, hash)
  values (md5('pagos')::uuid, v_acc, v_e, v_fy[2], 8, 9000, '2026-10-31', 'Pago de varias facturas', 'migrated', 'ERP10', '3', '9000', '2026', 'validado', now(), 'Prueba 6ukqc8', 9000, 'y');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
  select v_acc, v_e, md5('pagos')::uuid, f.prov, c[f.prov], sum(f.total), 0 from _f f where f.que not in ('debe', 'borrada') group by f.prov
  union all select v_acc, v_e, md5('pagos')::uuid, 9, c572, 0, sum(f.total) from _f f where f.que not in ('debe', 'borrada');
  -- Una hecha en Sumied del proveedor 3, por pagar: su deuda no es de lo traído.
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status, validated_at, validated_by_name, chain_seq, hash)
  values (md5('sumied')::uuid, v_acc, v_e, v_fy[2], 2, 1, '2026-11-20', 'Factura Proveedor Inventado 3 S-1', 'supplier_invoice', 'validado', now(), 'Prueba 6ukqc8', 9001, 'z');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit) values
    (v_acc, v_e, md5('sumied')::uuid, 1, c629, 50, 0), (v_acc, v_e, md5('sumied')::uuid, 2, c[3], 0, 50);

  insert into public.supplier_invoice (account_id, company_id, supplier_id, invoice_number, invoice_date, status, source, grand_total, journal_entry_id, import_run_id, import_mark, import_pending)
  select v_acc, v_e, s[f.prov], f.num, f.dia, case when f.que = 'pagada' then 'pagada' else 'aprobada' end, 'traida', f.total, case when not f.suelta then f.id end, v_run, case when f.suelta then 'sin_casar' end, f.pend from _f f;
  insert into public.supplier_invoice (account_id, company_id, supplier_id, invoice_number, invoice_date, status, source, grand_total, journal_entry_id)
  values (v_acc, v_e, s[3], 'S-1', '2026-11-20', 'aprobada', 'ocr', 50, md5('sumied')::uuid);
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(concat_ws('#',
    (select string_agg(to_jsonb(i)::text, ';' order by i.id) from public.supplier_invoice i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(e)::text, ';' order by e.id) from public.journal_entry e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(l)::text, ';' order by l.id) from public.journal_line l where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')))
$$;
create temp table _h on commit drop as select pg_temp.huella() h;

-- 2 · Las guardas: PARA (arriba, su error) sin tocar nada. Si no para, la división por cero corta la prueba. --------------------
savepoint guarda;
set local session_replication_role = replica;
update public.journal_line set debit = debit + 10 where entry_id = md5('pagos')::uuid and company_account_id = md5('prov3')::uuid;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1100_6ukqc8_pagos_pendientes_falsos.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA 6ukqc8 · 2: un pago de más en una cuenta: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
insert into public.supplier_invoice_payment (account_id, company_id, invoice_id, paid_on, amount)
select account_id, company_id, id, '2026-12-22', 1 from public.supplier_invoice where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and invoice_number = '4471';
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1100_6ukqc8_pagos_pendientes_falsos.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA 6ukqc8 · 2: una con un pago apuntado en Sumied: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
values ('f4e8032d-510a-4e57-914c-4b67732d8655', '58e574ec-012a-4483-9f5b-3501cc023ba4', md5('pagos')::uuid, 10, md5('prov4')::uuid, 0, 25);
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1100_6ukqc8_pagos_pendientes_falsos.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA 6ukqc8 · 2: deuda en una cuenta sin factura por pagar: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
update public.journal_entry set concept = 'Z/258-Proveedor Inventado 1' where id = (select id from _f where num = 'Z/257');
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1100_6ukqc8_pagos_pendientes_falsos.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA 6ukqc8 · 2: una suelta que casa con dos asientos: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
do $$ begin
  if pg_temp.huella() <> (select h from _h) then raise exception 'PRUEBA 6ukqc8 · 2: las guardas han dejado algo cambiado.'; end if;
end $$;

-- 3 · La 1100. --------------------------------------------------------------------------------------------------------------
create or replace function pg_temp.comprueba(p_que text) returns void language plpgsql as $$
begin
  if exists (select 1 from _f f join public.supplier_invoice i on i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.invoice_number = f.num join public.conta_recibida_pago c on c.invoice_id = i.id
              where c.pendiente <> case when f.que = 'debe' then f.total else 0 end or i.status <> case when f.que = 'debe' then 'aprobada' else 'pagada' end or i.due_date is not null or i.paid_at is not null) then
    raise exception 'PRUEBA 6ukqc8 · 3 (%): lo pendiente o el estado de alguna no es el que toca.', p_que;
  end if;
  if (select c.pendiente from public.supplier_invoice i join public.conta_recibida_pago c on c.invoice_id = i.id where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.invoice_number = 'S-1') <> 50 then
    raise exception 'PRUEBA 6ukqc8 · 3 (%): ha tocado una hecha en Sumied.', p_que;
  end if;
end $$;
savepoint enlazada;
set local session_replication_role = replica;
update public.supplier_invoice i set journal_entry_id = f.id, import_mark = null from _f f where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.invoice_number = f.num and f.num in ('1896', 'Z/230');
set local session_replication_role = origin;
\i supabase/migrations/20261223T1100_6ukqc8_pagos_pendientes_falsos.sql
select pg_temp.comprueba('con sueltas ya enlazadas');
rollback to savepoint enlazada;
\i supabase/migrations/20261223T1100_6ukqc8_pagos_pendientes_falsos.sql
select pg_temp.comprueba('tal cual');
do $$ begin raise notice 'PRUEBA 6ukqc8 · 3: 260 a cero y pagadas, 18 por pagar con 2.651,30; igual si otra tanda ya enlazó alguna.'; end $$;

-- 4 · Otra vez. -------------------------------------------------------------------------------------------------------------
create temp table _h2 on commit drop as select pg_temp.huella() h;
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1100_6ukqc8_pagos_pendientes_falsos.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
select 'PRUEBA 6ukqc8 · 4: otra vez: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
do $$ begin if pg_temp.huella() <> (select h from _h2) then raise exception 'PRUEBA 6ukqc8 · 4: la segunda vez ha cambiado algo.'; end if; end $$;

-- 5 · La vuelta atrás. ------------------------------------------------------------------------------------------------------
savepoint pagada;
set local session_replication_role = replica;
insert into public.supplier_invoice_payment (account_id, company_id, invoice_id, paid_on, amount)
select account_id, company_id, id, '2026-12-23', 1403 from public.supplier_invoice where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and invoice_number = '4471';
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261223T1100_6ukqc8_pagos_pendientes_falsos.down.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint pagada;
select 'PRUEBA 6ukqc8 · 5: con un pago apuntado después: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint enlazada_despues;
set local session_replication_role = replica;
update public.supplier_invoice i set journal_entry_id = f.id, import_mark = null from _f f where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.invoice_number = f.num and f.num = 'Z/230';
set local session_replication_role = origin;
\i supabase/vuelta-atras/20261223T1100_6ukqc8_pagos_pendientes_falsos.down.sql
do $$ begin
  if (select journal_entry_id is null or import_pending is not null or status <> 'aprobada' from public.supplier_invoice where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and invoice_number = 'Z/230') then
    raise exception 'PRUEBA 6ukqc8 · 5: la vuelta atrás no respeta lo que otra tanda enlazó después.';
  end if;
end $$;
rollback to savepoint enlazada_despues;
\i supabase/vuelta-atras/20261223T1100_6ukqc8_pagos_pendientes_falsos.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_6ukqc8_pagos') is not null then raise exception 'PRUEBA 6ukqc8 · 5: la vuelta atrás tiene que quitar la tabla de respaldo.'; end if;
  if pg_temp.huella() <> (select h from _h) then raise exception 'PRUEBA 6ukqc8 · 5: la vuelta atrás no lo deja como estaba.'; end if;
  raise notice 'PRUEBA 6ukqc8 · 5: vuelta atrás: las 278, como estaban, y sin la tabla de respaldo.';
end $$;

rollback;

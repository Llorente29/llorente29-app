-- supabase/staging/sql/20261223_oc6r3z_cobros_pendientes_repetidos_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T1000 (QBO · lo que Cobros enseña pendiente y no se debe) y de su vuelta atrás, con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. La 1000 solo actúa en la empresa de QBO; aquí, DENTRO de la transacción, se crean la cuenta y la
-- empresa con esos ids y, en ellas, todo INVENTADO (T11), con los recuentos y las sumas medidos en producción el 22/12.
-- Los caminos:
--   1. Sin la empresa de QBO, no hace nada.
--   2. Las guardas: PARA sin tocar nada si una copia tiene algo suyo, si no es igual que su buena, si una cuenta no estaba a cero, si una factura
--      ya tiene un cobro, si hay deuda en otra cuenta de cliente (436) y si un cobro posterior se devolvió.
--   3. La 1000: lo que deja.
--   4. Otra vez: PARA (el respaldo ya tiene filas).
--   5. La vuelta atrás: PARA con un cobro apuntado después, o traído de ERP10 (baja lo pendiente); y sin él, todo como en el paso 0.
--
-- sin usuario: es un cambio de datos que se aplica una vez con la tanda.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA oc6r3z: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Sin la empresa de QBO, nada.
create temp table _p1 on commit drop as select count(*) ci from public.customer_invoice;
\i supabase/migrations/20261223T1000_oc6r3z_cobros_pendientes_repetidos.sql
do $$ begin
  if (select ci from _p1) <> (select count(*) from public.customer_invoice) or exists (select 1 from public.conta_respaldo_oc6r3z_cobros) then
    raise exception 'PRUEBA oc6r3z · 1: sin la empresa de QBO ha tocado algo.';
  end if;
  raise notice 'PRUEBA oc6r3z · 1: sin la empresa de QBO, nada.';
end $$;
drop table public.conta_respaldo_oc6r3z_cobros;

-- 0 · Preparar (como postgres, sin disparadores ni claves ajenas) ------------------------------------------------------------
set local session_replication_role = replica;
-- Los asientos de factura. cli: 1, a cero; 2 a 5, con saldo al 31/10/2026; 6, los de noviembre.
create temp table _f on commit drop as
select 'buena' as que, n, '2025/1/' || n as num, date '2025-01-02' + n as dia, 1 as cli, case when n = 1 then 260.06 else 100 end::numeric as total,
       case when n = 269 then 0 when n = 1 then 260.06 else 100 end::numeric as pend, true as rep
  from generate_series(1, 269) n
union all select 'suelta24', n, '2024/1/' || n, date '2024-02-01' + n, 1, case when n = 1 then 1571.51 else 100 end, null, false from generate_series(1, 30) n
union all select 'normal', 1000 + n, '2025/1/' || (1000 + n), date '2025-02-01' + n % 300, 1, case when n = 1 then 44764.74 else 100 end, case when n = 1 then 44764.74 else 100 end, false from generate_series(1, 407) n
union all select 'saldo', 271, '2026/1/271', date '2026-02-20', 2, 1412.11, 412.11, false
union all select 'saldo', 2515, '2026/1/2515', date '2026-10-02', 3, 1351.61, 351.61, false
union all select 'saldo', 2516, '2026/1/2516', date '2026-10-02', 4, 611.38, 211.38, false
union all select 'saldo', 2737, '2026/1/2737', date '2026-10-29', 5, 60, 60, false
union all select 'nov', 2737 + n, '2026/1/' || (2737 + n), date '2026-11-02' + n, 6, t, t, false from (values (1, 60), (2, 18.15), (3, 60.50), (4, 48.40), (5, 356.95), (6, 60), (7, 60.50)) v(n, t)
-- Las 4 que salieron dos veces, una con su asiento y la otra con el de su cobro.
union all select q, 7 + n, '4/' || (7 + n), date '2026-07-10' + n, 1, t, t, true from (values (1, 81.21), (2, 81.22), (3, 81.22), (4, 81.22)) v(n, t) cross join unnest(array['con_cobro', 'cobro']) q
union all select 'marcada', 100 + n, '2025/3/' || (100 + n), date '2025-05-01' + n, 1, 12.10, 0, true from generate_series(1, 6) n
union all select 'pagada', 3000 + n, '2025/1/' || (3000 + n), date '2025-06-01' + n, 1, 50, 0, false from generate_series(1, 5) n
union all select 'abono', 3100, '2025/1/3100', date '2025-06-20', 1, -40, 0, false;
alter table _f add id uuid default gen_random_uuid(), add doc serial;

do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_run constant uuid := gen_random_uuid(); v_fy uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  p uuid[]; c uuid[]; c705 uuid := gen_random_uuid(); c572 uuid := gen_random_uuid(); k int; v_antes uuid := gen_random_uuid(); v_x record;
begin
  select count(*) filter (where pend > 0) n, sum(pend) s into v_x from _f;
  if v_x.n <> 694 or v_x.s <> 114674.14 then raise exception 'PRUEBA oc6r3z · 0: los datos inventados no suman lo medido: %', to_jsonb(v_x); end if;
  insert into public.accounts (id, name, slug) values (v_acc, 'Gestoría de Prueba oc6r3z', 'prueba-oc6r3z-' || left(md5(random()::text), 6));
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (v_e, v_acc, 'Gestoría de Prueba oc6r3z', 'Gestoría oc6r3z', '00000000T');
  for k in 1..3 loop
    insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, origin)
    values (v_fy[k], v_acc, v_e, (2023 + k)::text, make_date(2023 + k, 1, 1), make_date(2023 + k, 12, 31), 'open', 'folvy');
  end loop;
  insert into public.import_run (id, account_id, company_id, program, kind, status, finished_at) values (v_run, v_acc, v_e, 'erp10', 'carga', 'dada_por_buena', now());
  for k in 1..6 loop
    p[k] := gen_random_uuid(); c[k] := gen_random_uuid();
    insert into public.party (id, account_id, name, tax_id) values (p[k], v_acc, 'Cliente Inventado ' || k, '0000000' || k || 'X');
    insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source)
    values (c[k], v_acc, v_e, 'pymes', '4300000' || k, '430', 'Cliente Inventado ' || k, 'own', 'manual');
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (v_acc, v_e, c[k], 'customer', p[k]::text, 'principal', 'manual');
  end loop;
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values
    (c705, v_acc, v_e, 'pymes', '70500000', '705', 'Prestaciones de servicios', 'own', 'manual'), (c572, v_acc, v_e, 'pymes', '57200002', '572', 'Banco de prueba', 'own', 'manual');

  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, document_ref, external_program, external_series, external_number, external_year, import_run_id, status, validated_at, validated_by_name, chain_seq, hash)
  select f.id, v_acc, v_e, v_fy[extract(year from f.dia)::int - 2023], 8, f.doc, f.dia, f.num || '-Cliente Inventado ' || f.cli, 'migrated', f.doc::text, 'ERP10', case when f.que = 'cobro' then '3' else '1' end, f.doc::text, extract(year from f.dia)::text,
         v_run, 'validado', now(), 'Prueba oc6r3z', f.doc, 'x' || f.doc from _f f;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, party_id)
  select v_acc, v_e, f.id, 1, c[f.cli], f.total, 0, p[f.cli] from _f f where f.que <> 'cobro' union all select v_acc, v_e, f.id, 2, c705, 0, f.total, null from _f f where f.que <> 'cobro'
  union all select v_acc, v_e, f.id, 1, c572, f.total, 0, null from _f f where f.que = 'cobro' union all select v_acc, v_e, f.id, 2, c[f.cli], 0, f.total, p[f.cli] from _f f where f.que = 'cobro';
  -- Los cobros hasta el 31/10/2026: todo menos lo que queda en las cuentas 2 a 5. El de la 271 no la nombra entera.
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, external_program, external_series, external_number, external_year, status, validated_at, validated_by_name, chain_seq, hash)
  values (v_antes, v_acc, v_e, v_fy[3], 8, 9000, '2026-10-31', 'Todo lo cobrado antes del inicio', 'migrated', 'ERP10', '3', '9000', '2026', 'validado', now(), 'Prueba oc6r3z', 9000, 'y');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
  select v_acc, v_e, v_antes, f.cli, c[f.cli], 0, sum(case when f.que = 'cobro' then -f.total else f.total end) - case f.cli when 2 then 112.11 when 3 then 351.61 when 4 then 211.38 else 0 end from _f f where f.cli < 5 group by f.cli;
  -- Y los de después, con el número de su factura, como los escribe Sumied. Con uno de otra factura del mismo cliente, que no cuenta.
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status, validated_at, validated_by_name, chain_seq, hash)
  select md5(f.id::text)::uuid, v_acc, v_e, v_fy[3], 3, 9100 + f.doc, greatest(f.dia, date '2026-11-03'), f.num || '-Cliente Inventado', 'customer_payment', 'validado', now(), 'Prueba oc6r3z', 9100 + f.doc, 'z' || f.doc
    from _f f where f.que = 'nov' or (f.que = 'saldo' and f.cli > 2);
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
  select v_acc, v_e, md5(f.id::text)::uuid, 1, c[f.cli], 0, f.pend from _f f where f.que = 'nov' or (f.que = 'saldo' and f.cli > 2)
  union all select v_acc, v_e, md5(f.id::text)::uuid, 2, c572, f.pend, 0 from _f f where f.que = 'nov' or (f.que = 'saldo' and f.cli > 2);

  -- Uno de más, con el número de una que ya estaba cobrada: no la deja en negativo.
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status, validated_at, validated_by_name, chain_seq, hash)
  values (md5('de más')::uuid, v_acc, v_e, v_fy[3], 3, 9099, '2026-11-13', '2025/1/1005-Cliente Inventado', 'customer_payment', 'validado', now(), 'Prueba oc6r3z', 9099, 'w');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit) values
    (v_acc, v_e, md5('de más')::uuid, 1, c[1], 0, 24.20), (v_acc, v_e, md5('de más')::uuid, 2, c572, 24.20, 0);

  -- Las fichas: con asiento; las 30 de 2024, sin él ni cliente; y las copias (de 6, dos), iguales que su buena.
  insert into public.customer_invoice (account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, customer, base, tax, total, entry_id,
                                       issued_by_name, import_run_id, import_mark, import_pending, import_repeated)
  select v_acc, v_e, 'emitida', 'factura', 'traida', replace(regexp_replace(f.num, '/[0-9]+$', ''), '/', ''), extract(year from f.dia)::int, substring(f.num from '[0-9]+$')::int, f.num, f.dia,
         case when f.que <> 'suelta24' then p[f.cli] end, jsonb_build_object('nombre', 'Cliente Inventado ' || f.cli, 'nif', case when f.que = 'suelta24' then '09999999X' else '0000000' || f.cli || 'X' end),
         f.total, 0, f.total, case when g = 1 and f.que <> 'suelta24' then f.id end, 'ERP10 (traída)', v_run, case when g > 1 or f.que = 'suelta24' then 'sin_casar' end,
         case when f.que = 'suelta24' and f.n > 4 then null when f.que = 'suelta24' then 0 else f.pend end, f.rep
    from _f f cross join generate_series(1, 3) g where g = 1 or (f.que = 'buena' and (g = 2 or f.n between 2 and 7));
  -- Una de Sumied, que no se toca.
  insert into public.customer_invoice (account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, customer, base, tax, total)
  values (v_acc, v_e, 'emitida', 'factura', 'a_mano', '1', 2026, 3500, '2026/1/3500', '2026-12-04', p[1], jsonb_build_object('nombre', 'Cliente Inventado 1'), 20, 0, 20);
end $$;
set local session_replication_role = origin;

create or replace function pg_temp.huella() returns text language sql as $$
  select md5(concat_ws('#',
    (select string_agg(to_jsonb(i)::text, ';' order by i.id) from public.customer_invoice i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(e)::text, ';' order by e.id) from public.journal_entry e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(l)::text, ';' order by l.id) from public.journal_line l where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')))
$$;
create temp table _h on commit drop as select pg_temp.huella() h;
-- Lo que enseña Cobros antes: lo medido.
do $$ declare v record; begin
  select sum(c.pendiente) filter (where i.entry_id is not null) con, count(*) filter (where i.entry_id is null) sueltas into v
    from public.customer_invoice i join public.conta_factura_cobro c on c.invoice_id = i.id where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.origin = 'traida' and i.total > 0;
  if v.con <> 114674.14 or v.sueltas <> 305 then raise exception 'PRUEBA oc6r3z · 0: Cobros no enseña lo medido: %', to_jsonb(v); end if;
end $$;

-- 2 · Las guardas: PARA (arriba, su error) sin tocar nada. Si no para, la división por cero corta la prueba. --------------------
savepoint guarda;
set local session_replication_role = replica;
insert into public.customer_invoice_event (account_id, company_id, invoice_id, kind, text)
select account_id, company_id, id, 'modificada', 'Prueba' from public.customer_invoice where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and number_text = '2025/1/9' and entry_id is null;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1000_oc6r3z_cobros_pendientes_repetidos.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA oc6r3z · 2: una copia con algo suyo: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
update public.customer_invoice set customer = '{"nombre": "Otro"}' where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and number_text = '2025/1/9' and entry_id is null;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1000_oc6r3z_cobros_pendientes_repetidos.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA oc6r3z · 2: una copia que no es igual que su buena: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
update public.journal_line l set credit = l.credit - 100 from public.journal_entry e where e.id = l.entry_id and e.external_number = '9000' and e.external_series = '3' and l.position = 1 and l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1000_oc6r3z_cobros_pendientes_repetidos.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA oc6r3z · 2: una cuenta que no estaba a cero: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount)
select account_id, company_id, id, '2026-12-22', 1 from public.customer_invoice where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and number_text = '2026/1/271';
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1000_oc6r3z_cobros_pendientes_repetidos.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA oc6r3z · 2: una factura con un cobro ya apuntado: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values (md5('436')::uuid, 'f4e8032d-510a-4e57-914c-4b67732d8655', '58e574ec-012a-4483-9f5b-3501cc023ba4', 'pymes', '43600000', '436', 'Dudoso cobro', 'own', 'manual');
update public.journal_line set company_account_id = md5('436')::uuid where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and entry_id = (select id from _f where num = '2025/1/3001') and position = 1;
update public.journal_line l set credit = l.credit - 50 from public.journal_entry e where e.id = l.entry_id and e.external_number = '9000' and e.external_series = '3' and l.position = 1 and l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1000_oc6r3z_cobros_pendientes_repetidos.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA oc6r3z · 2: una deuda pasada a la 436: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint guarda;
set local session_replication_role = replica;
insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status, validated_at, validated_by_name, chain_seq, hash)
select md5('devuelto')::uuid, account_id, company_id, fiscal_year_id, 3, 9098, '2026-11-20', 'Devuelto 2026/1/2738-Cliente Inventado', 'customer_payment', 'validado', now(), 'Prueba oc6r3z', 9098, 'v' from public.journal_entry where id = md5('de más')::uuid;
insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
select account_id, company_id, md5('devuelto')::uuid, 1, company_account_id, 60, 0 from public.journal_line where entry_id = (select id from _f where num = '2026/1/2738') and position = 1;
set local session_replication_role = origin;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1000_oc6r3z_cobros_pendientes_repetidos.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
select 'PRUEBA oc6r3z · 2: un cobro posterior devuelto: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
do $$ begin
  if pg_temp.huella() <> (select h from _h) then raise exception 'PRUEBA oc6r3z · 2: las guardas han dejado algo cambiado.'; end if;
end $$;

-- 3 · La 1000. --------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261223T1000_oc6r3z_cobros_pendientes_repetidos.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; n int;
begin
  -- Una ficha por asiento, y ninguna suelta.
  if (select count(*) from public.customer_invoice where company_id = v_e and origin = 'traida') <> (select count(*) from _f where que <> 'cobro')
     or exists (select 1 from _f f left join public.customer_invoice i on i.entry_id = f.id where (i.id is null) <> (f.que = 'cobro') or i.number_text <> f.num or i.total <> f.total) then
    raise exception 'PRUEBA oc6r3z · 3: no hay una factura por asiento.';
  end if;
  -- Lo pendiente: solo la 271.
  if exists (select 1 from public.customer_invoice i join public.conta_factura_cobro c on c.invoice_id = i.id where i.company_id = v_e and i.origin = 'traida' and i.total > 0
              and c.pendiente <> case when i.number_text = '2026/1/271' then 112.11 else 0 end) then raise exception 'PRUEBA oc6r3z · 3: queda algo pendiente que no es la 271.'; end if;
  -- Las 30 de 2024: en la ficha de su cliente, con el nombre y el NIF que traían.
  select count(*) into n from public.customer_invoice i join _f f on f.id = i.entry_id join public.party p on p.id = i.party_id
   where f.que = 'suelta24' and p.name = 'Cliente Inventado 1' and i.customer->>'nif' = '09999999X' and i.import_mark is null;
  if n <> 30 then raise exception 'PRUEBA oc6r3z · 3: % de las 30 de 2024.', n; end if;
  -- Repetida, ninguna.
  if exists (select 1 from public.customer_invoice where company_id = v_e and import_repeated) then
    raise exception 'PRUEBA oc6r3z · 3: queda alguna marcada «repetida en ERP10».';
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.customer_invoice'::regclass and tgname = 'trg_customer_invoice_inalterable' and tgenabled = 'O') then
    raise exception 'PRUEBA oc6r3z · 3: el candado de «inalterable» se ha quedado apagado.';
  end if;
  raise notice 'PRUEBA oc6r3z · 3: una factura por asiento, 112,11 pendiente (la 271) y las 30 de 2024 en su cliente.';
end $$;

-- 4 · Otra vez. -------------------------------------------------------------------------------------------------------------
create temp table _h2 on commit drop as select pg_temp.huella() h;
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261223T1000_oc6r3z_cobros_pendientes_repetidos.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
select 'PRUEBA oc6r3z · 4: otra vez: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
do $$ begin if pg_temp.huella() <> (select h from _h2) then raise exception 'PRUEBA oc6r3z · 4: la segunda vez ha cambiado algo.'; end if; end $$;

-- 5 · La vuelta atrás. ------------------------------------------------------------------------------------------------------
savepoint cobrada;
insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount)
select account_id, company_id, id, '2026-12-23', 112.11 from public.customer_invoice where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and number_text = '2026/1/271';
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261223T1000_oc6r3z_cobros_pendientes_repetidos.down.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint cobrada;
select 'PRUEBA oc6r3z · 5: con un cobro apuntado después: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
savepoint traido;
update public.customer_invoice set import_pending = 0 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and number_text = '2026/1/271';
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261223T1000_oc6r3z_cobros_pendientes_repetidos.down.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint traido;
select 'PRUEBA oc6r3z · 5: con un cobro traído después: ' || case when :'paro'::boolean then 'PARA (arriba, su error).' else (1/0)::text end;
\i supabase/vuelta-atras/20261223T1000_oc6r3z_cobros_pendientes_repetidos.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_oc6r3z_cobros') is not null then raise exception 'PRUEBA oc6r3z · 5: la vuelta atrás tiene que quitar la tabla de respaldo.'; end if;
  if pg_temp.huella() <> (select h from _h) then raise exception 'PRUEBA oc6r3z · 5: la vuelta atrás no lo deja como estaba.'; end if;
  raise notice 'PRUEBA oc6r3z · 5: vuelta atrás: las 309 y las 690, como estaban, y sin la tabla de respaldo.';
end $$;

rollback;

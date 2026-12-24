-- supabase/staging/sql/20261224_pvt87t_banco_revisado_uno_a_uno_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261224T1400 (Bancos › Sin justificante: lo revisado uno a uno), con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. En una empresa inventada de la cuenta A (T11), con día de inicio, como su administrador a1.
--   1. Sin revisiones: solo desde el día de inicio, como siempre, y ninguna revisión.
--   2. Con ellas: se ve desde el primer movimiento revisado, también el de antes del día de inicio; el que no está revisado, no.
--   3. Lo que devuelve de cada una; de las facturas, cuándo llegaron, y las llegadas después aunque su importe no case con ninguno.
--   4. Los permisos: la tabla no se lee ni se escribe desde la app; la función, como antes.
--   5. La vuelta atrás deja la función como estaba y quita la tabla (se niega si aún hay revisiones).
-- Quién decide con esto es _shared/justificantes/clasificar.ts (tests/conta/a22/clasificar.test.ts).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A22c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
create temp table a22c_antes as
  select coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261224T1400_pvt87t_banco_revisado_uno_a_uno' and r.firma like '%conta_banco_justificantes_datos%'),
                  md5(pg_get_functiondef('public.conta_banco_justificantes_datos(uuid, date, date)'::regprocedure))) as huella;
\i supabase/migrations/20261224T1400_pvt87t_banco_revisado_uno_a_uno.sql
\i supabase/migrations/20261224T1400_pvt87t_banco_revisado_uno_a_uno.sql

-- Solo se inventan filas: sin claves ajenas ni disparadores.
set local session_replication_role = replica;
create function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('a22c0000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.cuenta(n int, p_code text) returns void language sql as $$
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source)
  values (pg_temp.u(n), 'c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), 'pymes', p_code, left(p_code, 3), 'Cuenta ' || p_code, 'own', 'manual') $$;
-- Un asiento de dos líneas: el debe a una cuenta y el haber a otra.
create function pg_temp.asiento(n int, p_fecha date, p_debe int, p_haber int, p_importe numeric, p_origen text, p_concepto text default 'Prueba') returns void language sql as $$
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, number, validated_at, hash, chain_seq)
  values (pg_temp.u(n), 'c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), pg_temp.u(2), 1, p_fecha, p_concepto, p_origen, 'validado', n, now(), 'prueba-' || n, n);
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept)
  values ('c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), pg_temp.u(n), 1, pg_temp.u(p_debe), p_importe, 0, p_concepto),
         ('c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), pg_temp.u(n), 2, pg_temp.u(p_haber), 0, p_importe, p_concepto) $$;
create function pg_temp.mov(n int, p_fecha date, p_importe numeric, p_asiento int default null) returns void language sql as $$
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, bank_concept, clean_concept, fingerprint, soft_fingerprint)
  values (pg_temp.u(n), 'c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), pg_temp.u(3), pg_temp.u(4), p_fecha, p_fecha, p_importe, 'MOV ' || n, 'MOV ' || n, 'a22c-' || n, 'a22c-' || n);
  insert into public.bank_match (id, account_id, company_id, movement_id, kind, journal_entry_id, entry_created, amount, confidence, reason, by_who, status)
  select pg_temp.u(n + 1000), 'c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), pg_temp.u(n), 'asiento', pg_temp.u(p_asiento), false, p_importe, 'seguro', 'Prueba', 'persona', 'vivo'
   where p_asiento is not null $$;
create function pg_temp.recibida(n int, p_asiento int, p_numero text, p_papel text) returns void language sql as $$
  insert into public.supplier_invoice (id, account_id, company_id, invoice_number, invoice_date, grand_total, status, journal_entry_id, raw_document_url)
  values (pg_temp.u(n), 'c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), p_numero, '2026-11-01', 100, 'aprobada', pg_temp.u(p_asiento), p_papel) $$;
create function pg_temp.pago(p_factura int, p_asiento int) returns void language sql as $$
  insert into public.supplier_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, entry_id)
  values ('c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), pg_temp.u(p_factura), '2026-11-05', 100, pg_temp.u(p_asiento)) $$;

create function pg_temp.lee() returns jsonb language plpgsql as $$
declare d jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  set local role authenticated;
  d := public.conta_banco_justificantes_datos('a22c0000-0000-4000-8000-000000000001', null, '2026-12-10');
  reset role;
  return d;
end $$;

insert into public.company (id, account_id, legal_name) values (pg_temp.u(1), 'c01a0000-0000-4000-8000-00000000000a', 'Empresa de la prueba A22c, S.L.');
insert into public.bank_settings (account_id, company_id, cutover_date) values ('c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), '2026-10-01');
insert into public.treasury_account (id, account_id, company_id, kind, name) values (pg_temp.u(3), 'c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), 'cash', 'Banco de la prueba');
select pg_temp.cuenta(10, '57200001'), pg_temp.cuenta(12, '40000001');
-- Uno de octubre (después del inicio), dos de marzo (antes): solo el 301 y el 303 se revisan.
select pg_temp.asiento(111, '2026-03-05', 12, 10, 100, 'bank'), pg_temp.mov(301, '2026-03-05', -100, 111);
select pg_temp.asiento(112, '2026-04-06', 12, 10, 50, 'bank'), pg_temp.mov(302, '2026-04-06', -50, 112);
select pg_temp.asiento(113, '2026-10-07', 12, 10, 30, 'bank'), pg_temp.mov(303, '2026-10-07', -30, 113);
update public.bank_movement set before_cutover = true where id in (pg_temp.u(301), pg_temp.u(302));
-- Una factura de otro importe que llega ahora.
select pg_temp.asiento(101, '2026-11-01', 10, 12, 77, 'supplier_invoice'), pg_temp.recibida(201, 101, 'NUEVA-1', 'prueba/nueva.pdf');
update public.supplier_invoice set grand_total = 77, created_at = now() where id = pg_temp.u(201);
set local session_replication_role = origin;

do $$
declare d jsonb; m text;
begin
  -- 1 · Sin revisiones.
  d := pg_temp.lee();
  select string_agg(right(e ->> 'id', 3), ',' order by e ->> 'fecha') into m from jsonb_array_elements(d -> 'movimientos') e;
  if d ->> 'desde' <> '2026-10-01' or m is distinct from '303' or d -> 'revisiones' <> '[]'::jsonb or d -> 'recibidas' <> '[]'::jsonb then
    raise exception 'PRUEBA A22c · 1: % % % %', d ->> 'desde', m, d -> 'revisiones', d -> 'recibidas'; end if;
  raise notice 'PRUEBA A22c · 1: sin revisiones, como siempre. OK';

  -- 2 · Con ellas.
  insert into public.conta_justificante_revision (movement_id, account_id, company_id, estado, documento, pide_factura, lista, asiento, quien, el) values
    (pg_temp.u(301), 'c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), 'falta', 'Falta la factura', true, 7, pg_temp.u(111), 'Prueba', now() - interval '1 hour'),
    (pg_temp.u(303), 'c01a0000-0000-4000-8000-00000000000a', pg_temp.u(1), 'con_documento', 'Cierre de caja', false, null, pg_temp.u(113), 'Prueba', now() - interval '1 hour');
  d := pg_temp.lee();
  select string_agg(right(e ->> 'id', 3), ',' order by e ->> 'fecha') into m from jsonb_array_elements(d -> 'movimientos') e;
  if d ->> 'desde' <> '2026-03-05' or m is distinct from '301,303' then raise exception 'PRUEBA A22c · 2: % %', d ->> 'desde', m; end if;
  raise notice 'PRUEBA A22c · 2: con revisiones, desde la primera. OK';

  -- 3 · Lo que devuelve.
  select string_agg(concat_ws(' ', right(e ->> 'mov', 3), e ->> 'estado', e ->> 'documento', e ->> 'pide_factura', e ->> 'lista', right(e ->> 'asiento', 3)), '|' order by e ->> 'mov') into m
    from jsonb_array_elements(d -> 'revisiones') e;
  if m is distinct from '301 falta Falta la factura true 7 111|303 con_documento Cierre de caja 113' then raise exception 'PRUEBA A22c · 3: %', m; end if;
  select string_agg(concat_ws(' ', e ->> 'numero', e ->> 'pdf', (e ->> 'llego') is not null), '|') into m from jsonb_array_elements(d -> 'recibidas') e;
  if m is distinct from 'NUEVA-1 true t' then raise exception 'PRUEBA A22c · 3, facturas: %', m; end if;
  raise notice 'PRUEBA A22c · 3: cada revisión y las facturas llegadas después. OK';

  -- 4 · Los permisos.
  if has_table_privilege('authenticated', 'public.conta_justificante_revision', 'select, insert, update, delete') or has_table_privilege('anon', 'public.conta_justificante_revision', 'select')
     or not (select relrowsecurity from pg_class where oid = 'public.conta_justificante_revision'::regclass)
     or has_function_privilege('anon', 'public.conta_banco_justificantes_datos(uuid, date, date)', 'execute')
     or not has_function_privilege('authenticated', 'public.conta_banco_justificantes_datos(uuid, date, date)', 'execute')
     or not has_function_privilege('service_role', 'public.conta_banco_justificantes_datos(uuid, date, date)', 'execute') then raise exception 'PRUEBA A22c · 4: los permisos no son los que tienen que ser.'; end if;
  raise notice 'PRUEBA A22c · 4: los permisos. OK';
end $$;

-- 5 · La vuelta atrás.
delete from public.conta_justificante_revision;
\i supabase/vuelta-atras/20261224T1400_pvt87t_banco_revisado_uno_a_uno.down.sql
do $$ begin
  if md5(pg_get_functiondef('public.conta_banco_justificantes_datos(uuid, date, date)'::regprocedure)) is distinct from (select huella from a22c_antes)
     or to_regclass('public.conta_justificante_revision') is not null then
    raise exception 'PRUEBA A22c · 5: la vuelta atrás tiene que dejar la función como estaba y quitar la tabla.';
  end if;
  raise notice 'PRUEBA A22c: comprobaciones en verde';
end $$;
rollback;

-- supabase/staging/sql/20261209_a20i_revisiones_como_antes_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T0900 (A20i · las revisiones del 1008 y del 1266, como antes de la A20g), con \i dentro de
-- la transacción y ROLLBACK: staging no cambia. Se crea DENTRO de la transacción lo mismo que la prueba de la A20g (inventado,
-- T11), y se aplica la 0800 de la A20g.
--
--   1. Sin la empresa de QBO, la 0900 no hace nada.
--   2. La guarda: con otro visto bueno, PARA sin tocar nada.
--   3. La 0900: las revisiones, como antes de la A20g (204 · 25.991,81); el visto bueno, el de la A20g; lo demás igual.
--   4. Otra vez: PARA.
--   5. La vuelta atrás: todo EXACTAMENTE como después de la A20g, fila a fila.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20i: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create function pg_temp.foto() returns table (t text, k text, v text) language sql as $$
  select 'rev', id::text, to_jsonb(r)::text from public.conta_factura_revision r where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'vb', id::text, to_jsonb(v)::text from public.conta_factura_visto_bueno v where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'corr', id::text, to_jsonb(c)::text from public.conta_factura_correccion c where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'inc', id::text, to_jsonb(i)::text from public.conta_cegid_incidencia i where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
$$;

-- 1 · Sin la empresa de QBO, nada.
create temp table _c1 on commit drop as select (select count(*) from public.conta_factura_revision) b;
\i supabase/migrations/20261209T0900_a20i_revisiones_como_antes.sql
do $$ begin
  if (select b from _c1) <> (select count(*) from public.conta_factura_revision) then raise exception 'PRUEBA A20i · 1: la 0900 ha escrito algo sin la empresa de QBO.'; end if;
  raise notice 'PRUEBA A20i · 1: sin la empresa de QBO, la 0900 no hace nada. OK';
end $$;

-- 0 · Como en producción el 03/12, inventado.
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_m constant date := date '2026-11-01';
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba A20i', 'prueba-a20g-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (v_e, v_acc, 'Empresa de prueba A20i', 'B00000209');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, mandada_at, origen_clave, parte) values
    (v_e, v_acc, 'mov:a20g-1008', '2026-11', 1008, 1, '00001', '1', 'Prueba', 49.59, 60.00, 'mandada', 'Prueba', timestamptz '2026-11-30 18:00:00+00', 'mov:a20g-1008', 'decision'),
    (v_e, v_acc, 'tpv:a20g-1266', '2026-11', 1266, 2, '00001', '1', 'Prueba', 1000.00, 1000.00, 'mandada', 'Prueba', timestamptz '2026-11-30 18:00:00+00', 'tpv:a20g-1266', 'decision'),
    (v_e, v_acc, 'mov:a20g-1266', '2026-11', 1266, 3, '00001', '1', 'Prueba', 234.71, 284.00, 'mandada', 'Prueba', timestamptz '2026-11-30 18:00:00+00', 'mov:a20g-1266', 'decision');
  insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos, quien, quien_id) values
    (v_acc, v_e, v_m, 1008, '1', 'mov:a20g-1008', 'no_se_factura', '{"motivo": "ya_facturado", "factura": "2026/1/2524"}', 'Prueba', null),
    (v_acc, v_e, v_m, 1266, '1', 'tpv:a20g-1266', 'no_se_factura', '{"motivo": "suplido_recibido"}', 'Prueba', null);
  -- Las revisiones, como en producción: 204 «bien» por 25.991,81 (las que haya puesto algún disparador, fuera).
  delete from public.conta_factura_revision where company_id = v_e;
  insert into public.conta_factura_revision (account_id, company_id, mes, serie, cliente, total, estado, quien, at)
  select v_acc, v_e, v_m, '1', g, case when g = 1 then 4547.81 else 100.00 end, 'bien', 'Prueba', timestamptz '2026-12-01 08:00:00+00' from generate_series(1, 202) g;
  insert into public.conta_factura_revision (account_id, company_id, mes, serie, cliente, total, estado, quien, at, por_decision) values
    (v_acc, v_e, v_m, '1', 1008, 60.00, 'bien', 'Prueba', timestamptz '2026-12-01 08:00:00+00', null),
    (v_acc, v_e, v_m, '1', 1266, 1284.00, 'bien', 'Prueba', timestamptz '2026-12-01 08:00:00+00', 'Revisada al decidir: prueba');
  insert into public.conta_factura_visto_bueno (account_id, company_id, mes, serie, total, facturas, quien) values (v_acc, v_e, v_m, '1', 25991.81, 204, 'Prueba');
  raise notice 'PRUEBA A20i · 0: como en producción el 03/12, inventado';
end $$;
\i supabase/migrations/20261209T0800_a20g_visto_bueno_serie_1.sql
-- Como Julio a las 21:13: «Está bien» otra vez en el 1266, con 1.284,00.
update public.conta_factura_revision set sustituido_at = now(), sustituido_por = 'Prueba' where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and cliente = 1266 and sustituido_at is null;
insert into public.conta_factura_revision (account_id, company_id, mes, serie, cliente, total, estado, quien, at)
values ('f4e8032d-510a-4e57-914c-4b67732d8655', '58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01', '1', 1266, 1284.00, 'bien', 'Prueba', now());
create temp table _antes on commit drop as select * from pg_temp.foto();

-- 2 · La guarda: con otro visto bueno, PARA y no toca nada.
update public.conta_factura_visto_bueno set facturas = 204 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and sustituido_at is null;
savepoint guarda;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0900_a20i_revisiones_como_antes.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
\if :guarda_fallo
\echo 'PRUEBA A20i · 2: con otro visto bueno, la 0900 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20i · 2: con otro visto bueno, la 0900 no ha parado.'; end $$;
\endif
update public.conta_factura_visto_bueno set facturas = 203 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and sustituido_at is null;
do $$ begin
  if exists ((select * from pg_temp.foto() except select * from _antes) union all (select * from _antes except select * from pg_temp.foto())) then
    raise exception 'PRUEBA A20i · 2: la guarda ha dejado algo escrito.'; end if;
end $$;

-- 3 · La 0900.
\i supabase/migrations/20261209T0900_a20i_revisiones_como_antes.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
begin
  if (select count(*) from public.conta_factura_revision where company_id = v_e and sustituido_at is null and estado = 'bien') <> 204 then
    raise exception 'PRUEBA A20i · 3: las revisiones vivas no son 204.'; end if;
  if (select total from public.conta_factura_revision where company_id = v_e and cliente = 1008 and sustituido_at is null) <> 60.00
     or (select total from public.conta_factura_revision where company_id = v_e and cliente = 1266 and sustituido_at is null) <> 1284.00 then
    raise exception 'PRUEBA A20i · 3: el 1008 o el 1266 no quedan como antes de la A20g.'; end if;
  if (select count(*) from public.conta_factura_visto_bueno where company_id = v_e and sustituido_at is null and facturas = 203 and total = 24931.81) <> 1 then
    raise exception 'PRUEBA A20i · 3: el visto bueno ha cambiado.'; end if;
  if (select count(*) from ((select * from pg_temp.foto() except select * from _antes)) d) <> 1 then
    raise exception 'PRUEBA A20i · 3: la 0900 ha cambiado más de una fila (además del respaldo).'; end if;
  if exists (select * from pg_temp.foto() a where a.t <> 'rev' except select * from _antes where t <> 'rev')
     or exists (select * from _antes where t <> 'rev' except select * from pg_temp.foto() a where a.t <> 'rev') then
    raise exception 'PRUEBA A20i · 3: la 0900 ha tocado algo más que las revisiones.'; end if;
  raise notice 'PRUEBA A20i · 3: la del 1008, como antes de la A20g; la del 1266, la de Julio; el visto bueno, el de la A20g; lo demás igual. OK';
end $$;

-- 4 · Otra vez: PARA.
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0900_a20i_revisiones_como_antes.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'PRUEBA A20i · 4: otra vez, la 0900 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20i · 4: la 0900 se ha aplicado dos veces.'; end $$;
\endif

-- 5 · La vuelta atrás: todo EXACTAMENTE como después de la A20g.
\i supabase/vuelta-atras/20261209T0900_a20i_revisiones_como_antes.down.sql
do $$
declare v_n int;
begin
  select count(*) into v_n from ((select * from pg_temp.foto() except select * from _antes) union all (select * from _antes except select * from pg_temp.foto())) d;
  if v_n <> 0 then raise exception 'PRUEBA A20i · 5: después de la vuelta atrás, % filas no son como antes.', v_n; end if;
  raise notice 'PRUEBA A20i · 5: la vuelta atrás lo deja todo exactamente como estaba, fila a fila. OK';
end $$;

rollback;

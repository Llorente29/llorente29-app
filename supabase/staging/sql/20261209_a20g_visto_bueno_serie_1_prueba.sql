-- supabase/staging/sql/20261209_a20g_visto_bueno_serie_1_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T0800 (A20g · el visto bueno de la serie 1 de noviembre con lo que se factura), con \i dentro
-- de la transacción y ROLLBACK: staging no cambia. Se crean DENTRO de la transacción la cuenta y la empresa de QBO con sus ids, las
-- líneas del 1008 (60,00, ya facturada) y del 1266 (1.000,00 de suplido y 284,00), sus dos correcciones, 204 revisiones «bien» por
-- 25.991,81 € y el visto bueno de las 17:06, INVENTADOS (T11).
--
--   1. Sin la empresa de QBO, la 0800 no hace nada.
--   2. La guarda: con el visto bueno de otro total, PARA sin tocar nada.
--   3. La 0800: 203 revisiones vivas por 24.931,81; el 1008 sin revisión; el 1266 con una de 284,00; el visto bueno, 203 · 24.931,81;
--      las correcciones y las líneas, igual.
--   4. Otra vez: PARA.
--   5. La vuelta atrás: todo EXACTAMENTE como en el paso 0, fila a fila.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20g: esta base tiene cuentas de producción. No se toca nada.';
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
create temp table _c1 on commit drop as select (select count(*) from public.conta_factura_visto_bueno) a, (select count(*) from public.conta_factura_revision) b;
\i supabase/migrations/20261209T0800_a20g_visto_bueno_serie_1.sql
do $$ begin
  if (select a from _c1) <> (select count(*) from public.conta_factura_visto_bueno) or (select b from _c1) <> (select count(*) from public.conta_factura_revision) then
    raise exception 'PRUEBA A20g · 1: la 0800 ha escrito algo sin la empresa de QBO.'; end if;
  raise notice 'PRUEBA A20g · 1: sin la empresa de QBO, la 0800 no hace nada. OK';
end $$;

-- 0 · Como en producción el 03/12, inventado.
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_m constant date := date '2026-11-01';
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba A20g', 'prueba-a20g-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (v_e, v_acc, 'Empresa de prueba A20g', 'B00000208');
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
  raise notice 'PRUEBA A20g · 0: como en producción el 03/12, inventado';
end $$;
create temp table _foto on commit drop as select * from pg_temp.foto();

-- 2 · La guarda: con el visto bueno de otro total, PARA y no toca nada.
update public.conta_factura_visto_bueno set total = 25991.82 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
savepoint guarda;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0800_a20g_visto_bueno_serie_1.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
\if :guarda_fallo
\echo 'PRUEBA A20g · 2: con el visto bueno de otro total, la 0800 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20g · 2: con el visto bueno de otro total, la 0800 no ha parado.'; end $$;
\endif
update public.conta_factura_visto_bueno set total = 25991.81 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4';
do $$ begin
  if exists ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) then
    raise exception 'PRUEBA A20g · 2: la guarda ha dejado algo escrito.'; end if;
end $$;

-- 3 · La 0800.
\i supabase/migrations/20261209T0800_a20g_visto_bueno_serie_1.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
begin
  if (select count(*) from public.conta_factura_revision where company_id = v_e and sustituido_at is null and estado = 'bien') <> 203
     or (select sum(total) from public.conta_factura_revision where company_id = v_e and sustituido_at is null and estado = 'bien') <> 24931.81 then
    raise exception 'PRUEBA A20g · 3: las revisiones vivas no son 203 · 24.931,81.'; end if;
  if exists (select 1 from public.conta_factura_revision where company_id = v_e and cliente = 1008 and sustituido_at is null)
     or (select total from public.conta_factura_revision where company_id = v_e and cliente = 1266 and sustituido_at is null) <> 284.00 then
    raise exception 'PRUEBA A20g · 3: el 1008 o el 1266 no quedan como deben.'; end if;
  if (select count(*) from public.conta_factura_visto_bueno where company_id = v_e and sustituido_at is null and facturas = 203 and total = 24931.81) <> 1 then
    raise exception 'PRUEBA A20g · 3: el visto bueno no es 203 · 24.931,81.'; end if;
  if exists (select * from pg_temp.foto() a where a.t in ('corr', 'inc') except select * from _foto where t in ('corr', 'inc'))
     or exists (select * from _foto where t in ('corr', 'inc') except select * from pg_temp.foto() a where a.t in ('corr', 'inc')) then
    raise exception 'PRUEBA A20g · 3: la 0800 ha tocado correcciones o líneas.'; end if;
  raise notice 'PRUEBA A20g · 3: revisiones y visto bueno, 203 · 24.931,81; el 1008 sin revisión; el 1266 con 284,00; lo demás igual. OK';
end $$;

-- 4 · Otra vez: PARA.
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0800_a20g_visto_bueno_serie_1.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'PRUEBA A20g · 4: otra vez, la 0800 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20g · 4: la 0800 se ha aplicado dos veces.'; end $$;
\endif

-- 5 · La vuelta atrás: todo EXACTAMENTE como en el paso 0.
\i supabase/vuelta-atras/20261209T0800_a20g_visto_bueno_serie_1.down.sql
do $$
declare v_n int;
begin
  select count(*) into v_n from ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) d;
  if v_n <> 0 then raise exception 'PRUEBA A20g · 5: después de la vuelta atrás, % filas no son como antes.', v_n; end if;
  raise notice 'PRUEBA A20g · 5: la vuelta atrás lo deja todo exactamente como estaba, fila a fila. OK';
end $$;

rollback;

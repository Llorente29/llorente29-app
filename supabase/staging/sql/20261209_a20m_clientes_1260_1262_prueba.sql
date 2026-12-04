-- supabase/staging/sql/20261209_a20m_clientes_1260_1262_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T1300 (A20m), con \i dentro de la transacción y ROLLBACK: staging no cambia. Se crean
-- DENTRO de la transacción la cuenta y la empresa de QBO con sus ids, los clientes 1260, 1261 y 1262 de Cegid y las fichas
-- de 1260 y 1261, INVENTADOS (T11).
--   1. Sin la empresa de QBO, la 1300 no hace nada.
--   2. La guarda: con el 1262 ya con ficha, PARA sin tocar nada.
--   3. La 1300: los tres atados a la ficha con su NIF; la del 1262, nueva, con los datos de Cegid.
--   4. Otra vez: PARA.
--   5. La vuelta atrás: todo como en el paso 0.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20m: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
create function pg_temp.foto() returns table (t text, k text, v text) language sql as $$
  select 'p', id::text, to_jsonb(p)::text from public.party p where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'cc', company_id || '/' || party_id, to_jsonb(c)::text from public.conta_cobro_cliente c where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'at', id::text, to_jsonb(a)::text from public.conta_cegid_atado a where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'cf', party_id::text, (to_jsonb(f) - 'updated_at' - 'created_at')::text from public.customer_fiscal f where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
$$;
create temp table _c1 on commit drop as select (select count(*) from public.conta_cegid_atado) a;
\i supabase/migrations/20261209T1300_a20m_clientes_1260_1262.sql
do $$ begin
  if (select a from _c1) <> (select count(*) from public.conta_cegid_atado) then raise exception 'PRUEBA A20m · 1: la 1300 ha escrito algo sin la empresa de QBO.'; end if;
  raise notice 'PRUEBA A20m · 1: sin la empresa de QBO, la 1300 no hace nada. OK';
end $$;

do $$
declare v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba A20m', 'prueba-a20m-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (v_e, v_acc, 'Empresa de prueba A20m', 'B00000211');
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif, direccion, codigo_postal, poblacion, provincia) values
    (v_e, v_acc, 1260, 'Cliente 1260 de prueba', '10001260X', 'CL A 1', '28001', 'MADRID', 'MADRID'),
    (v_e, v_acc, 1261, 'Cliente 1261 de prueba', '10001261B', 'CL B 2', '28002', 'MADRID', 'MADRID'),
    (v_e, v_acc, 1262, 'Sociedad 1262 de prueba SL', 'B00001262', 'CL C 3', '28003', 'MADRID', 'MADRID');
  insert into public.party (account_id, name, tax_id, source) values
    (v_acc, 'Cliente 1260 de prueba', public.party_nif('10001260X'), 'migrated'),
    (v_acc, 'Cliente 1261 de prueba', public.party_nif('10001261B'), 'migrated');
  raise notice 'PRUEBA A20m · 0: como en producción, inventado';
end $$;
create temp table _foto on commit drop as select * from pg_temp.foto();

-- 2 · La guarda.
insert into public.party (id, account_id, name, tax_id, source) values ('98031ef0-a398-4221-a4ad-e0e6ebae7bf9', 'f4e8032d-510a-4e57-914c-4b67732d8655', 'Ya existe', null, 'manual');
savepoint guarda;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T1300_a20m_clientes_1260_1262.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
\if :guarda_fallo
\echo 'PRUEBA A20m · 2: con el id fijo ocupado, la 1300 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20m · 2: con el id fijo ocupado, la 1300 no ha parado.'; end $$;
\endif
delete from public.party where id = '98031ef0-a398-4221-a4ad-e0e6ebae7bf9';

-- 3 · La 1300.
\i supabase/migrations/20261209T1300_a20m_clientes_1260_1262.sql
do $$ begin
  if (select count(*) from public.conta_cobro_cliente c join public.party p on p.id = c.party_id
       join public.conta_cegid_cliente k on k.company_id = c.company_id and k.codigo = c.codigo_cliente
      where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and p.tax_id = public.party_nif(k.nif)) <> 3 then
    raise exception 'PRUEBA A20m · 3: no quedan los 3 atados a su ficha.'; end if;
  if not exists (select 1 from public.customer_fiscal where party_id = '98031ef0-a398-4221-a4ad-e0e6ebae7bf9' and legal_name = 'Sociedad 1262 de prueba SL'
                   and fiscal_postal_code = '28003' and entity_kind = 'company') then
    raise exception 'PRUEBA A20m · 3: la ficha del 1262 no lleva los datos de Cegid.'; end if;
  raise notice 'PRUEBA A20m · 3: los 3 atados; la ficha del 1262, con los datos de Cegid. OK';
end $$;

-- 4 · Otra vez: PARA.
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T1300_a20m_clientes_1260_1262.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'PRUEBA A20m · 4: otra vez, la 1300 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20m · 4: la 1300 se ha aplicado dos veces.'; end $$;
\endif

-- 5 · La vuelta atrás.
\i supabase/vuelta-atras/20261209T1300_a20m_clientes_1260_1262.down.sql
do $$
declare v_n int;
begin
  select count(*) into v_n from ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) d;
  if v_n <> 0 then raise exception 'PRUEBA A20m · 5: después de la vuelta atrás, % filas no son como antes.', v_n; end if;
  raise notice 'PRUEBA A20m · 5: la vuelta atrás lo deja todo como estaba. OK';
end $$;
rollback;

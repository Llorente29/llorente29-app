-- supabase/staging/sql/20261227_3vyijk_por1a_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T0500 (POR1a · el cerrojo) y de su vuelta atrás. En una transacción con ROLLBACK.
-- Todo inventado (T11). Cuenta A0 con marca (Sumied) y cuenta F0 sin marca (como Folvy).
--   1 · Alta con ficha en A0 (como la escribe manage-employee, con service_role): el perfil queda inactivo.
--   2 · Como ese usuario: company, party, journal_entry, conta_linea, employees y ninguna otra tabla de la cuenta enseñan filas.
--   3 · No se puede activar: ni el servidor ni un administrador de la cuenta; y él no puede quitarse la ficha ni activarse.
--   4 · Un responsable de centro (manager) con ficha se rechaza.
--   5 · A quien ya estaba activo sin ficha, al ponerle ficha se le cierra.
--   6 · El despacho sin ficha, el administrador con ficha y Folvy entero: como antes.
--   7 · La vuelta atrás.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA POR1a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

\i supabase/migrations/20261227T0500_3vyijk_por1a_cerrojo.sql

create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('a0c10000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, product_brand) values
  (pg_temp.i('a0'), 'Despacho de Prueba POR1a', 'prueba-por1a', 'sumied'),
  (pg_temp.i('f0'), 'Restaurante de Prueba POR1a', 'prueba-por1a-f', null);
insert into public.company (id, account_id, legal_name, tax_id) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa Inventada POR1a, S.L.', 'B00000111'),
  (pg_temp.i('c3'), pg_temp.i('f0'), 'Restaurante Inventado POR1a, S.L.', 'B00000333');
insert into public.party (account_id, name) values (pg_temp.i('a0'), 'Cliente Inventado POR1a');
insert into public.locations (id, account_id, company_id, name) values (pg_temp.i('b1'), pg_temp.i('a0'), pg_temp.i('c1'), 'Centro de prueba');
insert into public.locations (id, account_id, name) values (pg_temp.i('b3'), pg_temp.i('f0'), 'Local de prueba');
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-por1a.example' from unnest(array['e1','e2','e3','e4','e5','e6','e7']) n;
insert into public.employees (id, account_id, company_id, location_id, name, active) values
  (pg_temp.i('d1'), pg_temp.i('a0'), pg_temp.i('c1'), pg_temp.i('b1'), 'Persona Inventada Uno', true),
  (pg_temp.i('d2'), pg_temp.i('a0'), pg_temp.i('c1'), pg_temp.i('b1'), 'Persona Inventada Dos', true),
  (pg_temp.i('d5'), pg_temp.i('a0'), pg_temp.i('c1'), pg_temp.i('b1'), 'Persona Inventada Tres', true),
  (pg_temp.i('d3'), pg_temp.i('f0'), null, pg_temp.i('b3'), 'Camarero Inventado', true),
  (pg_temp.i('d4'), pg_temp.i('f0'), null, pg_temp.i('b3'), 'Encargado Inventado', true);

-- e1 administra A0 (con ficha); e2 es del despacho, sin ficha; e5 administra F0.
insert into public.user_profiles (user_id, account_id, role, active, display_name, employee_id) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A0', pg_temp.i('d2')),
  (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Despacho sin ficha', null),
  (pg_temp.i('e5'), pg_temp.i('f0'), 'admin', true, 'Admin Folvy', null),
  (pg_temp.i('e6'), pg_temp.i('f0'), 'worker', true, 'Camarero', pg_temp.i('d3')),
  (pg_temp.i('e7'), pg_temp.i('f0'), 'manager', true, 'Encargado', pg_temp.i('d4'));
-- 1 · El alta, como la hace manage-employee.
insert into public.user_profiles (user_id, account_id, role, active, display_name, employee_id) values
  (pg_temp.i('e3'), pg_temp.i('a0'), 'worker', true, 'Trabajadora de cliente', pg_temp.i('d1'));

create function pg_temp.activo(u text) returns int language sql as $$
  select active::int from public.user_profiles where user_id = pg_temp.i(u) $$;
create function pg_temp.igual(p_que text, p_vale numeric, p_esperado numeric) returns void language plpgsql as $$
begin
  if p_vale is distinct from p_esperado then raise exception 'PRUEBA POR1a · %: salió % y se esperaba %', p_que, p_vale, p_esperado; end if;
  raise notice 'ok · % = %', p_que, p_vale;
end $$;
create function pg_temp.como(p_user uuid, p_sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', '', true);
  perform set_config('role', 'authenticated', true);
  begin execute p_sql into n; exception when others then perform set_config('role', 'none', true); raise; end;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  return n;
end $$;
create function pg_temp.falla(q text, con text, p_user uuid default null) returns void language plpgsql as $$
begin
  begin
    if p_user is null then execute q; else perform pg_temp.como(p_user, q); end if;
  exception when others then
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    if position(con in sqlerrm) > 0 then raise notice 'ok · rechazado: %', sqlerrm; return; end if;
    raise exception 'FALLA: falló con «%», no con «%»', sqlerrm, con;
  end;
  raise exception 'FALLA: no falló, se esperaba «%»: %', con, q;
end $$;

select pg_temp.igual('1 · el alta con ficha en una cuenta con marca queda inactiva', pg_temp.activo('e3'), 0);

-- 2 · No lee nada. (El administrador sí ve filas: la prueba no está contando tablas vacías.)
select pg_temp.igual('2 · el administrador ve la empresa', pg_temp.como(pg_temp.i('e1'), 'with a as (select 1 from public.company where account_id = pg_temp.i(''a0'')) select count(*) from a'), 1);
select pg_temp.igual('2 · ella no ve ' || t, pg_temp.como(pg_temp.i('e3'), format('select count(*) from public.%I', t)), 0)
  from unnest(array['company', 'party', 'journal_entry', 'conta_linea', 'employees']) t;
-- Y ninguna otra tabla con account_id de esa cuenta le enseña una fila de las sembradas. (No cubre tablas vacías:
-- las ocho políticas de tienda que no exigen activo son de POR1c.)
do $$
declare r record; n bigint; v_malas text := '';
begin
  for r in select c.relname from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
              and has_table_privilege('authenticated', c.oid, 'select')
              and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'account_id' and not a.attisdropped)
            order by 1
  loop
    begin
      n := pg_temp.como(pg_temp.i('e3'), format('select count(*) from public.%I where account_id = %L', r.relname, pg_temp.i('a0')));
    exception when insufficient_privilege then n := 0;
    end;
    -- Su propio perfil, sí.
    if n > 0 and r.relname <> 'user_profiles' then v_malas := v_malas || ' ' || r.relname || '=' || n; end if;
  end loop;
  if v_malas <> '' then raise exception 'PRUEBA POR1a · la persona cerrada lee:%', v_malas; end if;
  raise notice 'ok · ninguna tabla de la cuenta le enseña filas';
end $$;

-- 3 · No se activa.
update public.user_profiles set active = true where user_id = pg_temp.i('e3');
select pg_temp.igual('3 · el servidor intenta activarla', pg_temp.activo('e3'), 0);
select pg_temp.como(pg_temp.i('e1'), 'with u as (update public.user_profiles set active = true where user_id = pg_temp.i(''e3'') returning 1) select count(*) from u');
select pg_temp.igual('3 · el administrador intenta activarla', pg_temp.activo('e3'), 0);
select pg_temp.falla('with u as (update public.user_profiles set active = true where user_id = auth.uid() returning 1) select count(*) from u', 'Tu propio papel', pg_temp.i('e3'));
select pg_temp.falla('with u as (update public.user_profiles set employee_id = null where user_id = auth.uid() returning 1) select count(*) from u', 'Solo un administrador', pg_temp.i('e3'));

-- 4 · Responsable de centro, todavía no.
select pg_temp.falla($q$insert into public.user_profiles (user_id, account_id, role, active, employee_id) values (pg_temp.i('e4'), pg_temp.i('a0'), 'manager', true, pg_temp.i('d2'))$q$, 'no hay responsables de centro');
select pg_temp.falla($q$update public.user_profiles set role = 'manager' where user_id = pg_temp.i('e3')$q$, 'no hay responsables de centro');

-- 5 · Activa sin ficha y se le pone ficha: se cierra.
update public.user_profiles set employee_id = pg_temp.i('d5') where user_id = pg_temp.i('e2');
select pg_temp.igual('5 · al ponerle ficha se cierra', pg_temp.activo('e2'), 0);
update public.user_profiles set employee_id = null where user_id = pg_temp.i('e2');
update public.user_profiles set active = true where user_id = pg_temp.i('e2');

-- 6 · Como antes.
select pg_temp.igual('6 · despacho sin ficha, activo', pg_temp.activo('e2'), 1),
       pg_temp.igual('6 · administrador con ficha, activo', pg_temp.activo('e1'), 1),
       pg_temp.igual('6 · trabajador de Folvy, activo', pg_temp.activo('e6'), 1),
       pg_temp.igual('6 · encargado de Folvy, activo', pg_temp.activo('e7'), 1);
select pg_temp.igual('6 · el trabajador de Folvy sigue viendo su ficha', pg_temp.como(pg_temp.i('e6'), 'select count(*) from public.employees where id = pg_temp.i(''d3'')'), 1);

-- 7 · La vuelta atrás.
\i supabase/vuelta-atras/20261227T0500_3vyijk_por1a_cerrojo.down.sql
update public.user_profiles set active = true where user_id = pg_temp.i('e3');
select pg_temp.igual('7 · sin cerrojo, se puede activar', pg_temp.activo('e3'), 1);

rollback;

-- supabase/staging/sql/20261226_qm9dtk_local_de_otra_cuenta_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T2340 (a un responsable, solo locales de su cuenta) y de su vuelta atrás. En una transacción con
-- ROLLBACK. Todo inventado (T11).
--   1 · El administrador de A asigna un local de A a su responsable, y el responsable lo lleva.
--   2 · No puede asignarle uno de B, ni cambiar la fila a uno de B. Tampoco con la clave de servicio.
--   3 · El administrador de A sigue sin poder tocar los responsables de B.
--   4 · La vuelta atrás quita el disparador y su función.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA qm9dtk: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

\i supabase/migrations/20261226T2340_qm9dtk_responsable_solo_locales_de_su_cuenta.sql

create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('0b9d7c00-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug) values (pg_temp.i('a0'), 'Cuenta A de prueba qm9dtk', 'prueba-qm9dtk-a'), (pg_temp.i('b0'), 'Cuenta B de prueba qm9dtk', 'prueba-qm9dtk-b');
insert into public.locations (id, account_id, name) values (pg_temp.i('a1'), pg_temp.i('a0'), 'Local A1'), (pg_temp.i('a2'), pg_temp.i('a0'), 'Local A2'), (pg_temp.i('b1'), pg_temp.i('b0'), 'Local B1');
insert into auth.users (id, email) values (pg_temp.i('e1'), 'admin-a@prueba-qm9dtk.example'), (pg_temp.i('e2'), 'resp-a@prueba-qm9dtk.example'), (pg_temp.i('e3'), 'resp-b@prueba-qm9dtk.example');
insert into public.user_profiles (id, user_id, account_id, role, active, display_name) values
  (pg_temp.i('f1'), pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A'),
  (pg_temp.i('f2'), pg_temp.i('e2'), pg_temp.i('a0'), 'manager', true, 'Responsable A'),
  (pg_temp.i('f3'), pg_temp.i('e3'), pg_temp.i('b0'), 'manager', true, 'Responsable B');

-- Ejecuta una orden como esa persona y devuelve 'OK' o el SQLSTATE del rechazo.
create function pg_temp.como(p_user uuid, p_sql text) returns text language plpgsql as $$
declare r text := 'OK';
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin execute p_sql; exception when others then r := sqlstate; end;
  perform set_config('role', 'none', true);
  return r;
end $$;
create function pg_temp.igual(p_que text, p_vale text, p_esperado text) returns void language plpgsql as $$
begin
  if p_vale is distinct from p_esperado then raise exception 'PRUEBA qm9dtk · %: salió % y se esperaba %', p_que, p_vale, p_esperado; end if;
  raise notice 'ok · % = %', p_que, p_vale;
end $$;

do $$
declare
  admin uuid := pg_temp.i('e1');
  alta text := 'insert into public.manager_locations (user_profile_id, location_id) values (%L, %L)';
begin
  perform pg_temp.igual('1 · local propio', pg_temp.como(admin, format(alta, pg_temp.i('f2'), pg_temp.i('a1'))), 'OK');
  perform pg_temp.igual('1 · el responsable lo lleva', (select count(*)::text from public.manager_locations where user_profile_id = pg_temp.i('f2')), '1');
  perform pg_temp.igual('2 · local de otra cuenta', pg_temp.como(admin, format(alta, pg_temp.i('f2'), pg_temp.i('b1'))), '42501');
  perform pg_temp.igual('2 · cambiar la fila a un local de otra cuenta',
    pg_temp.como(admin, format('update public.manager_locations set location_id = %L where user_profile_id = %L', pg_temp.i('b1'), pg_temp.i('f2'))), '42501');
  perform pg_temp.igual('2 · cambiar a otro local propio',
    pg_temp.como(admin, format('update public.manager_locations set location_id = %L where user_profile_id = %L', pg_temp.i('a2'), pg_temp.i('f2'))), 'OK');
  perform pg_temp.igual('3 · responsable de otra cuenta, con su local', pg_temp.como(admin, format(alta, pg_temp.i('f3'), pg_temp.i('b1'))), '42501');
  -- 2 · con la clave de servicio (las edge functions), que no pasa por las políticas.
  begin
    insert into public.manager_locations (user_profile_id, location_id) values (pg_temp.i('f2'), pg_temp.i('b1'));
    raise exception 'PRUEBA qm9dtk: sin políticas tampoco debía entrar un local de otra cuenta';
  exception when insufficient_privilege then raise notice 'ok · 2 · sin políticas, tampoco';
  end;
  perform pg_temp.igual('al final, solo el local propio', (select string_agg(location_id::text, ',') from public.manager_locations where user_profile_id in (pg_temp.i('f2'), pg_temp.i('f3'))), pg_temp.i('a2')::text);
end $$;

\i supabase/vuelta-atras/20261226T2340_qm9dtk_responsable_solo_locales_de_su_cuenta.down.sql
do $$
begin
  perform pg_temp.igual('4 · sin disparador', (select count(*)::text from pg_trigger where tgname = 'manager_locations_misma_cuenta'), '0');
  perform pg_temp.igual('4 · sin función', (select count(*)::text from pg_proc where proname = 'manager_locations_misma_cuenta'), '0');
end $$;
rollback;

-- supabase/staging/sql/20261228_4y92tj_nominas_cegid_ceden_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261228T1800 (LAB3i · las nóminas de Cegid ceden el paso a las sociedades) y de su vuelta atrás. Necesita la 20261228T1600.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA LAB3i: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select to_regprocedure('public._lab_nominas_cegid_sociedades(timestamptz)') is not null as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261228T1800_4y92tj_nominas_cegid_ceden_a_sociedades.down.sql
\endif
create temp table antes on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace;
\i supabase/migrations/20261228T1800_4y92tj_nominas_cegid_ceden_a_sociedades.sql
\i supabase/vuelta-atras/20261228T1800_4y92tj_nominas_cegid_ceden_a_sociedades.down.sql
create temp table despues on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace;
do $$ begin
  if exists ((select * from antes except select * from despues) union all (select * from despues except select * from antes)) then raise exception 'LAB3i: la vuelta atrás no lo deja como estaba'; end if;
end $$;
\i supabase/migrations/20261228T1800_4y92tj_nominas_cegid_ceden_a_sociedades.sql
\i supabase/migrations/20261228T1800_4y92tj_nominas_cegid_ceden_a_sociedades.sql

create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'PRUEBA LAB3i · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;
-- ¿Ceden, a esa hora de Madrid de un día fijo?
create function pg_temp.a_las(p_hora text) returns text language sql as $$ select public._lab_nominas_cegid_sociedades(('2026-12-28 ' || p_hora)::timestamp at time zone 'Europe/Madrid')::text $$;

update public.conta_alta_sociedad set estado = 'anulada', reservada_en = null;
select pg_temp.igual('sin sociedades, no ceden', pg_temp.a_las('21:00'), 'false');
insert into public.accounts (id, name, slug, product_brand) values ('3d3f0000-0000-4000-8000-0000000000a0', 'Despacho de Prueba LAB3i', 'prueba-lab3i', 'sumied');
insert into public.conta_alta_sociedad (account_id, codigo, orden, inicio, ejercicios, ok_por, ok_por_nombre, ok_texto, siguiente_intento)
  values ('3d3f0000-0000-4000-8000-0000000000a0', '9001', 1, '2026-01-01', array['2026'], '3d3f0000-0000-4000-8000-0000000000b0', 'Persona Inventada', 'prueba', '2026-12-28 19:00'::timestamp at time zone 'Europe/Madrid');
select pg_temp.igual('la cuenta puede salir', public.cuenta_puede_salir('3d3f0000-0000-4000-8000-0000000000a0')::text, 'true');
select pg_temp.igual('de día, con una esperando a las 19:00, se leen nóminas', pg_temp.a_las('17:00'), 'false');
select pg_temp.igual('a las 18:54, aún', pg_temp.a_las('18:54'), 'false');
select pg_temp.igual('a las 18:55 ya ceden', pg_temp.a_las('18:55'), 'true');
select pg_temp.igual('a las 22:00', pg_temp.a_las('22:00'), 'true');
update public.conta_alta_sociedad set siguiente_intento = null where codigo = '9001' and estado = 'pendiente';
select pg_temp.igual('de día, sin hora puesta, no cuenta', pg_temp.a_las('12:00'), 'false');
select pg_temp.igual('de madrugada', pg_temp.a_las('01:30'), 'true');
update public.conta_alta_sociedad set siguiente_intento = '2026-12-28 23:30'::timestamp at time zone 'Europe/Madrid' where codigo = '9001' and estado = 'pendiente';
select pg_temp.igual('si la próxima es mucho más tarde, se lee mientras', pg_temp.a_las('21:00'), 'false');
-- Una entrando de día, y por la función que mira la cola.
update public.conta_alta_sociedad set estado = 'en_curso', reservada_en = now() where codigo = '9001' and estado = 'pendiente';
select pg_temp.igual('entrando ahora mismo, a cualquier hora', public._lab_nominas_cegid_ocupado()::text, 'true');
select pg_temp.igual('y la cola queda vacía', (select count(*)::text from public._lab_nominas_cegid_cola(true)), '0');
update public.conta_alta_sociedad set estado = 'dentro', reservada_en = null where codigo = '9001' and estado = 'en_curso';
select pg_temp.igual('dentro: siguen las nóminas', pg_temp.a_las('21:00') || public._lab_nominas_cegid_sociedades()::text, 'falsefalse');
-- Cola frenada por tres fallos iguales: no va a entrar ninguna y las nóminas no se quedan paradas.
update public.conta_alta_sociedad set estado = 'pendiente', siguiente_intento = null where codigo = '9001' and estado = 'dentro';
insert into public.conta_alta_sociedad (account_id, codigo, orden, inicio, ejercicios, ok_por, ok_por_nombre, ok_texto, estado, causa)
  select '3d3f0000-0000-4000-8000-0000000000a0', (9001 + g)::text, 1 + g, '2026-01-01', array['2026'], '3d3f0000-0000-4000-8000-0000000000b0', 'Persona Inventada', 'prueba', 'fallo', 'causa_inventada' from generate_series(1, 3) g;
select pg_temp.igual('frenada, no ceden', pg_temp.a_las('21:00'), 'false');
do $$ begin
  if has_function_privilege('authenticated', 'public._lab_nominas_cegid_sociedades(timestamptz)', 'execute') or has_function_privilege('anon', 'public._lab_nominas_cegid_ocupado()', 'execute') then
    raise exception 'PRUEBA LAB3i: una persona puede llamar a lo del servidor'; end if;
end $$;
\echo PRUEBA LAB3i: todo bien
rollback;

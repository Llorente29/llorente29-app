-- supabase/staging/sql/20261224_c44qpk_dos_tablas_rls_prueba.sql
--
-- SOLO STAGING. Prueba de la AUD1 (20261224T1052_c44qpk_dos_tablas_rls). Todo inventado, en ROLLBACK.
-- public.conta_s01q_tienda_antes no existe en staging: la prueba la crea como la S01q, con los permisos de fábrica, y pasa la 1052 encima
-- (así también prueba que se puede pasar dos veces). public.football_team_city sí existe.
--   1. anon y authenticated no pueden leer, añadir, cambiar ni borrar en ninguna de las dos.
--   2. service_role, que es con quien entra sports-events, cuenta, guarda (upsert) y lee los equipos como antes.
--   3. La vuelta atrás de la S01q sigue devolviendo la tienda a su local, y quita la copia.
--   4. La vuelta atrás de la 1052 deja las dos como estaban.
--   5. Si una función usa alguna de las dos, la 1052 para.
-- sin usuario: prueba los permisos de los tres roles (anon, authenticated y service_role), no la sesión de nadie.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA aud1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
create table if not exists public.conta_s01q_tienda_antes (
  tabla text not null, fila uuid not null, location_id uuid, brand_id uuid, primary key (tabla, fila));
grant all on public.conta_s01q_tienda_antes to anon, authenticated;
do $$
declare a uuid := gen_random_uuid(); c uuid := gen_random_uuid(); s uuid := gen_random_uuid(); l uuid := gen_random_uuid();
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Cuenta inventada', 'aud1-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (c, a, 'Empresa Inventada SL', 'B99999997');
  insert into public.locations (id, account_id, name) values (l, a, 'Local inventado');
  insert into public.platform_store (id, account_id, company_id, provider, external_text) values (s, a, c, 'glovo', 'Tienda inventada aud1');
  insert into public.conta_s01q_tienda_antes (tabla, fila, location_id) values ('platform_store', s, l);
  perform set_config('aud1.local', l::text, true);
  perform set_config('aud1.tienda', s::text, true);
end $$;
\i supabase/migrations/20261224T1052_c44qpk_dos_tablas_rls.sql

do $$
declare r text; t text; q text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    foreach t in array array['conta_s01q_tienda_antes', 'football_team_city'] loop
      foreach q in array array['select 1 from public.%I limit 1', 'insert into public.%I default values', 'update', 'delete from public.%I where false'] loop
        if q = 'update' then q := case t when 'football_team_city' then 'update public.%I set city = city where false' else 'update public.%I set tabla = tabla where false' end; end if;
        begin
          execute format('set local role %I', r);
          execute format(q, t);
          raise exception 'PRUEBA aud1 · 1: % ha podido: %', r, format(q, t) using errcode = 'P0099';
        exception when insufficient_privilege then null; end;
        reset role;
      end loop;
    end loop;
  end loop;
end $$;

set local role service_role;
do $$
declare n int;
begin
  select count(*) into n from public.football_team_city;
  for k in 1..2 loop
    insert into public.football_team_city (team_id, team_name, city, league) values (-1, 'Equipo inventado', 'Ciudad inventada', 'LaLiga')
    on conflict (team_id) do update set city = excluded.city, updated_at = now();
  end loop;
  if (select count(*) from public.football_team_city) <> n + 1 or (select city from public.football_team_city where team_id = -1) <> 'Ciudad inventada' then
    raise exception 'PRUEBA aud1 · 2: service_role no guarda o no lee los equipos.';
  end if;
end $$;
reset role;

savepoint cerradas;
\i supabase/vuelta-atras/20261102T1217_s01q_foodint_tiendas.down.sql
do $$ begin
  if (select location_id::text from public.platform_store where id = current_setting('aud1.tienda')::uuid) is distinct from current_setting('aud1.local') then raise exception 'PRUEBA aud1 · 3: la vuelta atrás de la S01q no devuelve la tienda a su local.'; end if;
  if to_regclass('public.conta_s01q_tienda_antes') is not null then raise exception 'PRUEBA aud1 · 3: la vuelta atrás de la S01q no quita la copia.'; end if;
end $$;
rollback to savepoint cerradas;

\i supabase/vuelta-atras/20261224T1052_c44qpk_dos_tablas_rls.down.sql
do $$ begin
  if exists (select 1 from pg_class where oid in ('public.conta_s01q_tienda_antes'::regclass, 'public.football_team_city'::regclass) and relrowsecurity)
     or not has_table_privilege('anon', 'public.conta_s01q_tienda_antes', 'delete') or not has_table_privilege('anon', 'public.football_team_city', 'select')
     or has_table_privilege('anon', 'public.football_team_city', 'insert, update, delete, truncate') then raise exception 'PRUEBA aud1 · 4: la vuelta atrás no las deja como estaban.'; end if;
end $$;
rollback to savepoint cerradas;

\i supabase/vuelta-atras/20261224T1052_c44qpk_dos_tablas_rls.down.sql
create function public.aud1_inventada() returns bigint language sql as 'select count(*) from public.football_team_city';
savepoint con_uso;
\set ON_ERROR_STOP off
\i supabase/migrations/20261224T1052_c44qpk_dos_tablas_rls.sql
\set ON_ERROR_STOP on
rollback to savepoint con_uso;
do $$ begin
  if exists (select 1 from pg_class where oid = 'public.football_team_city'::regclass and relrowsecurity) then raise exception 'PRUEBA aud1 · 5: con una función que la usa, la ha cerrado.'; end if;
  raise notice 'PRUEBA aud1: bien.';
end $$;
rollback;

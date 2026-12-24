-- supabase/migrations/20261224T1052_c44qpk_dos_tablas_rls.sql
--
-- AUD1 (24/12) · DOS TABLAS ABIERTAS SIN SESIÓN, CERRADAS (Julio, 24/12: «Activa RLS y quita los permisos a anon y authenticated»).
--   conta_s01q_tienda_antes  la copia de la S01q (20261102T1217), solo para su vuelta atrás. Se podía leer, cambiar y borrar sin sesión.
--   football_team_city       equipos y su ciudad. Se podía leer sin sesión. Solo la usa la función sports-events, con service_role,
--                            que conserva sus permisos y no pasa por la protección por filas.
-- Enciende la protección por filas, sin ninguna política, y quita los permisos a anon y authenticated. Ni una fila cambia.
-- Guarda: si en la base hay una función o una vista que use alguna de las dos, para sin tocar nada.
-- Vuelta atrás: supabase/vuelta-atras/20261224T1052_c44qpk_dos_tablas_rls.down.sql
--
-- cambia: public.conta_s01q_tienda_antes · prueba: supabase/staging/sql/20261224_c44qpk_dos_tablas_rls_prueba.sql
-- cambia: public.football_team_city · prueba: supabase/staging/sql/20261224_c44qpk_dos_tablas_rls_prueba.sql
do $$
declare v_funciones int; v_dependen int;
begin
  select count(*) into v_funciones from pg_proc where prosrc ~ '\m(conta_s01q_tienda_antes|football_team_city)\M';
  select count(*) into v_dependen from pg_depend
   where refclassid = 'pg_class'::regclass and classid in ('pg_rewrite'::regclass, 'pg_proc'::regclass)
     and refobjid in (to_regclass('public.conta_s01q_tienda_antes'), to_regclass('public.football_team_city'));
  if v_funciones + v_dependen > 0 then
    raise exception 'AUD1: % funciones y % vistas usan alguna de las dos tablas: no se toca nada.', v_funciones, v_dependen;
  end if;
end $$;
alter table if exists public.conta_s01q_tienda_antes enable row level security;
alter table if exists public.football_team_city enable row level security;
do $$
declare t text;
begin
  foreach t in array array['conta_s01q_tienda_antes', 'football_team_city'] loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on public.%I from public, anon, authenticated', t);
    end if;
  end loop;
end $$;

-- supabase/migrations/20261223T0540_00e0or_registros_internos_rls.sql
--
-- AUD1 (23/12) · REGISTROS INTERNOS, CON SU PROTECCIÓN POR FILAS. Cuatro tablas de trabajo interno (dos copias de seguridad
-- y dos rastros de rellenos) nacieron sin ella. Nadie las lee desde la aplicación: solo
-- funciones «security definer», que son de la dueña de las tablas y no pasan por la protección.
--
-- Qué hace: enciende la protección por filas, sin ninguna política, y quita los permisos a anon y authenticated. Ni una fila
-- cambia. Cada tabla, solo si existe (en una base nueva pueden faltar las copias).
-- La base del vigía de modificadores está igual, pero su nombre la pone en el camino del pedido: va aparte, con «autorizo».
-- Vuelta atrás: supabase/vuelta-atras/20261223T0540_00e0or_registros_internos_rls.down.sql
--
-- cambia: public._backup_20260906_modifier_recipe_impact · prueba: supabase/staging/sql/20261223_registros_internos_rls_prueba.sql
-- cambia: public._backup_gsc_20260916_fv001 · prueba: supabase/staging/sql/20261223_registros_internos_rls_prueba.sql
-- cambia: public.r03_entrega_relleno · prueba: supabase/staging/sql/20261223_registros_internos_rls_prueba.sql
-- cambia: public.sello_listo_recuperado_log · prueba: supabase/staging/sql/20261223_registros_internos_rls_prueba.sql
-- Lo que había, al registro de la ejecución: solo números.
do $$
declare v_abiertas int; v_todas int;
begin
  select count(*) filter (where relname in ('_backup_20260906_modifier_recipe_impact', '_backup_gsc_20260916_fv001', 'r03_entrega_relleno', 'sello_listo_recuperado_log')), count(*)
    into v_abiertas, v_todas
    from pg_class
   where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity
     and has_table_privilege('anon', oid, 'select, insert, update, delete');
  raise warning 'AUD1 · antes: % de estos 4 registros sin protección; % tablas así en total', v_abiertas, v_todas;
end $$;
alter table if exists public._backup_20260906_modifier_recipe_impact enable row level security;
alter table if exists public._backup_gsc_20260916_fv001 enable row level security;
alter table if exists public.r03_entrega_relleno enable row level security;
alter table if exists public.sello_listo_recuperado_log enable row level security;
do $$
declare t text;
begin
  foreach t in array array['_backup_20260906_modifier_recipe_impact', '_backup_gsc_20260916_fv001', 'r03_entrega_relleno', 'sello_listo_recuperado_log'] loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on public.%I from anon, authenticated', t);
    end if;
  end loop;
end $$;

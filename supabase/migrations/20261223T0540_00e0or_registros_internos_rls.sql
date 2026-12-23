-- supabase/migrations/20261223T0540_00e0or_registros_internos_rls.sql
--
-- AUD1 (23/12) · REGISTROS INTERNOS, CON SU PROTECCIÓN POR FILAS. Cinco tablas de trabajo interno (dos copias de seguridad,
-- la base del vigía de modificadores y dos rastros de rellenos) nacieron sin ella. Nadie las lee desde la aplicación: solo
-- funciones «security definer», que son de la dueña de las tablas y no pasan por la protección.
--
-- Qué hace: enciende la protección por filas, sin ninguna política, y quita los permisos a anon y authenticated. Ni una fila
-- cambia. Cada tabla, solo si existe (en una base nueva pueden faltar las copias).
-- Vuelta atrás: supabase/vuelta-atras/20261223T0540_00e0or_registros_internos_rls.down.sql
--
-- cambia: public._backup_20260906_modifier_recipe_impact · prueba: supabase/staging/sql/20261223_registros_internos_rls_prueba.sql
-- cambia: public._backup_gsc_20260916_fv001 · prueba: supabase/staging/sql/20261223_registros_internos_rls_prueba.sql
-- cambia: public.modifier_zero_cost_baseline · prueba: supabase/staging/sql/20261223_registros_internos_rls_prueba.sql
-- cambia: public.r03_entrega_relleno · prueba: supabase/staging/sql/20261223_registros_internos_rls_prueba.sql
-- cambia: public.sello_listo_recuperado_log · prueba: supabase/staging/sql/20261223_registros_internos_rls_prueba.sql
alter table if exists public._backup_20260906_modifier_recipe_impact enable row level security;
alter table if exists public._backup_gsc_20260916_fv001 enable row level security;
alter table if exists public.modifier_zero_cost_baseline enable row level security;
alter table if exists public.r03_entrega_relleno enable row level security;
alter table if exists public.sello_listo_recuperado_log enable row level security;
do $$
declare t text;
begin
  foreach t in array array['_backup_20260906_modifier_recipe_impact', '_backup_gsc_20260916_fv001', 'modifier_zero_cost_baseline', 'r03_entrega_relleno', 'sello_listo_recuperado_log'] loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on public.%I from anon, authenticated', t);
    end if;
  end loop;
end $$;

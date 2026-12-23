-- supabase/vuelta-atras/20261223T0540_00e0or_registros_internos_rls.down.sql
--
-- Deja las cinco tablas como estaban: sin protección por filas y con los permisos de fábrica de Supabase.
alter table if exists public._backup_20260906_modifier_recipe_impact disable row level security;
alter table if exists public._backup_gsc_20260916_fv001 disable row level security;
alter table if exists public.modifier_zero_cost_baseline disable row level security;
alter table if exists public.r03_entrega_relleno disable row level security;
alter table if exists public.sello_listo_recuperado_log disable row level security;
do $$
declare t text;
begin
  foreach t in array array['_backup_20260906_modifier_recipe_impact', '_backup_gsc_20260916_fv001', 'modifier_zero_cost_baseline', 'r03_entrega_relleno', 'sello_listo_recuperado_log'] loop
    if to_regclass('public.' || t) is not null then
      execute format('grant all on public.%I to anon, authenticated', t);
    end if;
  end loop;
end $$;

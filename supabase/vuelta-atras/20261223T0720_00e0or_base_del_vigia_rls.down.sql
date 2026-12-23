-- supabase/vuelta-atras/20261223T0720_00e0or_base_del_vigia_rls.down.sql
--
-- La deja como estaba: sin protección por filas y con los permisos de fábrica de Supabase.
alter table public.modifier_zero_cost_baseline disable row level security;
grant all on public.modifier_zero_cost_baseline to anon, authenticated;

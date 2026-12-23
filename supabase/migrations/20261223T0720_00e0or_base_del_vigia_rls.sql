-- supabase/migrations/20261223T0720_00e0or_base_del_vigia_rls.sql
--
-- AUD1 (23/12) · LA BASE DEL VIGÍA DE MODIFICADORES, CON SU PROTECCIÓN POR FILAS. La quinta de los registros internos de la
-- 20261223T0540. Solo la lee y escribe public.modifier_zero_cost_watchdog, «security definer» y de la misma dueña, que no
-- pasa por la protección. Ningún pedido la toca: está en el camino del pedido solo por su nombre (modifier_…), y por eso va
-- con «autorizo» (Julio, 23/12). Ni una fila cambia.
-- Vuelta atrás: supabase/vuelta-atras/20261223T0720_00e0or_base_del_vigia_rls.down.sql
--
-- cambia: public.modifier_zero_cost_baseline · prueba: supabase/staging/sql/20261223_base_del_vigia_rls_prueba.sql
alter table public.modifier_zero_cost_baseline enable row level security;
revoke all on public.modifier_zero_cost_baseline from anon, authenticated;

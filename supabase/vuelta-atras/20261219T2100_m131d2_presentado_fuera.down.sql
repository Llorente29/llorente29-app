-- supabase/vuelta-atras/20261219T2100_m131d2_presentado_fuera.down.sql
-- M131d2 · Vuelta atrás: quita las dos funciones nuevas. No toca ninguna fila (los 131 guardados se quedan en conta_modelo_fraccionado).
drop function if exists public.conta_modelo_131_cuadre(uuid, integer, integer, jsonb);
drop function if exists public.conta_modelo_traer_erp10_131(uuid, jsonb, text);

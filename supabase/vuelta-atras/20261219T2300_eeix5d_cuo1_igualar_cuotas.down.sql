-- supabase/vuelta-atras/20261219T2300_eeix5d_cuo1_igualar_cuotas.down.sql
-- CUO1 · vuelta atrás: fuera la función añadida. No toca ninguna fila (la 2300 no cambia datos al aplicarse).
drop function if exists public.conta_cobro_igualar_cuotas(uuid, text, jsonb);

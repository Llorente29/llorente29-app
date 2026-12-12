-- supabase/vuelta-atras/20261210T0625_e9b_recibos_y_cobros.down.sql
-- Vuelta atrás de la 20261210T0625 (E9b · paso 1): quita la función que lee la pantalla «Recibos y cobros». No toca nada
-- más: la función solo leía.
drop function if exists public.conta_recibos_cobros(uuid, text);

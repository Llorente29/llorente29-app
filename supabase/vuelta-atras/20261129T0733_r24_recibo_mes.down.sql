-- supabase/vuelta-atras/20261129T0733_r24_recibo_mes.down.sql
-- Vuelta atrás de la 20261129T0733 (R24 · paso 1): quita la función y las dos tablas nuevas (con lo que rellenó). No
-- toca nada más.
drop function if exists public.conta_recibos_control_igualar(uuid, text);
drop table if exists public.conta_recibo_control_evento;
drop table if exists public.conta_recibo_control;

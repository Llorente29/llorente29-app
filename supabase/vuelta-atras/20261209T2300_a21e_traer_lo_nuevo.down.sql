-- supabase/vuelta-atras/20261209T2300_a21e_traer_lo_nuevo.down.sql
-- A21e · vuelta atrás de la 2300: las dos funciones nuevas, fuera. Lo traído con ellas se queda (validado, como lo dado por bueno).
drop function if exists public.conta_traer_lo_nuevo(uuid, date, date, jsonb, text);
drop function if exists public.conta_traer_lo_nuevo_conocidos(uuid, date, date);

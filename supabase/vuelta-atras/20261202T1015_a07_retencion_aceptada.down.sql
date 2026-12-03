-- supabase/vuelta-atras/20261202T1015_a07_retencion_aceptada.down.sql
-- Vuelta atrás de la 1015 (A07): fuera la función y la tabla de «Está bien así, facturar».
drop function if exists public.conta_cegid_aceptar_retencion(uuid, text, boolean, integer);
drop table if exists public.conta_cegid_retencion_aceptada;

-- supabase/vuelta-atras/20261214T1305_fp2d_calendario_suspension.down.sql
--
-- FP2d · Vuelta atrás de la 1305: se quitan las dos funciones y la columna del día de suspensión (sin suspensión).
drop function if exists public.conta_recobro_avisos(uuid);
drop function if exists public.conta_recobro_avisos_guardar(uuid, integer, integer, integer, jsonb, text);
alter table public.conta_recobro_ajuste drop constraint if exists conta_recobro_ajuste_suspension_dia;
alter table public.conta_recobro_ajuste drop column if exists suspension_dia;

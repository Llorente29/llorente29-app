-- supabase/vuelta-atras/20261214T1745_fp2g_plantilla_aviso.down.sql
--
-- FP2g · Vuelta atrás de la 1745: se quitan las dos funciones y la columna de la plantilla (los avisos, de serie).
drop function if exists public.conta_recobro_modelo(uuid);
drop function if exists public.conta_recobro_modelo_guardar(uuid, integer, integer, integer, jsonb, jsonb, text);
alter table public.conta_recobro_ajuste drop constraint if exists conta_recobro_ajuste_plantilla_objeto;
alter table public.conta_recobro_ajuste drop column if exists plantilla;

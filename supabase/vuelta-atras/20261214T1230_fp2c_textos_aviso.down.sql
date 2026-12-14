-- supabase/vuelta-atras/20261214T1230_fp2c_textos_aviso.down.sql
--
-- FP2c · Vuelta atrás de la 1230: se quita la función y la columna de los textos propios (los avisos vuelven al de serie).
drop function if exists public.conta_recobro_textos(uuid);
drop function if exists public.conta_recobro_textos_guardar(uuid, jsonb, text);
alter table public.conta_recobro_ajuste drop constraint if exists conta_recobro_ajuste_textos_objeto;
alter table public.conta_recobro_ajuste drop column if exists textos;

-- supabase/vuelta-atras/20261214T1352_fp2e_envio_avisos.down.sql
--
-- FP2e · Vuelta atrás de la 1352: se quitan las funciones, las dos tablas nuevas y la columna del texto enviado.
drop function if exists public.conta_recobro_envio_empezar(uuid, text, boolean, boolean, integer, text, text);
drop function if exists public.conta_recobro_envio_resultado(text, uuid, boolean, text, text, text, text, text, text);
drop function if exists public.conta_recobro_suspensiones(uuid);
drop function if exists public.conta_recobro_envios(uuid);
drop function if exists public.conta_recobro_correos(uuid);
drop function if exists public._conta_recobro_correo_de(uuid, uuid);
drop table if exists public.conta_recobro_prueba;
drop table if exists public.conta_recobro_suspension;
alter table public.conta_recobro_aviso drop column if exists cuerpo;

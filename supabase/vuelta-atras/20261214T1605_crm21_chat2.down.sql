-- supabase/vuelta-atras/20261214T1605_crm21_chat2.down.sql
--
-- CRM21 · Vuelta atrás de la 1605 (después de la de la 1606): fuera las tablas y funciones nuevas. Lo guardado, lo
-- programado sin salir y los votos se pierden: nacen con esta tanda. Los mensajes ya enviados (programados, en hilo o
-- encuestas) se quedan como mensajes normales del chat.
drop table if exists public.conta_crm_chat_voto;
drop table if exists public.conta_crm_chat_programado;
drop table if exists public.conta_crm_chat_guardado;
drop function if exists public.conta_crm_chat_encuestas(uuid);
drop function if exists public.conta_crm_chat_encuesta_cerrar(uuid, boolean);
drop function if exists public.conta_crm_chat_votar(uuid, integer[]);
drop function if exists public._conta_crm_chat_encuesta(jsonb);
drop function if exists public.conta_crm_chat_hilo(uuid);
drop function if exists public.conta_crm_chat_hilos(uuid);
drop function if exists public.conta_crm_chat_minuto(integer);
drop function if exists public.conta_crm_chat_programados(uuid, uuid);
drop function if exists public.conta_crm_chat_programado_enviar_ya(uuid);
drop function if exists public._conta_crm_chat_programado_salir(uuid);
drop function if exists public.conta_crm_chat_programado_cancelar(uuid, boolean);
drop function if exists public.conta_crm_chat_programado_cambiar(uuid, text, timestamptz);
drop function if exists public.conta_crm_chat_programar(uuid, text, timestamptz, jsonb);
drop function if exists public.conta_crm_chat_guardados(uuid);
drop function if exists public.conta_crm_chat_guardado_hecho(uuid, boolean);
drop function if exists public.conta_crm_chat_guardado_quitar(uuid);
drop function if exists public.conta_crm_chat_guardar(uuid, timestamptz, text);
drop function if exists public._conta_crm_chat_cuando(timestamptz);
drop function if exists public._conta_crm_chat_mensaje_mio(uuid);

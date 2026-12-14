-- supabase/vuelta-atras/20261214T1415_crm20_chat.down.sql
--
-- CRM20 · Vuelta atrás de la 1415 (después de la de la 1416): fuera las funciones y las tablas nuevas. Los chats se
-- pierden: nacen con esta tanda.
-- Primero las tablas (sus políticas usan las funciones).
drop table if exists public.conta_crm_chat_pref;
drop table if exists public.conta_crm_chat_miembro;
drop table if exists public.conta_crm_chat;
drop function if exists public.conta_crm_chat_buscar(uuid, text);
drop function if exists public.conta_crm_chat_espacio(uuid);
drop function if exists public.conta_crm_chat_pref(uuid, boolean, boolean);
drop function if exists public.conta_crm_chat_salir(uuid);
drop function if exists public.conta_crm_chat_cambiar(uuid, jsonb);
drop function if exists public.conta_crm_chat_crear(uuid, jsonb);
drop function if exists public.conta_crm_chat_directo(uuid, uuid);
drop function if exists public.conta_crm_chats(uuid);
drop function if exists public.conta_crm_chat_preparar(uuid);
drop function if exists public._conta_crm_chat_linea(uuid, uuid, text);
drop function if exists public._conta_crm_chat_es_de(uuid, uuid);
drop function if exists public._conta_crm_chat_cuenta_mia(uuid);
drop function if exists public._conta_crm_chat_nombre(uuid);
drop function if exists public._conta_crm_chat_veo(uuid);
drop function if exists public._conta_crm_mis_chats();
drop function if exists public._conta_crm_chat_gente(uuid);
drop function if exists public._conta_crm_dep_rama(uuid);

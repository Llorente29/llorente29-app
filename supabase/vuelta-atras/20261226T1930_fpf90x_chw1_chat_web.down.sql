-- supabase/vuelta-atras/20261226T1930_fpf90x_chw1_chat_web.down.sql
-- Vuelta atrás de CHW1. Se niega si alguien ha escrito ya por el chat: se perdería lo que dijo.
do $$ begin
  if exists (select 1 from public.conta_crm_canal_conversacion where canal = 'web') then raise exception 'CHW1 vuelta atrás: ya hay conversaciones del chat de la web. Hay que mirarlas a mano antes.'; end if;
end $$;
drop function if exists public.conta_crm_chat_web_seguir(text, text, boolean);
drop function if exists public.conta_crm_chat_web_empezar(text, text, text, text, boolean, text, text);
drop function if exists public._chw1_entra(uuid, text, uuid);
drop function if exists public.conta_crm_chat_web_ver(text);
drop function if exists public.conta_crm_chat_web_responder(uuid, text);
drop function if exists public.conta_crm_chat_web_estado(uuid);
drop function if exists public.conta_crm_chat_web_guardar(uuid, jsonb);
drop function if exists public.conta_crm_chats_web(uuid);
drop function if exists public._chw1_abierto(uuid);
drop table if exists public.conta_crm_chat_visita;
drop table if exists public.conta_crm_chat_web;
alter table public.conta_crm_canal_conversacion drop constraint if exists conta_crm_canal_conversacion_canal_check;
alter table public.conta_crm_canal_conversacion add constraint conta_crm_canal_conversacion_canal_check check (canal in ('whatsapp', 'correo'));

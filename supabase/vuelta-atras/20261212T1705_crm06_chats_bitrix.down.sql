-- supabase/vuelta-atras/20261212T1705_crm06_chats_bitrix.down.sql
--
-- CRM06 · Vuelta atrás de la 1705: quita los mensajes copiados de Bitrix24 (origen copia_bitrix), las conversaciones
-- de WhatsApp que se quedan sin ningún mensaje, y la función. Lo que entró por Meta o por el correo no se toca.
delete from public.conta_crm_canal_mensaje where origen = 'copia_bitrix';
delete from public.conta_crm_canal_conversacion c
 where c.canal = 'whatsapp' and not exists (select 1 from public.conta_crm_canal_mensaje m where m.conversacion_id = c.id);
drop function if exists public.conta_crm_bitrix_chat_guardar(uuid, jsonb, jsonb);

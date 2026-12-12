-- supabase/vuelta-atras/20261212T1920_crm09_chats_recientes.down.sql
--
-- CRM09 · Vuelta atrás de la 1920: conta_crm_bitrix_chat_guardar vuelve a ser la del CRM06 (del respaldo que guardó la
-- 1920) y se quitan las tres columnas nuevas de la conversación. Los responsables de Sumied que puso la copia se
-- quedan (son personas reales de la cuenta). Antes, devolver conta-crm-bitrix-copia a su versión sin CRM09.
select public._restaurar_funcion('public.conta_crm_bitrix_chat_guardar(uuid,jsonb,jsonb)', '20261212T1920_crm09_chats_recientes');
alter table public.conta_crm_canal_conversacion drop column if exists externo_hasta;
alter table public.conta_crm_canal_conversacion drop column if exists externo_responsable;
alter table public.conta_crm_canal_conversacion drop column if exists externo_crm;

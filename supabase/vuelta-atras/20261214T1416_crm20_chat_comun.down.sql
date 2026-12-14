-- supabase/vuelta-atras/20261214T1416_crm20_chat_comun.down.sql
--
-- CRM20 · Vuelta atrás de la 1416: las tres funciones como estaban (del respaldo que guardó la 1416, byte a byte) y las
-- comprobaciones de «objeto» sin «chat». Lo escrito en los chats (mensajes, leídos, archivos y avisos con objeto chat)
-- se quita antes: nace con esta tanda. Después va la de la 1415.
select public._restaurar_funcion('public._conta_crm_veo(text,uuid)', '20261214T1416_crm20_chat_comun');
select public._restaurar_funcion('public._conta_crm_cuenta_de(text,uuid)', '20261214T1416_crm20_chat_comun');
select public._restaurar_funcion('public._conta_crm_comentario_despues()', '20261214T1416_crm20_chat_comun');
delete from public.conta_crm_aviso where objeto = 'chat';
delete from public.conta_crm_archivo where objeto = 'chat';
delete from public.conta_crm_lectura where objeto = 'chat';
delete from public.conta_crm_comentario where objeto = 'chat';
alter table public.conta_crm_comentario drop constraint if exists conta_crm_comentario_objeto_check;
alter table public.conta_crm_comentario add constraint conta_crm_comentario_objeto_check check (objeto in ('tarea', 'conversacion', 'registro'));
alter table public.conta_crm_lectura drop constraint if exists conta_crm_lectura_objeto_check;
alter table public.conta_crm_lectura add constraint conta_crm_lectura_objeto_check check (objeto in ('tarea', 'conversacion', 'registro'));
alter table public.conta_crm_archivo drop constraint if exists conta_crm_archivo_objeto_check;
alter table public.conta_crm_archivo add constraint conta_crm_archivo_objeto_check check (objeto in ('tarea', 'conversacion', 'registro'));
alter table public.conta_crm_aviso drop constraint if exists conta_crm_aviso_objeto_check;
alter table public.conta_crm_aviso add constraint conta_crm_aviso_objeto_check check (objeto is null or objeto in ('tarea', 'conversacion', 'registro'));

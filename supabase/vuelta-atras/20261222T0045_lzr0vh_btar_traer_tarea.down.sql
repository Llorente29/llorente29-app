-- supabase/vuelta-atras/20261222T0045_lzr0vh_btar_traer_tarea.down.sql
-- La vuelta atrás de la BTAR 0045: las dos funciones como estaban, y fuera lo nuevo. Las tareas ya traídas se quedan (son de
-- Sumied); solo pierden el número que tenían en Bitrix24.
drop function if exists public.conta_crm_tarea_traer(uuid, jsonb);
drop function if exists public.conta_crm_tarea_traida_quitar(uuid, text);
select public._restaurar_funcion('public._conta_crm_avisar(uuid,uuid,text,text,uuid,uuid)', '20261222T0045_lzr0vh_btar_traer_tarea');
select public._restaurar_funcion('public._conta_crm_comentario_antes()', '20261222T0045_lzr0vh_btar_traer_tarea');
drop index if exists public.conta_crm_tarea_externo_uk;
alter table public.conta_crm_tarea drop column if exists externo_url;
alter table public.conta_crm_tarea drop column if exists externo_id;
alter table public.conta_crm_tarea drop column if exists externo_crm;

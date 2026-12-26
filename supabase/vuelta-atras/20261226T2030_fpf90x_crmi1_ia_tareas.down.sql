-- supabase/vuelta-atras/20261226T2030_fpf90x_crmi1_ia_tareas.down.sql
-- Vuelta atrás de CRMI1. Se pierde lo apuntado (cuántas veces se usó la IA y los resúmenes, que se pueden volver a pedir). Ninguna tarea cambia.
drop function if exists public.conta_crm_tarea_ia_guardar(uuid, uuid, text, jsonb, integer, text, integer, integer);
drop function if exists public.conta_crm_tarea_ia_material(uuid, text, uuid);
drop function if exists public._conta_crm_tarea_ia_hoy(uuid);
drop table if exists public.conta_crm_tarea_ia;

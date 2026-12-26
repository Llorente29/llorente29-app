-- supabase/vuelta-atras/20261226T0600_lzr0vh_btar_espejo.down.sql
--
-- Las tareas que ya estén en espejo siguen en él (son filas de conta_crm_tarea_espejo): se paran desde su ficha.
select public._restaurar_funcion('public.conta_crm_tarea_espejo_tomar(integer)', '20261226T0600_lzr0vh_btar_espejo');
drop function if exists public.conta_crm_tarea_espejo_adoptar(uuid, text[]);
alter table public.conta_crm_tarea_espejo drop column if exists pedida_at;

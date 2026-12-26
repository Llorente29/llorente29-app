-- Vuelta atrás de la 1230 (BTAR, quién lleva). Las tareas que ya estén a nombre de alguien se quedan así.
-- OJO: antes de quitarla después de fusionar, fuera la pantalla que la usa. La copia espejo no la necesita: sin «lleva» sigue como antes.
select public._restaurar_funcion('public.conta_crm_tarea_espejo_leer(uuid)', '20261226T1230_lzr0vh_btar_quien_lleva');
select public._restaurar_funcion('public.conta_crm_tarea_traer(uuid,jsonb)', '20261226T1230_lzr0vh_btar_quien_lleva');
drop function if exists public.conta_crm_tareas_de_otro(uuid);
drop function if exists public.conta_crm_tareas_lleva_poner(uuid,text,uuid);
drop function if exists public._conta_crm_tareas_lleva_poner(uuid,text,uuid);
drop function if exists public._conta_crm_tareas_las_lleva(uuid,text);
alter table public.conta_crm_bitrix_usuario drop column if exists tareas_las_lleva;

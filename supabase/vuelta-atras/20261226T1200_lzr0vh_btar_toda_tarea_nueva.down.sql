-- supabase/vuelta-atras/20261226T1200_lzr0vh_btar_toda_tarea_nueva.down.sql
--
-- Las tareas que ya estén en espejo siguen en él. Las columnas se quedan: quitarlas perdería quién dijo «Solo en Sumied».
drop trigger if exists conta_crm_tarea_e_de_persona on public.conta_crm_tarea;
drop function if exists public._conta_crm_tarea_e_de_persona();
select public._restaurar_funcion('public.conta_crm_tarea_crear(uuid,jsonb)', '20261226T1200_lzr0vh_btar_toda_tarea_nueva');
select public._restaurar_funcion('public.conta_crm_tarea_espejo_leer(uuid)', '20261226T1200_lzr0vh_btar_toda_tarea_nueva');
select public._restaurar_funcion('public.conta_crm_tarea_espejo_adoptar(uuid,text[])', '20261226T1200_lzr0vh_btar_toda_tarea_nueva');
select public._restaurar_funcion('public.conta_crm_tarea_espejo_despertar()', '20261226T1200_lzr0vh_btar_toda_tarea_nueva');
select public._restaurar_funcion('public.conta_crm_tareas_clave_estado(uuid)', '20261226T1200_lzr0vh_btar_toda_tarea_nueva');
drop function if exists public.conta_crm_tarea_solo_sumied(uuid,boolean);
drop function if exists public.conta_crm_tarea_espejo_falta(uuid);
drop function if exists public.conta_crm_tareas_todas_poner(uuid,boolean);
drop function if exists public.conta_crm_tareas_todas(uuid);
drop function if exists public.conta_crm_tareas_todas_cuentas();
drop function if exists public.conta_crm_tarea_espejo_sumar(uuid,text);
drop function if exists public.conta_crm_tarea_espejo_nuevas(uuid,text);
drop function if exists public._conta_crm_tarea_espejo_falta(public.conta_crm_tarea);
drop function if exists public._conta_crm_bitrix_de_usuario(uuid,uuid);

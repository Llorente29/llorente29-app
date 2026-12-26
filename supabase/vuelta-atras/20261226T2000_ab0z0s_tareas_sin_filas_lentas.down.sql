-- supabase/vuelta-atras/20261226T2000_ab0z0s_tareas_sin_filas_lentas.down.sql
--
-- TIEMPOS · la vuelta atrás: conta_crm_tareas desde su respaldo y fuera la función nueva.
select public._restaurar_funcion('public.conta_crm_tareas(uuid,text,jsonb,integer)', '20261226T2000_ab0z0s_tareas_sin_filas_lentas');
drop function if exists public._conta_crm_tarea_cifras(uuid[]);

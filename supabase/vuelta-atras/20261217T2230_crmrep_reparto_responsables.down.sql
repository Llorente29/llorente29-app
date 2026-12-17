-- supabase/vuelta-atras/20261217T2230_crmrep_reparto_responsables.down.sql
--
-- CRMREP · Vuelta atrás de lo que añade la 2230 (respaldo del reparto, recalcular, aceptar todas, unir hilos, diagnóstico
-- y las funciones de los disparadores). Va DESPUÉS de la de la 2235 (que quita los disparadores que las usan).
-- sin prueba con datos: solo quita funciones nuevas.
-- Lo que ya hicieron los botones (propuestas aceptadas, tareas asignadas o unidas) se queda: son datos de Sumied hechos a
-- propósito por quien los pulsó, con su línea en el historial de cada tarea. Bitrix24 no se tocó nunca.
set local lock_timeout = '20s';
drop function if exists public.conta_crm_reparto_diagnostico(uuid);
drop function if exists public.conta_crm_reparto_unir_hilos(uuid);
drop function if exists public.conta_crm_reparto_aceptar_todas(uuid);
drop function if exists public._conta_crm_reparto_reasignar(uuid);
drop function if exists public.conta_crm_reparto_recalcular(uuid);
drop function if exists public._conta_crm_bitrix_usuario_de(uuid, text, text);
drop function if exists public._conta_crm_tarea_auto_despues();
drop function if exists public._conta_crm_tarea_absorber(uuid, uuid);
drop function if exists public._conta_crm_tarea_auto_antes();
drop function if exists public._conta_crm_responsable_tarea(uuid, uuid, text, uuid);

-- supabase/vuelta-atras/20261217T2235_crmrep_reparto_en_caliente.down.sql
--
-- CRMREP · Vuelta atrás de lo que cambia en caliente: fuera los dos disparadores de las automáticas y conta_crm_canal_avisar
-- y conta_crm_bitrix_usuarios vuelven del respaldo, tal cual. Va ANTES que la de la 2230.
-- sin prueba con datos: solo quita los disparadores y restaura las dos funciones respaldadas.
set local lock_timeout = '20s';
drop trigger if exists conta_crm_tarea_a_reparto on public.conta_crm_tarea;
drop trigger if exists conta_crm_tarea_d_una_por_hilo on public.conta_crm_tarea;
select public._restaurar_funcion('public.conta_crm_canal_avisar(interval)', '20261217T2235_crmrep_reparto_en_caliente');
select public._restaurar_funcion('public.conta_crm_bitrix_usuarios(uuid,jsonb)', '20261217T2235_crmrep_reparto_en_caliente');

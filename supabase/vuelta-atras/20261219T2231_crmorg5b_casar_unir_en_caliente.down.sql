-- supabase/vuelta-atras/20261219T2231_crmorg5b_casar_unir_en_caliente.down.sql
--
-- CRMORG5 B · Vuelta atrás de lo que cambia en caliente: conta_crm_reparto_casar y conta_crm_reparto_unir_usuarios vuelven
-- del respaldo, tal cual. Va ANTES que la de la 2230. Las fichas ya fundidas se quedan de baja (baja_traspaso.fundida_en).
-- sin prueba con datos: solo restaura las dos funciones respaldadas.
set local lock_timeout = '20s';
select public._restaurar_funcion('public.conta_crm_reparto_casar(uuid,text,uuid)', '20261219T2231_crmorg5b_casar_unir_en_caliente');
select public._restaurar_funcion('public.conta_crm_reparto_unir_usuarios(uuid,uuid,uuid)', '20261219T2231_crmorg5b_casar_unir_en_caliente');

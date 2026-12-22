-- supabase/vuelta-atras/20261219T2232_crmorg5b_separar.down.sql
--
-- CRMORG5 B · Vuelta atrás de la 2232: conta_crm_persona_deshacer_baja, conta_crm_montar_deshacer y conta_crm_montar_datos vuelven del respaldo, y se quita
-- conta_crm_persona_separar. _conta_crm_persona_fundir y conta_crm_persona_unir las vuelve a poner la de la 2230 (su .down las quita).
-- Va ANTES que la de la 2231 y la 2230. Las fichas ya fundidas se quedan de baja (baja_traspaso.fundida_en).
-- sin prueba con datos: solo restaura funciones respaldadas y borra una función nueva.
set local lock_timeout = '20s';
select public._restaurar_funcion('public.conta_crm_persona_deshacer_baja(uuid,uuid)', '20261219T2232_crmorg5b_separar');
select public._restaurar_funcion('public.conta_crm_montar_deshacer(uuid,uuid)', '20261219T2232_crmorg5b_separar');
select public._restaurar_funcion('public.conta_crm_montar_datos(uuid)', '20261219T2232_crmorg5b_separar');
drop function if exists public.conta_crm_persona_separar(uuid, uuid);

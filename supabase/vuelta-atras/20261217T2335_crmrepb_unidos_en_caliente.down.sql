-- supabase/vuelta-atras/20261217T2335_crmrepb_unidos_en_caliente.down.sql
--
-- CRMREP B · Vuelta atrás de lo que cambia en caliente: conta_crm_canal_personas y _conta_crm_bitrix_usuario_de vuelven
-- del respaldo, tal cual. Va ANTES que la de la 2330.
-- sin prueba con datos: solo restaura las dos funciones respaldadas.
set local lock_timeout = '20s';
select public._restaurar_funcion('public.conta_crm_canal_personas(uuid)', '20261217T2335_crmrepb_unidos_en_caliente');
select public._restaurar_funcion('public._conta_crm_bitrix_usuario_de(uuid,text,text)', '20261217T2335_crmrepb_unidos_en_caliente');

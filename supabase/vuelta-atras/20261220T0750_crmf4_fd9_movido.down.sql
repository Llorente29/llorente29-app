-- supabase/vuelta-atras/20261220T0750_crmf4_fd9_movido.down.sql · Deja _conta_crm_ficha_avisos_calc como estaba antes de la
-- 0750 (el respaldo que guardó al aplicarse): el aviso de trámite parado vuelve a contar desde paso_desde. No hay filas.
select public._restaurar_funcion('public._conta_crm_ficha_avisos_calc(uuid,uuid,date)', '20261220T0750_crmf4_fd9_movido');

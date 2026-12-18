-- Vuelta atrás del SYN2c: conta_estimacion_traer_erp10 como estaba (del respaldo byte a byte).
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261218T1100_6z4xjq_syn2c_traer_por_vinculo');

-- supabase/vuelta-atras/20261130T0551_r23f_guardar_clientes_direccion.down.sql
--
-- R23f · La vuelta atrás: conta_crm_guardar_clientes como estaba (su respaldo de la 0551).
select public._restaurar_funcion('public.conta_crm_guardar_clientes(uuid,text,jsonb)', '20261130T0551_r23f_guardar_clientes_direccion');

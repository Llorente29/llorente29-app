-- supabase/vuelta-atras/20261130T0702_r23h_guardar_clientes_sin_pisar.down.sql
--
-- R23h · La vuelta atrás: conta_crm_guardar_clientes como estaba (su respaldo de la 0702, la de la 0551).
select public._restaurar_funcion('public.conta_crm_guardar_clientes(uuid,text,jsonb)', '20261130T0702_r23h_guardar_clientes_sin_pisar');

-- supabase/vuelta-atras/20261226T1945_er9nx9_x36_relacion_limpiar.down.sql
--
-- TIEMPOS · la vuelta atrás: conta_x36_del_mes desde su respaldo.
select public._restaurar_funcion('public.conta_x36_del_mes(uuid,date)', '20261226T1945_er9nx9_x36_relacion_limpiar');

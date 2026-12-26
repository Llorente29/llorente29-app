-- supabase/vuelta-atras/20261226T1930_er9nx9_x36_relacion_una_vez.down.sql
--
-- TIEMPOS · la vuelta atrás: _conta_x36_relacion desde su respaldo.
select public._restaurar_funcion('public._conta_x36_relacion(uuid,date)', '20261226T1930_er9nx9_x36_relacion_una_vez');
select public._restaurar_funcion('public.conta_x36_del_mes(uuid,date)', '20261226T1930_er9nx9_x36_relacion_una_vez');

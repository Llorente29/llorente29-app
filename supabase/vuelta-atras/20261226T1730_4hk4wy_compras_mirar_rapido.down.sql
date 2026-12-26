-- supabase/vuelta-atras/20261226T1730_4hk4wy_compras_mirar_rapido.down.sql
--
-- TIEMPOS · la vuelta atrás: compras_mirar desde su respaldo.
select public._restaurar_funcion('public.compras_mirar(uuid)', '20261226T1730_4hk4wy_compras_mirar_rapido');

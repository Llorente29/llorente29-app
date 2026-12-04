-- supabase/vuelta-atras/20261209T1900_a20s_salida_rapida.down.sql
-- A20s · vuelta atrás de la 1900: conta_erp10_por_salir, desde su respaldo.
select public._restaurar_funcion('public.conta_erp10_por_salir(uuid,date)', '20261209T1900_a20s_salida_rapida');

-- supabase/vuelta-atras/20261222T1900_6vn9yi_uev2_349_ventas.down.sql
-- UEV2 · vuelta atrás: las tres funciones del 349 como estaban (del respaldo; _restaurar_funcion comprueba la huella).
select public._restaurar_funcion('public._conta_349_lineas(uuid,integer,text)', '20261222T1900_6vn9yi_uev2_349_ventas');
select public._restaurar_funcion('public.conta_impuesto_349_calcular(uuid,integer,text)', '20261222T1900_6vn9yi_uev2_349_ventas');
select public._restaurar_funcion('public.conta_impuesto_349_fichero(uuid,uuid)', '20261222T1900_6vn9yi_uev2_349_ventas');

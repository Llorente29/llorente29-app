-- Vuelta atrás del REQ2: las tres funciones del 390 como estaban (del respaldo byte a byte). No añade ni borra filas.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public._conta_390_lineas(uuid,integer,jsonb,boolean,jsonb)', '20261221T0900_dvaian_req2_recargo_390');
select public._restaurar_funcion('public.conta_impuesto_390_casillas(uuid,integer,jsonb,boolean,jsonb)', '20261221T0900_dvaian_req2_recargo_390');
select public._restaurar_funcion('public.conta_impuesto_390_calcular(uuid,integer)', '20261221T0900_dvaian_req2_recargo_390');

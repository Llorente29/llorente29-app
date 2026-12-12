-- X36c · vuelta atrás de 20261202T2130: lo que lee la salida a ERP10 de cada emitida, desde su respaldo (el del X05), sin
-- la serie ni la base y el % de la retención.
select public._restaurar_funcion('public.conta_erp10_emitidas_por_salir(uuid,date)', '20261202T2130_x36c_serie_y_retencion');

-- Vuelta atrás de la 1200 (VEN1): las tres funciones como estaban (del respaldo byte a byte) y el grupo 06 de ingresos como lo dejó AUT1.
-- La columna iva_ingreso se queda: la leen el cuadre publicado y la pantalla de los libros, y sin ella fallarían para todos los autónomos.
-- Las ventas que hayan entrado se quedan, con su iva_ingreso.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261226T1200_ag9l13_ven1_iva_al_ingreso_y_signos');
select public._restaurar_funcion('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261226T1200_ag9l13_ven1_iva_al_ingreso_y_signos');
select public._restaurar_funcion('public._conta_alt8_corregir_recibida(uuid,uuid,jsonb)', '20261226T1200_ag9l13_ven1_iva_al_ingreso_y_signos');
update public.conta_grupo_estimacion set casilla_130 = null, no_computa = true where tipo = 'ingresos' and codigo = '06';

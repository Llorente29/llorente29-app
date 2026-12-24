-- Vuelta atrás del COM1: las seis funciones como estaban (del respaldo byte a byte), el grupo 19 como lo dejó AUT1 y fuera las funciones nuevas.
-- La columna iva_gasto se queda, sin que nadie la use: la función publicada del cuadre la lee, y sin ella fallaría el cuadre de todos los autónomos.
-- Las compras que hayan entrado se quedan, con su gasto entero (REQ3).
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261224T2000_2vxxo8_com1_iva_al_gasto');
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261224T2000_2vxxo8_com1_iva_al_gasto');
select public._restaurar_funcion('public._conta_303_caja_docs(uuid)', '20261224T2000_2vxxo8_com1_iva_al_gasto');
select public._restaurar_funcion('public.conta_impuesto_303_calcular(uuid,integer,text)', '20261224T2000_2vxxo8_com1_iva_al_gasto');
select public._restaurar_funcion('public._conta_390_lineas(uuid,integer,jsonb,boolean,jsonb)', '20261224T2000_2vxxo8_com1_iva_al_gasto');
select public._restaurar_funcion('public._conta_alta_bloque_freno(uuid)', '20261224T2000_2vxxo8_com1_iva_al_gasto');
update public.conta_grupo_estimacion set casilla_130 = null, no_computa = true where tipo = 'gastos' and codigo = '19';
drop function if exists public.conta_estimacion_iva_al_gasto_erp10(uuid);
drop function if exists public.conta_alta_bloque_repetir(uuid);
drop function if exists public._conta_alta_bloque_repetir(uuid);

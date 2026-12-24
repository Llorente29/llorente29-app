-- Vuelta atrás del COM1: las cuatro funciones como estaban (del respaldo byte a byte), el grupo 19 como lo dejó AUT1, fuera la función nueva y la
-- columna (el I.V.A. al gasto se vuelve a traer si se reaplica). Las compras que hayan entrado se quedan, con su gasto entero (REQ3).
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261224T2000_2vxxo8_com1_iva_al_gasto');
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261224T2000_2vxxo8_com1_iva_al_gasto');
select public._restaurar_funcion('public._conta_303_caja_docs(uuid)', '20261224T2000_2vxxo8_com1_iva_al_gasto');
select public._restaurar_funcion('public.conta_impuesto_303_calcular(uuid,integer,text)', '20261224T2000_2vxxo8_com1_iva_al_gasto');
update public.conta_grupo_estimacion set casilla_130 = null, no_computa = true where tipo = 'gastos' and codigo = '19';
drop function if exists public.conta_estimacion_iva_al_gasto_erp10(uuid);
alter table public.conta_estimacion_erp10_tipo drop column if exists iva_gasto;

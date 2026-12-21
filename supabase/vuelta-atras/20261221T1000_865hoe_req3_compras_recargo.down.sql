-- Vuelta atrás del REQ3: las tres funciones como estaban (del respaldo byte a byte) y fuera la función nueva. Las dos columnas de
-- conta_estimacion_erp10_tipo se quedan (solo añaden: recargo_eq a falso y gasto vacío no cambian nada sin las funciones).
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261221T1000_865hoe_req3_compras_recargo');
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261221T1000_865hoe_req3_compras_recargo');
select public._restaurar_funcion('public.conta_impuesto_303_cajas(public.vat_book_entry)', '20261221T1000_865hoe_req3_compras_recargo');
drop function if exists public.conta_estimacion_gasto_erp10(uuid);

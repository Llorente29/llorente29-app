-- Vuelta atrás del REQ1: las seis funciones como estaban (del respaldo byte a byte). No añade ni borra filas.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_impuesto_303_cajas(public.vat_book_entry)', '20261219T1700_povtgq_req1_recargo_303');
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261219T1700_povtgq_req1_recargo_303');
select public._restaurar_funcion('public.conta_impuesto_303_desde_libro(uuid,integer,text)', '20261219T1700_povtgq_req1_recargo_303');
select public._restaurar_funcion('public._conta_303_libro_por_casilla(uuid,integer,text)', '20261219T1700_povtgq_req1_recargo_303');
select public._restaurar_funcion('public.conta_impuesto_303_calcular(uuid,integer,text)', '20261219T1700_povtgq_req1_recargo_303');
select public._restaurar_funcion('public.conta_impuesto_390_calcular(uuid,integer)', '20261219T1700_povtgq_req1_recargo_303');

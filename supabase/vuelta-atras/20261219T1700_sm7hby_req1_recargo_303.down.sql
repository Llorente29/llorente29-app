-- Vuelta atrás del REQ1: las cuatro funciones del 303 como estaban (del respaldo byte a byte).
-- sin prueba con datos:
-- restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_impuesto_303_cajas(public.vat_book_entry)', '20261219T1700_sm7hby_req1_recargo_303');
select public._restaurar_funcion('public._conta_303_libro_por_casilla(uuid,integer,text)', '20261219T1700_sm7hby_req1_recargo_303');
select public._restaurar_funcion('public.conta_impuesto_303_desde_libro(uuid,integer,text)', '20261219T1700_sm7hby_req1_recargo_303');
select public._restaurar_funcion('public.conta_impuesto_303_calcular(uuid,integer,text)', '20261219T1700_sm7hby_req1_recargo_303');

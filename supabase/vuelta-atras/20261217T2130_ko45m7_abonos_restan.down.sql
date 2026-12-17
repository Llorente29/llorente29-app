-- Vuelta atrás del ABO1: el 303 de estimación y el cuadre del banco como estaban (el abono, siempre con la vuelta), del
-- respaldo byte a byte. No toca filas.
-- sin prueba con datos: restaura las dos funciones del respaldo y _restaurar_funcion comprueba la huella; probada en local
-- el 17/12 (vuelven a md5 ebefa804… y a4fe8f41…, los de producción).
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261217T2130_ko45m7_abonos_restan');
select public._restaurar_funcion('public.conta_banco_est_procesar(uuid,jsonb,jsonb,text)', '20261217T2130_ko45m7_abonos_restan');

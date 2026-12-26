-- Vuelta atrás del MEM1: conta_impuesto_303_apuntes como estaba (del respaldo byte a byte). Ojo: vuelve el gasto de memoria del cuadre nocturno.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261226T0800_h0mkl6_303_sin_repetir_columnas');

-- Vuelta atrás del RECT1: conta_venta_guardar (la rectificativa guardada vuelve a la «R») y conta_impuesto_303_cajas (la
-- rectificativa emitida vuelve a no tener casilla) como estaban, del respaldo byte a byte. No toca filas.
-- sin prueba con datos: restaura las dos funciones del respaldo y _restaurar_funcion comprueba la huella; probada en local
-- el 18/12 (vuelven a md5 57a57a15… y 67e876d7…, los de producción).
select public._restaurar_funcion('public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text)', '20261218T0700_hw06fv_rect1_rectificativas');
select public._restaurar_funcion('public.conta_impuesto_303_cajas(public.vat_book_entry)', '20261218T0700_hw06fv_rect1_rectificativas');

-- Vuelta atrás del DESB1 (modificar una emitida con el IVA sin presentar): conta_venta_se_puede_modificar y conta_venta_modificar_emitida como estaban (del respaldo byte a byte) y fuera _conta_iva_trimestre_cerrado. No añade ni borra filas.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_venta_se_puede_modificar(uuid)', '20261221T1730_hu19ih_desb1_modificar_emitida_sin_presentar');
select public._restaurar_funcion('public.conta_venta_modificar_emitida(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261221T1730_hu19ih_desb1_modificar_emitida_sin_presentar');
drop function if exists public._conta_iva_trimestre_cerrado(uuid, date);

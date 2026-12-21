-- Vuelta atrás del REQ2 (facturar con recargo): conta_venta_guardar, conta_motivos_para_validar, conta_venta_modificar_emitida y conta_venta_copiar como estaban (del respaldo byte a byte). No añade ni borra filas.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text)', '20261221T0930_8dgrav_req2_facturar_con_recargo');
select public._restaurar_funcion('public.conta_motivos_para_validar(uuid)', '20261221T0930_8dgrav_req2_facturar_con_recargo');
select public._restaurar_funcion('public.conta_venta_modificar_emitida(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261221T0930_8dgrav_req2_facturar_con_recargo');
select public._restaurar_funcion('public.conta_venta_copiar(uuid,text)', '20261221T0930_8dgrav_req2_facturar_con_recargo');

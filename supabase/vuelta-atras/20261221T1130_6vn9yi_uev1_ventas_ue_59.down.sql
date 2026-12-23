-- supabase/vuelta-atras/20261221T1130_6vn9yi_uev1_ventas_ue_59.down.sql
-- UEV1 · vuelta atrás: las dos funciones como estaban (del respaldo; _restaurar_funcion comprueba la huella) y fuera la columna
-- conta_estimacion_emitida.tipo_factura_erp10 (el TipoFactura se vuelve a traer si se reaplica).
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261221T1130_6vn9yi_uev1_ventas_ue_59');
select public._restaurar_funcion('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261221T1130_6vn9yi_uev1_ventas_ue_59');
alter table public.conta_estimacion_emitida drop column if exists tipo_factura_erp10;

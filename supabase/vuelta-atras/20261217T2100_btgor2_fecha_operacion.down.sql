-- supabase/vuelta-atras/20261217T2100_btgor2_fecha_operacion.down.sql
--
-- Vuelta atrás de la 2100 (btgor2): las seis funciones restauradas de su respaldo (funcion_respaldo, guardado por la 2100 antes
-- de tocarlas), byte a byte; fuera el disparador y el CHECK. La columna operation_date se queda (borrarla es destruir: si ya
-- hay facturas emitidas con ella, su registro de VeriFactu la lleva); sin el disparador, nada la escribe.
select public._restaurar_funcion('public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text)', '20261217T2100_btgor2_fecha_operacion');
select public._restaurar_funcion('public.conta_venta_emitir(uuid,text)', '20261217T2100_btgor2_fecha_operacion');
select public._restaurar_funcion('public.conta_vat_book_desde_asiento(uuid)', '20261217T2100_btgor2_fecha_operacion');
select public._restaurar_funcion('public._verifactu_alta_de_factura(uuid,text)', '20261217T2100_btgor2_fecha_operacion');
select public._restaurar_funcion('public._verifactu_carga_de_factura(uuid,text)', '20261217T2100_btgor2_fecha_operacion');
select public._restaurar_funcion('public.conta_erp10_emitidas_por_salir(uuid,date)', '20261217T2100_btgor2_fecha_operacion');
drop trigger if exists trg_customer_invoice_fecha_operacion on public.customer_invoice;
drop function if exists public._customer_invoice_fecha_operacion();
alter table public.customer_invoice drop constraint if exists customer_invoice_operation_date_check;

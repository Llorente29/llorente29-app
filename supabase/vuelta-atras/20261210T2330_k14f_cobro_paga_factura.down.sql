-- supabase/vuelta-atras/20261210T2330_k14f_cobro_paga_factura.down.sql
--
-- K14f · Vuelta atrás de la 20261210T2330: las dos funciones de antes desde su respaldo (byte a byte). El motor nuevo (k14f-1), si ya estuviera desplegado, manda «facturas» en las filas y la
-- función de antes no las lee: guarda como antes.
select public._restaurar_funcion('public.conta_banco_cobros_guardar(uuid,jsonb,text)', '20261210T2330_k14f_cobro_paga_factura');
select public._restaurar_funcion('public.conta_banco_cobros_datos(uuid)', '20261210T2330_k14f_cobro_paga_factura');

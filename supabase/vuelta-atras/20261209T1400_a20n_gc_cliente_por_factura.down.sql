-- supabase/vuelta-atras/20261209T1400_a20n_gc_cliente_por_factura.down.sql
-- A20n · vuelta atrás de la 1400: _conta_gc_asientos_plan, desde su respaldo. Los asientos ya preparados se quedan.
select public._restaurar_funcion('public._conta_gc_asientos_plan(uuid,date)', '20261209T1400_a20n_gc_cliente_por_factura');

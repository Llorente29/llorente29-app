-- supabase/vuelta-atras/20261209T1200_a20l_gc_preparar_sin_factura.down.sql
-- A20l · vuelta atrás de la 1200: conta_gc_asientos_preparar, desde su respaldo.
select public._restaurar_funcion('public.conta_gc_asientos_preparar(uuid,date,text)', '20261209T1200_a20l_gc_preparar_sin_factura');

-- supabase/vuelta-atras/20261209T1500_a20o_gc_devoluciones.down.sql
-- A20o · vuelta atrás de la 1500: las dos funciones, desde su respaldo, y la tabla de devoluciones fuera. Los asientos
-- ya preparados se quedan.
select public._restaurar_funcion('public._conta_gc_asientos_plan(uuid,date)', '20261209T1500_a20o_gc_devoluciones');
select public._restaurar_funcion('public.conta_gc_asientos_preparar(uuid,date,text)', '20261209T1500_a20o_gc_devoluciones');
drop table if exists public.conta_gc_devolucion;

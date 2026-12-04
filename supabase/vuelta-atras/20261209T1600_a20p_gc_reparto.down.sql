-- supabase/vuelta-atras/20261209T1600_a20p_gc_reparto.down.sql
-- A20p · vuelta atrás de la 1600: las dos funciones, desde su respaldo. Los asientos ya preparados se quedan.
select public._restaurar_funcion('public._conta_gc_asientos_plan(uuid,date)', '20261209T1600_a20p_gc_reparto');
select public._restaurar_funcion('public.conta_gc_asientos_preparar(uuid,date,text)', '20261209T1600_a20p_gc_reparto');

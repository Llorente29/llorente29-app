-- supabase/vuelta-atras/20261209T1800_a20r_gc_reparto_nombres.down.sql
-- A20r · vuelta atrás de la 1800: _conta_gc_asientos_plan, desde su respaldo. La tabla se queda (es de la A20o).
select public._restaurar_funcion('public._conta_gc_asientos_plan(uuid,date)', '20261209T1800_a20r_gc_reparto_nombres');

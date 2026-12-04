-- supabase/vuelta-atras/20261209T1100_a20k_x36_cuadra_una_vez.down.sql
-- A20k · vuelta atrás de la 1100: _conta_x36_cuadra, desde su respaldo (sin guardar el cuadre en la transacción).
select public._restaurar_funcion('public._conta_x36_cuadra(uuid,date)', '20261209T1100_a20k_x36_cuadra_una_vez');

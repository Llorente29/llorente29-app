-- supabase/vuelta-atras/20261209T1700_a20q_cobro_cliente_de_la_factura.down.sql
-- A20q · vuelta atrás de la 1700: _conta_x36_cobros_plan, desde su respaldo. Los asientos ya preparados se quedan.
select public._restaurar_funcion('public._conta_x36_cobros_plan(uuid,date)', '20261209T1700_a20q_cobro_cliente_de_la_factura');

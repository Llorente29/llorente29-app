-- supabase/vuelta-atras/20261229T1000_7methj_vex3_operacion_de_la_emitida.down.sql
-- VEX3 · Las seis funciones, como estaban, y fuera las dos nuevas. Lo que ya entró con su operación se queda con ella: es lo que dice ERP10.
-- ORDEN: con el PR 1952 ya fusionado, primero se quita el programa (paraLaBase.ts) y después esto. Al revés, los tipos 6 y 7 entrarían como exentas corrientes, sin casilla y sin aviso.
set local lock_timeout = '10s';
select public._restaurar_funcion('public._conta_traer_seguir(uuid,timestamp with time zone)', '20261229T1000');
select public._restaurar_funcion('public.conta_traer_dar_por_bueno(uuid,text)', '20261229T1000');
select public._restaurar_funcion('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)', '20261229T1000');
select public._restaurar_funcion('public.conta_vat_book_desde_asiento(uuid)', '20261229T1000');
select public._restaurar_funcion('public.conta_erp10_cambio_igualar(uuid,text,jsonb,text)', '20261229T1000');
select public._restaurar_funcion('public.conta_erp10_cuadre_sociedad_emitidas(uuid,date,date)', '20261229T1000');
drop function if exists public._conta_traer_operacion(uuid, text), public._conta_traer_sin_operacion(uuid, text);

-- supabase/vuelta-atras/20261219T2100_bagk4s_tra1b_ficha_trabajador_190.down.sql
-- TRA1b · La vuelta atrás: devuelve el 190 (calcular y fichero) a su versión de RET2c/S02 desde la copia, y quita las funciones nuevas.
-- Las dos tablas y sus filas se quedan (nada las lee sin la función nueva); se borran a mano si hace falta.
select public._restaurar_funcion('public.conta_impuesto_190_calcular(uuid,integer)', '20261219T2100_bagk4s_tra1b_ficha_trabajador_190');
select public._restaurar_funcion('public.conta_impuesto_190_fichero(uuid,uuid)', '20261219T2100_bagk4s_tra1b_ficha_trabajador_190');
drop function if exists public.conta_estimacion_trabajador_guardar(uuid, jsonb);
drop function if exists public.conta_estimacion_trabajador_borrar(uuid, uuid);
drop function if exists public.conta_estimacion_trabajador_meses_guardar(uuid, uuid, integer, jsonb);
drop function if exists public._conta_190_abierto(uuid, integer);

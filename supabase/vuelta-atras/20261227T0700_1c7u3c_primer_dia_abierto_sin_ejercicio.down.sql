-- supabase/vuelta-atras/20261227T0700_1c7u3c_primer_dia_abierto_sin_ejercicio.down.sql
--
-- TIEMPOS · la vuelta atrás: conta_primer_dia_abierto desde su respaldo.
select public._restaurar_funcion('public.conta_primer_dia_abierto(uuid,date)', '20261227T0700_1c7u3c_primer_dia_abierto_sin_ejercicio');

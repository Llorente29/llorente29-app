-- supabase/vuelta-atras/20261226T1850_er9nx9_primer_dia_abierto_a_saltos.down.sql
--
-- TIEMPOS · la vuelta atrás: conta_primer_dia_abierto desde su respaldo.
select public._restaurar_funcion('public.conta_primer_dia_abierto(uuid,date)', '20261226T1850_er9nx9_primer_dia_abierto_a_saltos');

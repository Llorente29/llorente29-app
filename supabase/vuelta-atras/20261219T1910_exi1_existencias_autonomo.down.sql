-- supabase/vuelta-atras/20261219T1910_exi1_existencias_autonomo.down.sql
-- EXI1 · Vuelta atrás: fuera la función y la tabla (lo tecleado se va con ella; la 1910 solo añade).
drop function if exists public.conta_estimacion_existencias_poner(uuid, uuid, integer, numeric, numeric);
drop table if exists public.conta_estimacion_existencias;

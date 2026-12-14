-- supabase/vuelta-atras/20261214T1310_m130b_llegada_recibidas.down.sql
--
-- M130b · Vuelta atrás de la 1310: fuera el disparador de conta_estimacion_grupo, su función y la tabla de las llegadas.
-- Lo guardado en los libros (conta_estimacion_grupo) no se toca. Va ANTES de las de la 1046 y la 1045.
drop trigger if exists conta_estimacion_grupo_llegada on public.conta_estimacion_grupo;
drop function if exists public._conta_estimacion_llegada_poner();
drop table if exists public.conta_estimacion_llegada;

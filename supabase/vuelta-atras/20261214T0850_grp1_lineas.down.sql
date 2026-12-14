-- supabase/vuelta-atras/20261214T0850_grp1_lineas.down.sql
--
-- GRP1 · Vuelta atrás de la 0850: fuera las funciones de las líneas y la tabla. Lo guardado en los libros
-- (conta_estimacion_grupo, conta_estimacion_emitida) se queda con el grupo de su primera línea, como antes del GRP1: una
-- factura que estaba repartida en varios grupos vuelve a ir entera a ése. Va DESPUÉS de la de la 0851.
drop function if exists public.conta_estimacion_guardar_lineas(uuid, text, uuid, jsonb, uuid, jsonb, text);
drop function if exists public._conta_estimacion_lineas_escribir(uuid, uuid, jsonb);
drop function if exists public._conta_estimacion_totales(uuid, uuid);
drop table if exists public.conta_estimacion_linea;

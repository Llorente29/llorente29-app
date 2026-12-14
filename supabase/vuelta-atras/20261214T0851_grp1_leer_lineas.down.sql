-- supabase/vuelta-atras/20261214T0851_grp1_leer_lineas.down.sql
--
-- GRP1 · Vuelta atrás de la 0851: las dos funciones de traer de ERP10, desde su respaldo (las del REC1 y el IMP2: las
-- repartidas en varios grupos vuelven a no mandarse; lo que ya se trajo repartido se queda, con sus líneas), y fuera los
-- dos disparadores de la primera línea. Las líneas que ya hay se quedan (las quita la de la 0850). Va ANTES de la de la 0850.
select public._restaurar_funcion('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261214T0851_grp1_leer_lineas');
select public._restaurar_funcion('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261214T0851_grp1_leer_lineas');
drop trigger if exists conta_estimacion_grupo_linea_primera on public.conta_estimacion_grupo;
drop trigger if exists conta_estimacion_emitida_linea_primera on public.conta_estimacion_emitida;
drop function if exists public._conta_estimacion_linea_primera();

-- supabase/vuelta-atras/20261214T1045_m130_modelos.down.sql
--
-- M130 · Vuelta atrás de la 1045: fuera las funciones y las tablas de los modelos 130/131, la amortización tecleada, lo del
-- año (rendimiento anterior), el valor del despacho y la columna proponer_bloqueo. Los meses que se bloquearon desde el 130
-- (fiscal_period_lock) se quedan: son el bloqueo de siempre y se desbloquean como siempre. Va DESPUÉS de la de la 1046.
drop function if exists public.conta_modelo_traer_erp10(uuid, jsonb, text);
drop function if exists public.conta_despacho_modelos_poner(uuid, boolean);
drop function if exists public.conta_estimacion_ajustes_130(uuid, integer, numeric, boolean);
drop function if exists public.conta_estimacion_amortizacion_poner(uuid, uuid, integer, numeric);
drop function if exists public.conta_modelo_bloquear_hasta(uuid, date);
drop function if exists public.conta_modelo_deshacer_presentado(uuid, text, integer, integer);
drop function if exists public.conta_modelo_presentar(uuid, text, integer, integer, jsonb, date, text, text, text, text);
drop function if exists public.conta_modelo_estado(uuid, text, integer, integer, text, jsonb);
drop function if exists public._conta_modelo_nombre(text, integer, integer);
drop function if exists public._conta_modelo_casillas_mal(jsonb, text);
alter table public.company_tax_profile drop column if exists proponer_bloqueo;
drop table if exists public.conta_despacho_modelos;
drop table if exists public.conta_estimacion_ejercicio;
drop table if exists public.conta_estimacion_amortizacion;
drop table if exists public.conta_modelo_fraccionado;

-- supabase/vuelta-atras/20261219T1600_24n8lg_p27b_renta_referencia.down.sql
-- P27b · Vuelta atrás de la 1600: quita la función, la restricción y las cinco columnas renta_* (nacen vacías).
drop function if exists public.conta_estimacion_renta_referencia(uuid, integer, numeric, integer, boolean, numeric, numeric);
alter table public.conta_estimacion_ejercicio drop constraint if exists conta_estimacion_ejercicio_renta_ok;
alter table public.conta_estimacion_ejercicio drop column if exists renta_pagos_fraccionados;
alter table public.conta_estimacion_ejercicio drop column if exists renta_cuota_diferencial;
alter table public.conta_estimacion_ejercicio drop column if exists renta_sin_actividad;
alter table public.conta_estimacion_ejercicio drop column if exists renta_dias_actividad;
alter table public.conta_estimacion_ejercicio drop column if exists renta_cifra_negocios;

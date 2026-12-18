-- supabase/vuelta-atras/20261218T2100_lnweeo_cn1_cuadre_erp10.down.sql
-- Vuelta atrás de CN1: fuera las tres funciones y las dos tablas del cuadre (se pierde el historial de pasadas y diferencias; se rehace cuadrando de nuevo).
drop function if exists public.conta_erp10_cuadre_ver(uuid);
drop function if exists public.conta_erp10_cuadre_pendientes(date);
drop function if exists public.conta_erp10_cuadre_guardar(jsonb, jsonb);
drop table if exists public.conta_erp10_cuadre_diferencia;
drop table if exists public.conta_erp10_cuadre;

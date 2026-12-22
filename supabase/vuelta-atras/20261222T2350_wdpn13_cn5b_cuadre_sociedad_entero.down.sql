-- supabase/vuelta-atras/20261222T2350_wdpn13_cn5b_cuadre_sociedad_entero.down.sql
-- CN5b · La vuelta atrás: cerrar la pasada y el correo, de su respaldo; fuera las funciones nuevas, la tabla (solo lleva lo de la última pasada, se
-- rehace en cada una) y la columna «detalle».
select public._restaurar_funcion('public.conta_erp10_cuadre_avisar(date, boolean)', '20261222T2350_wdpn13_cn5b_cuadre_sociedad_entero');
select public._restaurar_funcion('public.conta_erp10_cuadre_sociedad_cerrar(jsonb, jsonb)', '20261222T2350_wdpn13_cn5b_cuadre_sociedad_entero');
drop function if exists public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date);
drop function if exists public.conta_erp10_cuadre_sociedad_asientos(uuid, date, date);
drop function if exists public.conta_erp10_cuadre_sociedad_frenados(uuid, uuid[]);
drop function if exists public.conta_erp10_cuadre_sociedad_cobros(uuid, date, date);
drop table if exists public.conta_erp10_cuadre_sociedad_detalle;
alter table public.conta_erp10_cuadre_diferencia drop column if exists detalle;

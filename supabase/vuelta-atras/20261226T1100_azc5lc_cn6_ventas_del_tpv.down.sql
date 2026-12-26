-- supabase/vuelta-atras/20261226T1100_azc5lc_cn6_ventas_del_tpv.down.sql
-- CN6 · La vuelta atrás: las dos funciones, de su respaldo.
select public._restaurar_funcion('public.conta_erp10_cuadre_sociedad_asientos(uuid, date, date)', '20261226T1100_azc5lc_cn6_ventas_del_tpv');
select public._restaurar_funcion('public.conta_erp10_cuadre_sociedad_emitidas(uuid, date, date)', '20261226T1100_azc5lc_cn6_ventas_del_tpv');

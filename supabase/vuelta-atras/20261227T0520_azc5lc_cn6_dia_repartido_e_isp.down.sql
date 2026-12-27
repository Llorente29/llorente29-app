-- supabase/vuelta-atras/20261227T0520_azc5lc_cn6_dia_repartido_e_isp.down.sql
-- CN6 · La vuelta atrás: las dos funciones, de su respaldo.
select public._restaurar_funcion('public.conta_erp10_cuadre_sociedad_recibidas(uuid, date, date)', '20261227T0520_azc5lc_cn6_dia_repartido_e_isp');
select public._restaurar_funcion('public.conta_erp10_cuadre_sociedad_asientos(uuid, date, date)', '20261227T0520_azc5lc_cn6_dia_repartido_e_isp');

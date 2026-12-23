-- supabase/vuelta-atras/20261223T1700_wdpn13_cn5e_noche_mala.down.sql
-- CN5e · La vuelta atrás: las tres funciones, de su respaldo, y fuera la nueva. Ningún dato cambia.
select public._restaurar_funcion('public.conta_estimacion_erp10_pdf_reclamar(integer)', '20261223T1700_wdpn13_cn5e_noche_mala');
select public._restaurar_funcion('public.conta_erp10_cuadre_sociedad_reservar(uuid)', '20261223T1700_wdpn13_cn5e_noche_mala');
select public._restaurar_funcion('public.conta_erp10_cuadre_sociedades_pendientes(date)', '20261223T1700_wdpn13_cn5e_noche_mala');
drop function if exists public.conta_erp10_cuadre_en_marcha(timestamptz);

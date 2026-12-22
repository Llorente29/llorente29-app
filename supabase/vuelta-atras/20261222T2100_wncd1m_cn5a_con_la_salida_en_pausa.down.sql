-- supabase/vuelta-atras/20261222T2100_wncd1m_cn5a_con_la_salida_en_pausa.down.sql
-- CN5a · La vuelta atrás: las dos funciones como las dejó la 2000, de su respaldo, y fuera la reserva propia.
select public._restaurar_funcion('public.conta_erp10_cuadre_sociedades_pendientes(date)', '20261222T2100_wncd1m_cn5a_con_la_salida_en_pausa');
select public._restaurar_funcion('public.conta_erp10_cuadre_es_sociedad(uuid)', '20261222T2100_wncd1m_cn5a_con_la_salida_en_pausa');
drop function if exists public.conta_erp10_cuadre_sociedad_reservar(uuid);

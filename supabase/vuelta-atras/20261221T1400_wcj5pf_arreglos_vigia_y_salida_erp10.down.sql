-- supabase/vuelta-atras/20261221T1400_wcj5pf_arreglos_vigia_y_salida_erp10.down.sql
--
-- Vuelta atrás de la 1400 (wcj5pf): las dos funciones restauradas de su respaldo (funcion_respaldo, guardado por la 1400 antes
-- de tocarlas), byte a byte. No hay filas que deshacer.
select public._restaurar_funcion('public.db_health_connection_guard()', '20261221T1400_wcj5pf_arreglos_vigia_y_salida_erp10');
select public._restaurar_funcion('public.conta_erp10_emitidas_por_salir(uuid,date)', '20261221T1400_wcj5pf_arreglos_vigia_y_salida_erp10');

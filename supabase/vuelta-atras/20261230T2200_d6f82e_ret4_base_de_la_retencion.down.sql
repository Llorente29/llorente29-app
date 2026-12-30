-- supabase/vuelta-atras/20261230T2200_d6f82e_ret4_base_de_la_retencion.down.sql
--
-- Vuelta atrás de la 20261230T2200: la función, desde su respaldo. Lo que ya ha subido a ERP10 se queda (allí no se borra).
select public._restaurar_funcion('public.conta_erp10_recibidas_por_salir(uuid, date)', '20261230T2200_d6f82e_ret4_base_de_la_retencion');

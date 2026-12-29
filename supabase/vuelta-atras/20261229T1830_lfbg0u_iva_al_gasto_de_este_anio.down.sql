-- supabase/vuelta-atras/20261229T1830_lfbg0u_iva_al_gasto_de_este_anio.down.sql
--
-- Vuelta atrás de la 20261229T1830: la función, desde su respaldo. Lo que ya esté en los libros se queda.
select public._restaurar_funcion('public._conta_estimacion_recibida_segura(uuid)', '20261229T1830_lfbg0u_iva_al_gasto_de_este_anio');

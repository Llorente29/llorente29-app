-- supabase/vuelta-atras/20261230T1920_nqf35m_apuntar_sin_sesion.down.sql
--
-- Vuelta atrás de la 20261230T1920: la pasada, desde su respaldo. Lo ya apuntado se queda.
select public._restaurar_funcion('public._conta_facturas_apuntar_todas()', '20261230T1920_nqf35m_apuntar_sin_sesion');

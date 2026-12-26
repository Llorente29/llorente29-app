-- supabase/vuelta-atras/20261226T1900_ab0z0s_lista_empresas_rapida.down.sql
--
-- TIEMPOS · la vuelta atrás: conta_seleccion_empresas_de desde su respaldo.
select public._restaurar_funcion('public.conta_seleccion_empresas_de(uuid)', '20261226T1900_ab0z0s_lista_empresas_rapida');

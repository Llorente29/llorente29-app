-- supabase/vuelta-atras/20261224T1900_c69pce_soc4_compra_en_otra_empresa.down.sql
-- SOC4 · conta_alta_sociedad_empresa vuelve a su respaldo. Lo ya descartado se queda descartado, con su motivo.
select public._restaurar_funcion('public.conta_alta_sociedad_empresa(uuid, uuid, jsonb)', '20261224T1900_c69pce_soc4_compra_en_otra_empresa');

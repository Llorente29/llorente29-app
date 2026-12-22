-- supabase/vuelta-atras/20261223T1500_1udvoo_esp7d_303_en_borrador.down.sql
-- ESP7d · Lo que está en un 303 en borrador vuelve a consultarse, como en la 1300. Lo ya igualado se queda, con su copia.
select public._restaurar_funcion('public.conta_erp10_cambio_igualar(uuid, text, jsonb, text)', '20261223T1500_1udvoo_esp7d_303_en_borrador');

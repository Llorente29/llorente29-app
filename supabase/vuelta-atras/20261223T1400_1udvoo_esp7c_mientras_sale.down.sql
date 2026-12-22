-- supabase/vuelta-atras/20261223T1400_1udvoo_esp7c_mientras_sale.down.sql
-- ESP7c · Mientras sale algo a ERP10, no se iguala nada, como en la 1300.
select public._restaurar_funcion('public.conta_erp10_cambios_pendientes(uuid, boolean)', '20261223T1400_1udvoo_esp7c_mientras_sale');

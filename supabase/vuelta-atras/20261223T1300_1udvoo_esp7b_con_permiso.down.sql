-- supabase/vuelta-atras/20261223T1300_1udvoo_esp7b_con_permiso.down.sql
-- ESP7b · Las seis funciones, como estaban antes de la 1300, y lo que se había pedido sin hacer se olvida. Lo ya igualado se queda, con su copia: por eso
-- siguen la columna con_permiso y el tipo «nuevo» de conta_erp10_cambio_hecho, que no molestan.
select public._restaurar_funcion('public._conta_traer_lo_nuevo(uuid, date, date, jsonb, text, boolean)', '20261223T1300_1udvoo_esp7b_con_permiso');
select public._restaurar_funcion('public.conta_erp10_cambio_decidir(uuid, text, text, text)', '20261223T1300_1udvoo_esp7b_con_permiso');
select public._restaurar_funcion('public.conta_erp10_cambios_ver(uuid)', '20261223T1300_1udvoo_esp7b_con_permiso');
select public._restaurar_funcion('public.conta_erp10_cambio_igualar(uuid, text, jsonb, text)', '20261223T1300_1udvoo_esp7b_con_permiso');
select public._restaurar_funcion('public.conta_erp10_cambios_pendientes(uuid, boolean)', '20261223T1300_1udvoo_esp7b_con_permiso');
select public._restaurar_funcion('public._conta_erp10_cambio_por_que(uuid, uuid, boolean, boolean, date, date)', '20261223T1300_1udvoo_esp7b_con_permiso');
update public.conta_erp10_cambio set pedido_en = null, pedido_por = null, con_permiso = false where con_permiso;
drop function if exists public._conta_erp10_cambio_meter(public.conta_erp10_cambio, jsonb, text);
drop function if exists public._conta_erp10_cambio_con_permiso(public.conta_erp10_cambio);
drop function if exists public._conta_erp10_cambio_enganche(uuid, uuid, date, date);
drop function if exists public._conta_erp10_cambio_iva_cerrado(uuid, uuid, date, date, jsonb);

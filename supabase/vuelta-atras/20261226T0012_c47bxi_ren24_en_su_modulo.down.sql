-- supabase/vuelta-atras/20261226T0012_c47bxi_ren24_en_su_modulo.down.sql
--
-- REN24 · la vuelta atrás: se quitan de la lista de accesos; la tabla y las funciones las quita la de la T0010.
delete from public.conta_acceso_recurso where origen = 'regla' and recurso in ('conta_renta_envio', 'conta_renta_envio_abrir', 'conta_renta_envio_cerrar', 'conta_renta_envios');

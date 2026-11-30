-- supabase/vuelta-atras/20261130T2000_r23i_enviar_facturas.down.sql
--
-- Vuelta atrás de 20261130T2000_r23i_enviar_facturas: fuera las funciones y las tres tablas nuevas del envío de facturas. Las
-- facturas, su PDF y su historial (customer_invoice_event) no se tocan. Si ya hubiera envíos apuntados, su registro se pierde:
-- antes de lanzarla, se mira la cuenta (scripts/conta/produccion/cuentas/r23i-enviar-facturas.sql).
drop function if exists public.conta_envio_factura_aviso(text, text, jsonb);
drop function if exists public.conta_envio_factura_resultado(uuid, boolean, text, text, text, text, text);
drop function if exists public.conta_envio_factura_empezar(uuid, boolean, text);
drop function if exists public.conta_envio_facturas_del_mes(uuid, text);
drop function if exists public.conta_envio_facturas_texto_guardar(uuid, text, text, text, text, text);
drop function if exists public.conta_envio_facturas_encender(uuid, boolean, text);
drop function if exists public._conta_envio_correo_ficha(uuid);
drop function if exists public._conta_envio_marca_mala(text);
drop function if exists public._conta_envio_correo(text);
-- R23s · El Gmail de la empresa: las funciones, los permisos guardados en el Vault y la tabla de la conexión.
drop function if exists public.conta_envio_facturas_via(uuid, text, text);
drop function if exists public.conta_envio_gmail_comprobar(uuid, boolean, text);
drop function if exists public.conta_envio_gmail_quitar(uuid, text, text, text);
drop function if exists public.conta_envio_gmail_secreto_poner(uuid, text);
drop function if exists public.conta_envio_gmail_secreto(uuid);
delete from vault.secrets where name like 'gmail:%:renovacion';
drop table if exists public.conta_envio_gmail;
drop table if exists public.conta_factura_envio;
drop table if exists public.conta_envio_facturas_ajuste;

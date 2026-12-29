-- Vuelta atrás de la 20261229T2150: los suplidos de una factura vuelven a la 521 de su cliente. Lo que ya esté apuntado se queda donde esté.
select public._restaurar_funcion('public._conta_qbo_cuenta_suplido(uuid, uuid, bigint, uuid, boolean, text)', '20261229T2150_9lggu4_suplidos_a_la_555');
select public._restaurar_funcion('public.conta_qbo_cuentas_suplido(uuid, integer[])', '20261229T2150_9lggu4_suplidos_a_la_555');
drop function if exists public._conta_qbo_cuentas_suplido_de(uuid, uuid);
drop function if exists public._conta_suplido_nombre(text);

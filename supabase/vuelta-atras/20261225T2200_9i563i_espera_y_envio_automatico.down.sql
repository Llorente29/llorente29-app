-- supabase/vuelta-atras/20261225T2200_9i563i_espera_y_envio_automatico.down.sql
--
-- Vuelta atrás: las siete funciones, byte a byte como estaban (_restaurar_funcion comprueba la huella), y fuera las nuevas, la tabla del
-- envío automático y la columna de los días de espera. La llave «enviar» de conta_qbo_solo se deja apagada, como nació: sin el botón no
-- hay quien diga si estaba conectada. Lo ya emitido y enviado se queda.

select public._restaurar_funcion('public.conta_cobro_seguir(uuid)', '20261225T2200_9i563i_espera_y_envio_automatico');
select public._restaurar_funcion('public.conta_extra_nota_seguir(uuid)', '20261225T2200_9i563i_espera_y_envio_automatico');
select public._restaurar_funcion('public._conta_crm_cobro_marca(uuid)', '20261225T2200_9i563i_espera_y_envio_automatico');
select public._restaurar_funcion('public._conta_cobrado_sin_factura(uuid,date)', '20261225T2200_9i563i_espera_y_envio_automatico');
select public._restaurar_funcion('public.conta_cobrado_sin_factura_vigilar(date)', '20261225T2200_9i563i_espera_y_envio_automatico');
select public._restaurar_funcion('public.conta_envio_factura_nota_empezar(uuid)', '20261225T2200_9i563i_espera_y_envio_automatico');
select public._restaurar_funcion('public.conta_envio_factura_extra_empezar(uuid)', '20261225T2200_9i563i_espera_y_envio_automatico');
update public.conta_qbo_solo set enviar = false where enviar;
drop function if exists public.conta_envio_solo_poner(uuid, boolean);
drop function if exists public.conta_envio_solo_ver(uuid);
drop function if exists public._conta_envio_solo_puede();
drop function if exists public._conta_envio_solo_pendientes(uuid);
drop function if exists public.conta_envio_solo_conectado(uuid);
drop table if exists public.conta_envio_solo_cambio;
drop function if exists public._conta_cobro_en_espera(uuid, date);
drop function if exists public._conta_cobro_factura_dia(uuid, timestamptz, date);
alter table public.conta_gestoria_ajustes drop column if exists factura_espera_dias;

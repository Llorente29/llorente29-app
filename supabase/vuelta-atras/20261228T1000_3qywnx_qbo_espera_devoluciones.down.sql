-- supabase/vuelta-atras/20261228T1000_3qywnx_qbo_espera_devoluciones.down.sql
--
-- Vuelta atrás: las cuatro funciones, byte a byte como estaban (_restaurar_funcion comprueba la huella), fuera las nuevas y QBO sin días de espera.
-- Lo ya emitido se queda. OJO: con la llave de emitir encendida, la emisión sola vuelve a facturar en cuanto GoCardless confirma; apágala antes.

select public._restaurar_funcion('public._conta_cobro_en_espera(uuid,date)', '20261228T1000_3qywnx_qbo_espera_devoluciones');
select public._restaurar_funcion('public._conta_cobrado_sin_factura(uuid,date)', '20261228T1000_3qywnx_qbo_espera_devoluciones');
select public._restaurar_funcion('public.conta_qbo_solo_como(uuid,text,jsonb)', '20261228T1000_3qywnx_qbo_espera_devoluciones');
select public._restaurar_funcion('public._conta_envio_solo_pendientes(uuid)', '20261228T1000_3qywnx_qbo_espera_devoluciones');
drop function if exists public._conta_qbo_solo_frena(uuid, text, jsonb, boolean);
drop function if exists public._conta_qbo_mes_abierto(uuid, text);
drop function if exists public._conta_qbo_solo_salida(uuid, text[]);
update public.conta_gestoria_ajustes set factura_espera_dias = null
 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and factura_espera_dias = 5;

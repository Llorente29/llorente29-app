-- supabase/vuelta-atras/20261220T0010_iptorq_cuo2_aprobar_cuotas.down.sql
-- CUO2 · vuelta atrás: se quitan los disparadores y las funciones añadidas, y conta_notas_emitir y conta_cobro_candado vuelven a la versión
-- de antes (SEL2) desde su respaldo (funcion_respaldo, versión '20261220T0010_iptorq_cuo2_aprobar_cuotas'). Las tres tablas se dejan con sus
-- datos (son el registro de lo aprobado y lo cambiado); se borran a mano si hace falta.
drop trigger if exists conta_linea_candado on public.conta_linea;
drop trigger if exists conta_tarifa_candado on public.conta_tarifa;
drop function if exists public._conta_cuota_candado_linea();
drop function if exists public._conta_cuota_candado_tarifa();
-- Las dos funciones vuelven a como estaban (versión de SEL2), desde su respaldo.
select public._restaurar_funcion('public.conta_notas_emitir(uuid,text,text,uuid[],bigint)', '20261220T0010_iptorq_cuo2_aprobar_cuotas');
select public._restaurar_funcion('public.conta_cobro_candado(uuid,text)', '20261220T0010_iptorq_cuo2_aprobar_cuotas');
drop function if exists public._conta_cuota_frenan(uuid, text);
drop function if exists public.conta_cuota_aprobar(uuid, text, integer, bigint);
drop function if exists public.conta_cuota_aprobar_vista(uuid, text);
drop function if exists public.conta_cobro_aprobadores(uuid);
drop function if exists public.conta_cobro_aprobador_poner(uuid, uuid);
drop function if exists public.conta_cobro_aprobador_quitar(uuid, uuid);
drop function if exists public._conta_cuota_huella(uuid, text);
drop function if exists public._conta_cuota_es_aprobador(uuid);
drop function if exists public._conta_cuota_mes_hoy();
drop function if exists public._conta_cuota_viva(date, date, date, text);
drop function if exists public._conta_cuota_precio(public.conta_linea, text);
drop function if exists public._conta_cuota_euros(bigint);

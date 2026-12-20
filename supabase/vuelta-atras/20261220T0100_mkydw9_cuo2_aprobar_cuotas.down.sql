-- supabase/vuelta-atras/20261220T0100_mkydw9_cuo2_aprobar_cuotas.down.sql
-- CUO2 · vuelta atrás: se quitan los disparadores del candado y las funciones añadidas, y conta_notas_emitir y conta_cobro_candado vuelven a la
-- versión de antes (SEL2) desde su respaldo (funcion_respaldo, versión '20261220T0100_mkydw9_cuo2_aprobar_cuotas'). Las tres tablas se dejan con sus
-- datos (son el registro de lo aprobado y lo cambiado); se borran a mano si hace falta.
do $$
declare t text;
begin
  foreach t in array array['conta_linea', 'conta_tarifa', 'conta_precio', 'conta_precio_tramo', 'conta_servicio', 'conta_servicio_nivel', 'conta_paquete',
                           'conta_paquete_linea', 'conta_cliente_paquete', 'conta_gestoria_ajustes', 'customer_fiscal'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_candado', t);
  end loop;
end $$;
drop function if exists public._conta_cuota_candado();
select public._restaurar_funcion('public.conta_notas_emitir(uuid,text,text,uuid[],bigint)', '20261220T0100_mkydw9_cuo2_aprobar_cuotas');
select public._restaurar_funcion('public.conta_cobro_candado(uuid,text)', '20261220T0100_mkydw9_cuo2_aprobar_cuotas');
drop function if exists public.conta_cuota_frenan_mapa(uuid, text);
drop function if exists public._conta_cuota_frenan(uuid, text);
drop function if exists public._conta_cuota_aprobar(uuid, text, uuid, text, integer, bigint, jsonb, jsonb);
drop function if exists public.conta_cuota_aprobacion_estado(uuid, text);
drop function if exists public.conta_cobro_aprobadores(uuid);
drop function if exists public.conta_cobro_aprobador_poner(uuid, uuid);
drop function if exists public.conta_cobro_aprobador_quitar(uuid, uuid);
drop function if exists public._conta_cuota_es_aprobador(uuid);
drop function if exists public._conta_cuota_es_aprobador_de(uuid, uuid);
drop function if exists public._conta_cuota_conceptos(jsonb);
drop function if exists public._conta_cuota_cent_sin_extras(bigint, jsonb);
drop function if exists public._conta_cuota_mes_hoy();
drop function if exists public._conta_cuota_viva(date, date, date, text);
drop function if exists public._conta_cuota_euros(bigint);

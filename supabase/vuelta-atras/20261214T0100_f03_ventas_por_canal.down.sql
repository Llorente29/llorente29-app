-- supabase/vuelta-atras/20261214T0100_f03_ventas_por_canal.down.sql
--
-- Vuelta atrás de la 0100 (F03): la propuesta del día y el día de ejemplo como estaban (del respaldo, byte a byte), y fuera lo nuevo
-- (conta_tpv_canal_cuenta, conta_tpv_ventas_rehecha y sus funciones). Antes, la de la 0101: si queda algún asiento
-- rehecho sin deshacer, no se quita nada.

do $$ begin
  if to_regclass('public.conta_tpv_ventas_rehecha') is not null and exists (select 1 from public.conta_tpv_ventas_rehecha) then
    raise exception 'F03 vuelta atrás: quedan facturas del día rehechas (conta_tpv_ventas_rehecha): primero su vuelta atrás.';
  end if;
end $$;

drop function if exists public._conta_tpv_ventas_canal_rehacer(uuid, date, date, text, text);
drop function if exists public.conta_tpv_canales_guardar(uuid, jsonb, text);
drop function if exists public.conta_tpv_canales(uuid, date);

select public._restaurar_funcion('public._conta_tpv_propuesta(uuid)', '20261214T0100_f03_ventas_por_canal');
select public._restaurar_funcion('public.conta_tpv_dia_ejemplo(uuid,jsonb,uuid)', '20261214T0100_f03_ventas_por_canal');

drop function if exists public._conta_tpv_canal_cuenta_valida(uuid, uuid, text);
drop function if exists public._conta_tpv_canal_cuenta_de(uuid, text);
drop function if exists public._conta_tpv_ventas_de(text);
drop table if exists public.conta_tpv_ventas_rehecha;
drop table if exists public.conta_tpv_canal_cuenta;

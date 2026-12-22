-- supabase/vuelta-atras/20261222T0330_ian2_correo_cobro.down.sql
-- IAN2 · Quita el correo de cobro pendiente y las entregas a cuenta. Se pierde lo apuntado en conta_cobro_entrega_cuenta (nace con esta tanda).
drop function if exists public.conta_cobro_conector_correo(uuid, uuid);
drop function if exists public.conta_cobro_entrega_cuenta_cerrar(uuid, uuid, text);
drop function if exists public.conta_cobro_entrega_cuenta_guardar(uuid, uuid, text, date, integer, text, text);
drop table if exists public.conta_cobro_entrega_cuenta;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;

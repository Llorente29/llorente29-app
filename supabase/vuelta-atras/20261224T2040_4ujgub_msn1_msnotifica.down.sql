-- supabase/vuelta-atras/20261224T2040_4ujgub_msn1_msnotifica.down.sql
--
-- MSN1 · Vuelta atrás: quita las dos tablas y sus funciones. Las notificaciones ya apuntadas a mano se quedan.
-- Para no borrar nada en silencio, SE NIEGA si ya ha llegado algún envío: entonces lo decide Julio.
-- sin prueba con datos: solo quita lo nuevo; el ensayo de la vuelta atrás la pasa y compara las cuentas.
set local lock_timeout = '20s';
do $$ begin
  if to_regclass('public.conta_msnotifica_entrada') is not null and exists (select 1 from public.conta_msnotifica_entrada) then
    raise exception 'MSN1: ya han llegado envíos de MsNotifica; la vuelta atrás los borraría. Para y avisa a Julio.' using errcode = 'P0001';
  end if;
end $$;
drop function if exists public.conta_msnotifica_apuntar(uuid, text, jsonb, text[], jsonb, text[]);
drop function if exists public.conta_msnotifica_apagar(uuid);
drop function if exists public.conta_msnotifica_estado(uuid);
drop function if exists public._conta_msnotifica_fecha(text);
drop function if exists public._conta_msnotifica_colgar(uuid, uuid, jsonb);
drop function if exists public._conta_msnotifica_cliente_nombre(uuid, text);
drop function if exists public._conta_msnotifica_clave_nombre(text);
drop function if exists public._conta_msnotifica_cliente(uuid, text[]);
drop function if exists public.conta_msnotifica_direccion_crear(uuid);
drop table if exists public.conta_msnotifica_entrada;
drop table if exists public.conta_msnotifica_direccion;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;

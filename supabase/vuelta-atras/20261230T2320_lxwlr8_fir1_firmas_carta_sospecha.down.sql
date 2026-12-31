-- FIR1, CAR1 y VER1 · vuelta atrás. Se pierden los textos preparados y las dudas apuntadas; el buzón y quién ha firmado no se tocan.
drop function if exists public.conta_cyn_sospecha_decidir(uuid, text);
drop function if exists public.conta_cyn_sospecha_apuntar(uuid, jsonb);
drop function if exists public.conta_cyn_carta_guardar(uuid, text, text, boolean);
drop function if exists public.conta_cyn_dehu_peticiones_revisar(uuid, jsonb);
drop function if exists public.conta_cyn_dehu_peticion_guardar(uuid, uuid, text, boolean);
drop function if exists public.conta_cyn_dehu_preparar(uuid, jsonb);
drop function if exists public.conta_cyn_dehu_receptor_guardar(uuid, text, text, text);
drop function if exists public._conta_cyn_soy(uuid);
drop table if exists public.conta_cyn_sospecha;
drop table if exists public.conta_cyn_carta;
drop table if exists public.conta_cyn_dehu_peticion;
drop table if exists public.conta_cyn_dehu_receptor;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;

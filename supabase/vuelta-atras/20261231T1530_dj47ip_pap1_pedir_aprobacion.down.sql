-- PAP1 · vuelta atrás: fuera lo nuevo. Aprobar sigue igual (sus funciones no se tocaron). Se pierde quién pidió y quién preparó cada aprobación.
drop trigger if exists conta_cuota_aprobacion_quien on public.conta_cuota_aprobacion;
drop function if exists public._conta_cobro_aprobacion_apuntar();
drop function if exists public.conta_cobro_peticion_contestar(uuid, text, text);
drop function if exists public.conta_cobro_pedir(uuid, text, integer, bigint, text);
drop function if exists public.conta_cobro_quien_prepara(uuid, text);
drop function if exists public._conta_cobro_peticion_avisar(uuid, uuid, uuid, text, text);
drop function if exists public._conta_cobro_cambios(uuid, text, timestamptz);
drop table if exists public.conta_cobro_aprobacion_quien;
drop table if exists public.conta_cobro_peticion;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;

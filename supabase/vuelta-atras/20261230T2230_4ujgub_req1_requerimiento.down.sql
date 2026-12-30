-- REQ1 · vuelta atrás. Se pierden las lecturas y los borradores; las notificaciones y sus documentos se quedan.
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-cyn-respuesta') then perform cron.unschedule('conta-cyn-respuesta'); end if;
  end if;
end $$;
drop function if exists public.conta_cyn_respuesta_escribir(uuid, text);
drop function if exists public.conta_cyn_respuesta_pedir(uuid, boolean);
drop function if exists public._conta_cyn_respuesta_puede(uuid);
drop function if exists public.conta_cyn_respuesta_ver(uuid);
drop function if exists public.conta_cyn_respuesta_guardar(uuid, text, jsonb, text, boolean);
drop function if exists public.conta_cyn_lectura_guardar(uuid, jsonb, text, boolean);
drop function if exists public.conta_cyn_respuesta_toca();
drop function if exists public.conta_cyn_respuesta_repasar();
drop function if exists public.conta_cyn_respuesta_encolar();
drop function if exists public.conta_cyn_respuesta_despertar();
drop function if exists public.conta_cyn_expediente(uuid);
drop function if exists public._conta_cyn_empresa(uuid, uuid);
drop table if exists public.conta_cyn_respuesta;
drop table if exists public.conta_cyn_lectura;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;

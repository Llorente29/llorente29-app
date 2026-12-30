-- SIM1 · vuelta atrás. Se pierden los simulacros guardados y lo que se haya dicho de ellos.
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-cyn-simulacro') then perform cron.unschedule('conta-cyn-simulacro'); end if;
  end if;
end $$;
drop function if exists public.conta_cyn_simulacro_decir(uuid, uuid, text, text, text);
drop function if exists public.conta_cyn_simulacro_lista(uuid, uuid);
drop function if exists public.conta_cyn_simulacro_noche(integer);
drop function if exists public.conta_cyn_simulacro_pasar(uuid, uuid[]);
drop function if exists public._conta_cyn_simulacro_guardar(uuid, uuid, uuid, uuid);
drop function if exists public._conta_cyn_simulacro_mirar(uuid, uuid);
drop function if exists public._conta_cyn_prevenir_clientes(uuid);
drop table if exists public.conta_cyn_simulacro_nota;
drop table if exists public.conta_cyn_simulacro;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;

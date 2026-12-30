-- SUB1 · vuelta atrás. Las convocatorias se pueden volver a leer; se pierde lo decidido («interesa», «apartada»).
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-cyn-bdns') then perform cron.unschedule('conta-cyn-bdns'); end if;
  end if;
end $$;
drop function if exists public.conta_cyn_bdns_despertar();
drop function if exists public.conta_cyn_subv_decidir(uuid, text, uuid, text, text);
drop function if exists public.conta_cyn_subv_cliente(uuid, uuid);
drop function if exists public.conta_cyn_subv_clientes(uuid, text);
drop function if exists public.conta_cyn_subv_lista(uuid);
drop function if exists public._conta_cyn_bdns_json(public.conta_cyn_bdns, text);
drop function if exists public._conta_cyn_subv_pares(uuid, text, uuid);
drop function if exists public._conta_cyn_bdns_vivas();
drop function if exists public._conta_cyn_subv_perfiles(uuid);
drop function if exists public._conta_cyn_seccion_iae(text, text);
drop function if exists public._conta_cyn_seccion(text);
drop function if exists public._conta_cyn_nuts(text);
drop function if exists public._conta_cyn_municipio_llano(text);
drop function if exists public.conta_cyn_bdns_apuntar(text, jsonb, text);
drop function if exists public.conta_cyn_bdns_toca(integer);
drop function if exists public.conta_cyn_bdns_indice(jsonb);
drop function if exists public.conta_cyn_bdns_desde();
drop table if exists public.conta_cyn_subv_decision;
drop table if exists public.conta_cyn_bdns;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;

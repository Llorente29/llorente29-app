-- supabase/vuelta-atras/20261224T1200_tfiyy6_soc2_alta_sociedades_proceso.down.sql
-- SOC2 · La vuelta atrás: fuera el cron y lo que despierta, y conta_alta_sociedad_traer y conta_traer_cargar desde su respaldo. La cola, lo leído y las sociedades que ya
-- hayan entrado no se tocan: las que estén a medias se quedan donde iban, sin que nadie las siga.
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-alta-sociedad-despertar') then perform cron.unschedule('conta-alta-sociedad-despertar'); end if;
  end if;
end $$;
drop function if exists public.conta_alta_sociedad_despertar();
select public._restaurar_funcion('public.conta_alta_sociedad_traer(uuid, uuid, text, jsonb)', '20261224T1200_tfiyy6_soc2_alta_sociedades_proceso');
select public._restaurar_funcion('public.conta_traer_cargar(uuid,text,jsonb,text)', '20261224T1200_tfiyy6_soc2_alta_sociedades_proceso');

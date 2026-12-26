-- supabase/vuelta-atras/20261226T1000_azc5lc_cn6_cuadre_sociedades_nuevas.down.sql
-- CN6 · La vuelta atrás: fuera el cron, las tres funciones de su respaldo, y fuera lo nuevo. La tabla solo lleva cómo se cuadra cada sociedad.
do $$
begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-erp10-cuadre-traidas') then perform cron.unschedule('conta-erp10-cuadre-traidas'); end if;
  end if;
end $$;
select public._restaurar_funcion('public.conta_erp10_cuadre_avisar(date, boolean)', '20261226T1000_azc5lc_cn6_cuadre_sociedades_nuevas');
select public._restaurar_funcion('public.conta_erp10_cuadre_sociedades_pendientes(date)', '20261226T1000_azc5lc_cn6_cuadre_sociedades_nuevas');
select public._restaurar_funcion('public.conta_erp10_cuadre_es_sociedad(uuid)', '20261226T1000_azc5lc_cn6_cuadre_sociedades_nuevas');
drop function if exists public.conta_erp10_cuadre_traidas_despertar(boolean);
drop function if exists public.conta_erp10_cuadre_traidas_pendientes(date);
drop function if exists public.conta_erp10_cuadre_sociedades(uuid);
drop function if exists public.conta_erp10_cuadre_sociedad_opciones(uuid);
drop function if exists public.conta_erp10_cuadre_es_traida(uuid);
drop table if exists public.conta_erp10_cuadre_sociedad_ajuste;

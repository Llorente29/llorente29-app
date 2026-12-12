-- supabase/vuelta-atras/20261211T1440_crm04_informes.down.sql
--
-- CRM04 · Vuelta atrás de la 1440: quita los dos trabajos de pg_cron, las funciones y las tablas de los informes (son
-- resúmenes: se pueden volver a calcular desde las fichas y su historial, que son de la 1830 y no se tocan). Al
-- final, los permisos de ERP10 se vuelven a clasificar (si están).
do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-informes') then perform cron.unschedule('conta-crm-informes'); end if;
    if exists (select 1 from cron.job where jobname = 'conta-crm-informes-noche') then perform cron.unschedule('conta-crm-informes-noche'); end if;
  end if;
end $$;
drop function if exists public.conta_crm_inf_fichas(uuid, jsonb, int);
drop function if exists public.conta_crm_inf_carga(uuid);
drop function if exists public.conta_crm_inf_ingresos(uuid, uuid, date, date);
drop function if exists public.conta_crm_inf_respuesta(uuid, date, date);
drop function if exists public.conta_crm_inf_origen(uuid, uuid, date, date);
drop function if exists public.conta_crm_inf_embudo(uuid, uuid, date, date);
drop function if exists public._conta_crm_inf_calculado(uuid);
drop function if exists public._conta_crm_inf_personas(uuid, uuid[]);
drop function if exists public._conta_crm_inf_hasta(date);
drop function if exists public._conta_crm_inf_desde(date);
drop function if exists public.conta_crm_inf_refrescar(boolean, uuid);
drop function if exists public._conta_crm_inf_calcular(uuid, timestamptz);
drop table if exists public.conta_crm_inf_respuesta;
drop table if exists public.conta_crm_inf_ficha;
drop table if exists public.conta_crm_inf_estado;
drop table if exists public.conta_crm_inf_ajuste;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;

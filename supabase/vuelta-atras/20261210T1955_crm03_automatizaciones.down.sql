-- supabase/vuelta-atras/20261210T1955_crm03_automatizaciones.down.sql
--
-- CRM03 · Vuelta atrás de la 1955: quita los trabajos de pg_cron, las funciones y las tablas de las automatizaciones
-- (con sus reglas, ejecuciones y avisos). Lo que ya hicieron en las fichas (tareas, cambios, historial) se queda: es
-- de la 1830. Al final, los permisos de ERP10 se vuelven a clasificar (si están).
do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-trabajar') then perform cron.unschedule('conta-crm-trabajar'); end if;
    if exists (select 1 from cron.job where jobname = 'conta-crm-barrer') then perform cron.unschedule('conta-crm-barrer'); end if;
  end if;
end $$;
drop function if exists public.conta_crm_salud(uuid);
drop function if exists public.conta_crm_reintentar(uuid);
drop function if exists public.conta_crm_probar_regla(uuid, jsonb);
drop function if exists public.conta_crm_barrer();
drop function if exists public.conta_crm_trabajar(int);
drop function if exists public._conta_crm_ejecutar(uuid);
drop function if exists public._conta_crm_hacer(public.conta_crm_ejecucion, public.conta_crm_regla, jsonb);
drop function if exists public._conta_crm_casa(jsonb, uuid, text, jsonb);
drop function if exists public._conta_crm_cumple(jsonb, jsonb);
drop function if exists public._conta_crm_cumple_una(jsonb, jsonb);
drop function if exists public._conta_crm_valor(jsonb, text);
drop table if exists public.conta_crm_aviso;
drop table if exists public.conta_crm_ejecucion;
drop table if exists public.conta_crm_regla;
drop table if exists public.conta_crm_ajuste;
drop function if exists public._conta_crm_regla_antes();
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;

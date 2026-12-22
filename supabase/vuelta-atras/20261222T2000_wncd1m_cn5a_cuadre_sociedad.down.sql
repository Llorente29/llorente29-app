-- supabase/vuelta-atras/20261222T2000_wncd1m_cn5a_cuadre_sociedad.down.sql
-- CN5a · La vuelta atrás, todo como estaba: fuera el cron, el correo desde su respaldo, las funciones nuevas, la tabla de los meses leídos (solo
-- lleva lecturas a medias) y la columna «factura» (se vuelve a llenar en cada pasada).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-erp10-cuadre-sociedad') then perform cron.unschedule('conta-erp10-cuadre-sociedad'); end if;
  end if;
end $$;
select public._restaurar_funcion('public.conta_erp10_cuadre_avisar(date, boolean)', '20261222T2000_wncd1m_cn5a_cuadre_sociedad');
drop function if exists public.conta_erp10_cuadre_sociedad_despertar(boolean);
drop function if exists public.conta_erp10_cuadre_sociedad_cerrar(jsonb, jsonb);
drop function if exists public.conta_erp10_cuadre_sociedad_mes_guardar(uuid, text, date, jsonb);
drop function if exists public.conta_erp10_cuadre_sociedad_meses(uuid, text, date, boolean);
drop function if exists public.conta_erp10_cuadre_sociedad_emitidas(uuid, date, date);
drop function if exists public.conta_erp10_cuadre_sociedades_pendientes(date);
drop function if exists public.conta_erp10_cuadre_es_sociedad(uuid);
drop table if exists public.conta_erp10_cuadre_sociedad_mes;
alter table public.conta_erp10_cuadre_diferencia drop column if exists factura;

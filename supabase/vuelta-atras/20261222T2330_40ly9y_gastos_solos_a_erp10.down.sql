-- supabase/vuelta-atras/20261222T2330_40ly9y_gastos_solos_a_erp10.down.sql
-- ESP7 · vuelta atrás de la 2330: fuera los dos cron, las siete funciones, las dos tablas y las dos columnas.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-erp10-recibidas-despertar') then perform cron.unschedule('conta-erp10-recibidas-despertar'); end if;
    if exists (select 1 from cron.job where jobname = 'conta-erp10-gastos-sin-entrar') then perform cron.unschedule('conta-erp10-gastos-sin-entrar'); end if;
  end if;
end $$;
drop function if exists public.conta_erp10_gastos_sin_entrar_avisar();
drop table if exists public.conta_erp10_gasto_sin_entrar_aviso;
drop function if exists public._conta_erp10_gastos_sin_entrar(interval);
drop function if exists public.conta_erp10_recibidas_despertar();
drop function if exists public.conta_erp10_recibidas_sin_pdf(integer);
drop function if exists public.conta_erp10_recibidas_pendientes(integer);
drop function if exists public.conta_erp10_recibida_cola_marcar(uuid, text, text, boolean);
drop table if exists public.conta_erp10_recibida_cola;
drop function if exists public.conta_erp10_recibidas_solas_poner(uuid, boolean);
alter table public.conta_erp10_salida_empresa drop column if exists abonos_solos;
alter table public.conta_erp10_salida_empresa drop column if exists recibidas_solas;

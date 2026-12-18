-- supabase/vuelta-atras/20261218T2230_v3fr3o_cn2_cuadre_noche.down.sql
-- Vuelta atrás de CN2a: fuera el cron, las cinco funciones y la tabla de reservas. Las pasadas y diferencias de CN1 no se tocan.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from cron.job where jobname = 'conta-erp10-cuadre-despertar') then
    perform cron.unschedule('conta-erp10-cuadre-despertar');
  end if;
end $$;
drop function if exists public.conta_erp10_cuadre_despertar();
drop function if exists public.conta_erp10_cuadre_avisar(date, boolean);
drop function if exists public.conta_erp10_cuadre_por_cuadrar(date);
drop function if exists public.conta_erp10_cuadre_liberar(uuid);
drop function if exists public.conta_erp10_cuadre_reservar(date, uuid);
drop table if exists public.conta_erp10_cuadre_reserva;

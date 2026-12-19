-- Vuelta atrás de QF1: quita el cron y la función (no hay datos).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from cron.job where jobname = 'conta-qbo-listo-facturar') then
    perform cron.unschedule('conta-qbo-listo-facturar');
  end if;
end $$;
drop function if exists public.conta_qbo_listo_despertar(date);

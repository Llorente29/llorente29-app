-- supabase/vuelta-atras/20261223T1240_i2azfe_pdf_que_falta.down.sql
--
-- Vuelta atrás de la 20261223T1240: fuera el cron y las dos funciones. Los PDF ya hechos se quedan. La edge function
-- conta-factura-pdf-falta, sin su despertar, no se llama.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-facturas-sin-pdf-despertar') then perform cron.unschedule('conta-facturas-sin-pdf-despertar'); end if;
  end if;
end $$;
drop function if exists public.conta_facturas_sin_pdf_despertar();
drop function if exists public.conta_facturas_sin_pdf(integer);

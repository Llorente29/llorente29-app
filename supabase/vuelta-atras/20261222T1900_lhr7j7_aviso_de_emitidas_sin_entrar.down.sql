-- supabase/vuelta-atras/20261222T1900_lhr7j7_aviso_de_emitidas_sin_entrar.down.sql
-- ESP4 · vuelta atrás de la 1900: fuera los dos cron, las cinco funciones y la tabla de avisos.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-erp10-sin-entrar') then perform cron.unschedule('conta-erp10-sin-entrar'); end if;
    if exists (select 1 from cron.job where jobname = 'conta-erp10-sin-pdf-despertar') then perform cron.unschedule('conta-erp10-sin-pdf-despertar'); end if;
  end if;
end $$;
drop function if exists public.conta_erp10_sin_pdf_despertar();
drop function if exists public.conta_erp10_pdf_pendientes(integer);
drop function if exists public.conta_erp10_facturas_al_emitir_poner(uuid, boolean, text);
drop function if exists public.conta_erp10_sin_entrar_avisar();
drop table if exists public.conta_erp10_sin_entrar_aviso;
drop function if exists public._conta_erp10_emitidas_sin_entrar(interval);

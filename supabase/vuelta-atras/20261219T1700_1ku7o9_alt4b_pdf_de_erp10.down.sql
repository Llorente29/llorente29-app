-- Vuelta atrás de ALT4b: quita el cron, las funciones y la tabla (solo guarda rutas; los PDF en conta-documentos se quedan).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $q$select cron.unschedule(jobname) from cron.job where jobname = 'conta-erp10-pdf-despertar'$q$;
  end if;
end $$;
drop function if exists public.conta_estimacion_erp10_pdf_despertar();
drop function if exists public.conta_estimacion_erp10_pdf_recuento(uuid);
drop function if exists public.conta_estimacion_erp10_pdf_apuntar(uuid, text, integer, integer, integer, text, text, text, integer, text);
drop function if exists public.conta_estimacion_erp10_pdf_reclamar(integer);
drop function if exists public.conta_estimacion_erp10_pdf_faltan();
drop table if exists public.conta_estimacion_erp10_pdf;

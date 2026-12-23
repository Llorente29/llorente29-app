-- supabase/vuelta-atras/20261222T0815_wcj5pf_compactar_historial_semanal.down.sql
--
-- Vuelta atrás de la 0815 (wcj5pf): la compactación del historial vuelve a ser diaria a las 21:15 UTC.
do $$ begin
  if to_regclass('cron.job') is null then return; end if;
  perform cron.alter_job(job_id := j.jobid, schedule := '15 21 * * *') from cron.job j where j.jobname = 'historial-crons-compactar';
end $$;

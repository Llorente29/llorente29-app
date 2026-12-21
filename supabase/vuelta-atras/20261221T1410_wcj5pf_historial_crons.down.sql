-- supabase/vuelta-atras/20261221T1410_wcj5pf_historial_crons.down.sql
--
-- Vuelta atrás de la 1410 (wcj5pf): los tres crons vuelven a su frecuencia de antes (181 cada 5 s, 173 y 178 cada 10 s), fuera
-- los dos crons del historial y la función de purga. Lo ya purgado del historial de pg_cron (registro técnico) no vuelve.
do $$ begin
  if to_regclass('cron.job') is null then return; end if;
  perform cron.alter_job(job_id := j.jobid, schedule := '5 seconds') from cron.job j where j.jobname = 'conta-clientes-datos-aplicar';
  perform cron.alter_job(job_id := j.jobid, schedule := '10 seconds') from cron.job j where j.jobname in ('conta-traer-dar', 'conta-qbo-emitir');
  perform cron.unschedule(j.jobid) from cron.job j where j.jobname in ('historial-crons-purgar', 'historial-crons-compactar');
end $$;
drop function if exists public.cron_historial_purgar(integer);

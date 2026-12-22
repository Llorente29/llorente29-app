-- cambia: cron.job · prueba: supabase/staging/sql/20261222_wcj5pf_compactar_semanal_prueba.sql
--
-- supabase/migrations/20261222T0815_wcj5pf_compactar_historial_semanal.sql
--
-- wcj5pf (22/12) · La compactación diaria del historial de pg_cron (historial-crons-compactar, VACUUM FULL, de la 20261221T1410)
-- bloqueó el 21/12 a las 21:15 UTC el arranque de 19 crons durante un minuto («job startup timeout»; corrieron en la vuelta
-- siguiente). Con la purga a 3 días el historial ya es pequeño (204.000 filas, 52 MB, medido el 22/12 a las 08:00 UTC) y basta
-- el autovacuum: pasa a SEMANAL, el domingo a las 13:47 UTC (14:47 Madrid), lejos del alta en bloque (22–01 UTC), del cuadre
-- (01–05 UTC), de la vigilancia de cuotas y cobros de GoCardless (03:30–04:10 UTC) y de los cobros de las 07–08 UTC.
-- CAMBIA EN CALIENTE solo el horario de ese cron (cron.alter_job); el comando, igual. No cambia filas. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261222T0815_wcj5pf_compactar_historial_semanal.down.sql
do $$
declare v_prod boolean := exists (select 1 from public.accounts where id = '51ad1792-6629-4ef7-833a-b57b09a86710');
begin
  if to_regclass('cron.job') is null then
    if v_prod then raise exception 'wcj5pf: no está pg_cron en producción: no se toca.'; end if;
    return;
  end if;
  if v_prod and not exists (select 1 from cron.job where jobname = 'historial-crons-compactar') then
    raise exception 'wcj5pf: no está el cron historial-crons-compactar: no se toca.';
  end if;
  perform cron.alter_job(job_id := j.jobid, schedule := '47 13 * * 0') from cron.job j where j.jobname = 'historial-crons-compactar';
end $$;

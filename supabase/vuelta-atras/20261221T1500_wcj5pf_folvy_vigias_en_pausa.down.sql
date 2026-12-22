-- supabase/vuelta-atras/20261221T1500_wcj5pf_folvy_vigias_en_pausa.down.sql
--
-- Vuelta atrás de la 1500 (wcj5pf): los 35 crons de Folvy vuelven a estar activos y el vigía de conexiones vuelve, byte a byte
-- desde su respaldo, a avisar desde el 65 % o al subir 10 en 10 min.
do $$ begin
  if to_regclass('cron.job') is null then return; end if;
  perform cron.alter_job(job_id := j.jobid, active := true) from cron.job j where j.jobname = any (array['appcc-mark-overdue', 'appcc-escalate-overdue', 'delivery-watchdog', 'dispatch-watchdog', 'availability-watchdog',
    'hubrise-order-stuck-watchdog', 'hubrise-connection-health', 'db-health-stale-devices-daily', 'kds-device-silence-check',
    'kds-device-stale-bundle-daily', 'last-catalog-watchdog', 'sales-unmapped-watchdog', 'ingesta-silencio-watchdog',
    'ingestion-synthetic-ping', 'codigo-plataforma-watchdog', 'modifier-zero-cost-watchdog', 'modifier-incomplete-impact-watchdog',
    'ventas-cerradas-sin-consumo', 'consumo-fallos-y-atajo-motor-viejo', 'avisos-resolver',
    'evaluate-campaign-rules', 'offers-agent-hourly', 'uber-promo-push-10min', 'weather-events-daily', 'social-agent-daily',
    'social-publish-worker', 'social-token-refresh-daily', 'reparto-weather-poll', 'reparto-weather-apply', 'reparto-award-quests',
    'reparto-reoffer', 'training-notify-drain', 'clockout-reminder-drain', 'compliance-doc-notify', 'formacion-fase-desfase']);
end $$;
select public._restaurar_funcion('public.db_health_connection_guard()', '20261221T1500_wcj5pf_folvy_vigias_en_pausa');

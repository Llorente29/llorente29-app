-- wcj5pf · Vigías y agentes de Folvy en pausa · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Antes: 35 de los crons nombrados activos; después: 0. Los demás crons activos no cambian. No mueve filas de datos.
select clave, valor from (
  select 1 o, 'crons de Folvy nombrados, activos' clave, count(*)::text valor from cron.job where active and jobname = any (array['appcc-mark-overdue', 'appcc-escalate-overdue', 'delivery-watchdog', 'dispatch-watchdog', 'availability-watchdog',
    'hubrise-order-stuck-watchdog', 'hubrise-connection-health', 'db-health-stale-devices-daily', 'kds-device-silence-check',
    'kds-device-stale-bundle-daily', 'last-catalog-watchdog', 'sales-unmapped-watchdog', 'ingesta-silencio-watchdog',
    'ingestion-synthetic-ping', 'codigo-plataforma-watchdog', 'modifier-zero-cost-watchdog', 'modifier-incomplete-impact-watchdog',
    'ventas-cerradas-sin-consumo', 'consumo-fallos-y-atajo-motor-viejo', 'avisos-resolver',
    'evaluate-campaign-rules', 'offers-agent-hourly', 'uber-promo-push-10min', 'weather-events-daily', 'social-agent-daily',
    'social-publish-worker', 'social-token-refresh-daily', 'reparto-weather-poll', 'reparto-weather-apply', 'reparto-award-quests',
    'reparto-reoffer', 'training-notify-drain', 'clockout-reminder-drain', 'compliance-doc-notify', 'formacion-fase-desfase'])
  union all
  select 2, 'resto de crons activos', count(*)::text from cron.job where active and not (jobname = any (array['appcc-mark-overdue', 'appcc-escalate-overdue', 'delivery-watchdog', 'dispatch-watchdog', 'availability-watchdog',
    'hubrise-order-stuck-watchdog', 'hubrise-connection-health', 'db-health-stale-devices-daily', 'kds-device-silence-check',
    'kds-device-stale-bundle-daily', 'last-catalog-watchdog', 'sales-unmapped-watchdog', 'ingesta-silencio-watchdog',
    'ingestion-synthetic-ping', 'codigo-plataforma-watchdog', 'modifier-zero-cost-watchdog', 'modifier-incomplete-impact-watchdog',
    'ventas-cerradas-sin-consumo', 'consumo-fallos-y-atajo-motor-viejo', 'avisos-resolver',
    'evaluate-campaign-rules', 'offers-agent-hourly', 'uber-promo-push-10min', 'weather-events-daily', 'social-agent-daily',
    'social-publish-worker', 'social-token-refresh-daily', 'reparto-weather-poll', 'reparto-weather-apply', 'reparto-award-quests',
    'reparto-reoffer', 'training-notify-drain', 'clockout-reminder-drain', 'compliance-doc-notify', 'formacion-fase-desfase']))
) x order by o, clave;

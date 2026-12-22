-- supabase/staging/sql/20261221_wcj5pf_folvy_vigias_en_pausa_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261221T1500 (wcj5pf), que el ensayo de staging pone delante en la misma sesión. Todo en una
-- transacción con ROLLBACK. Nombra lo que cambia: cron.job (35 crons de Folvy en pausa) y public.db_health_connection_guard.
--   1. El vigía de conexiones lleva el umbral crítico (0.85) y ya no el del 65 % ni el de la tendencia, y se ejecuta sin fallo.
--   2. Si hay pg_cron: ninguno de los 35 de Folvy que exista queda activo, y los de la entrada de ventas siguen como estaban.
begin;
do $$
declare v_def text := pg_get_functiondef('public.db_health_connection_guard()'::regprocedure); v_n int;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA wcj5pf2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(v_def, 'if v_total > 0.85 * v_max then') = 0 or strpos(v_def, '0.65 * v_max') > 0 or strpos(v_def, 'v_total - v_hace10 >= 10') > 0 then
    raise exception 'PRUEBA wcj5pf2 · 1: el vigía no tiene solo el umbral crítico.';
  end if;
  perform public.db_health_connection_guard();
  raise notice 'PRUEBA wcj5pf2 · 1 OK.';
  if to_regclass('cron.job') is null then raise notice 'PRUEBA wcj5pf2 · 2: sin pg_cron.'; return; end if;
  select count(*) into v_n from cron.job where active and jobname = any (array['appcc-mark-overdue', 'appcc-escalate-overdue', 'delivery-watchdog', 'dispatch-watchdog', 'availability-watchdog',
    'hubrise-order-stuck-watchdog', 'hubrise-connection-health', 'db-health-stale-devices-daily', 'kds-device-silence-check',
    'kds-device-stale-bundle-daily', 'last-catalog-watchdog', 'sales-unmapped-watchdog', 'ingesta-silencio-watchdog',
    'ingestion-synthetic-ping', 'codigo-plataforma-watchdog', 'modifier-zero-cost-watchdog', 'modifier-incomplete-impact-watchdog',
    'ventas-cerradas-sin-consumo', 'consumo-fallos-y-atajo-motor-viejo', 'avisos-resolver',
    'evaluate-campaign-rules', 'offers-agent-hourly', 'uber-promo-push-10min', 'weather-events-daily', 'social-agent-daily',
    'social-publish-worker', 'social-token-refresh-daily', 'reparto-weather-poll', 'reparto-weather-apply', 'reparto-award-quests',
    'reparto-reoffer', 'training-notify-drain', 'clockout-reminder-drain', 'compliance-doc-notify', 'formacion-fase-desfase']);
  if v_n > 0 then raise exception 'PRUEBA wcj5pf2 · 2: % crons de Folvy siguen activos.', v_n; end if;
  raise notice 'PRUEBA wcj5pf2 · 2 OK.';
end $$;
rollback;

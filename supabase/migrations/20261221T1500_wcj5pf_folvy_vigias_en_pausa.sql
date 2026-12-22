-- cambia: cron.job · prueba: supabase/staging/sql/20261221_wcj5pf_folvy_vigias_en_pausa_prueba.sql
-- cambia: public.db_health_connection_guard · prueba: supabase/staging/sql/20261221_wcj5pf_folvy_vigias_en_pausa_prueba.sql
--
-- supabase/migrations/20261221T1500_wcj5pf_folvy_vigias_en_pausa.sql
--
-- wcj5pf (Julio, 21/12) · «Folvy está sin actividad desde hace 30 días: deberían pararse esos mensajes constantes o perder
-- recursos en revisiones». Medido en solo lectura el 21/12 a las 14:45 (Madrid): Folvy sigue RECIBIENDO VENTAS (Kitchen Grill,
-- 498 en 30 días, la última hoy). Julio eligió (tarjeta, 14:43): «Solo vigías y agentes»: la entrada y el proceso de ventas
-- y pedidos no se tocan.
--
--   1. CAMBIA EN CALIENTE cron.job: 35 crons que solo sirven a Folvy (vigías de ventas, KDS, HubRise, Last.app, reparto, APPCC;
--      agentes de marketing, tiempo y reparto; avisos de formación, fichaje y documentos del personal) quedan con
--      active = false (cron.alter_job). NO se borran: la vuelta atrás los vuelve a encender. Entre ellos avisos-resolver (133),
--      que solo resuelve avisos de Folvy y era el que recorría el historial 120 s cada 10 min.
--      Siguen: la entrada de ventas y su proceso (automap, consumo, coste, cocina, inventario, liquidaciones, catálogo de
--      Last.app, pedidos de la tienda y avisos a sus clientes), el registro de jornada (conservación legal) y todo lo común
--      (db-health, alertas, edge-drift, suplantaciones, límites de acceso).
--   2. CAMBIA EN CALIENTE db_health_connection_guard (misma firma, texto medido, respaldo): el correo «Conexiones subiendo»
--      sale solo en nivel crítico (más del 85 % del límite: 77 de 90), y no por subir 10 en 10 min ni al pasar del 65 %.
--      La autodefensa del 90 % y su aviso no cambian. md5 antes: 10b1deb7….
-- No cambia filas de ninguna tabla de datos. Nada en el camino del pedido (no se para ningún cron que lo lleve).
-- Vuelta atrás: supabase/vuelta-atras/20261221T1500_wcj5pf_folvy_vigias_en_pausa.down.sql

-- 1 · Los crons de Folvy, en pausa ───────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  v_lista text[] := array['appcc-mark-overdue', 'appcc-escalate-overdue', 'delivery-watchdog', 'dispatch-watchdog', 'availability-watchdog',
    'hubrise-order-stuck-watchdog', 'hubrise-connection-health', 'db-health-stale-devices-daily', 'kds-device-silence-check',
    'kds-device-stale-bundle-daily', 'last-catalog-watchdog', 'sales-unmapped-watchdog', 'ingesta-silencio-watchdog',
    'ingestion-synthetic-ping', 'codigo-plataforma-watchdog', 'modifier-zero-cost-watchdog', 'modifier-incomplete-impact-watchdog',
    'ventas-cerradas-sin-consumo', 'consumo-fallos-y-atajo-motor-viejo', 'avisos-resolver',
    'evaluate-campaign-rules', 'offers-agent-hourly', 'uber-promo-push-10min', 'weather-events-daily', 'social-agent-daily',
    'social-publish-worker', 'social-token-refresh-daily', 'reparto-weather-poll', 'reparto-weather-apply', 'reparto-award-quests',
    'reparto-reoffer', 'training-notify-drain', 'clockout-reminder-drain', 'compliance-doc-notify', 'formacion-fase-desfase'];
  v_n int;
  v_prod boolean := exists (select 1 from public.accounts where id = '51ad1792-6629-4ef7-833a-b57b09a86710');
begin
  if to_regclass('cron.job') is null then
    if v_prod then raise exception 'wcj5pf: no está pg_cron en producción: no se toca.'; end if;
    return;
  end if;
  select count(*) into v_n from cron.job where jobname = any (v_lista);
  if v_prod and v_n <> cardinality(v_lista) then
    raise exception 'wcj5pf: % de % crons de Folvy medidos: no se toca.', v_n, cardinality(v_lista);
  end if;
  perform cron.alter_job(job_id := j.jobid, active := false) from cron.job j where j.jobname = any (v_lista);
end $$;

-- 2 · El aviso de conexiones, solo en nivel crítico ──────────────────────────────────────────────────────────────────────
do $$
declare
  v_firma constant text := 'public.db_health_connection_guard()';
  v_re constant text := 'if v_total > 0\.65 \* v_max\s+or \(v_hace10 is not null and v_total - v_hace10 >= 10\) then';
  v_def text := pg_get_functiondef(to_regprocedure('public.db_health_connection_guard()'));
begin
  if v_def is null then raise exception 'wcj5pf: % no existe: no se toca.', v_firma; end if;
  if strpos(v_def, 'wcj5pf2') > 0 then return; end if;
  if regexp_count(v_def, v_re) <> 1 then
    raise exception 'wcj5pf: % no es la medida (% veces lo que se cambia, y era 1): no se toca.', v_firma, regexp_count(v_def, v_re);
  end if;
  perform public._respaldar_funcion(v_firma, '20261221T1500_wcj5pf_folvy_vigias_en_pausa');
  execute regexp_replace(v_def, v_re, 'if v_total > 0.85 * v_max then /* wcj5pf2: solo en nivel crítico (Julio 21/12) */');
end $$;

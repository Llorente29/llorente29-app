-- scripts/conta/produccion/cuentas/x14m-dar-en-segundo-plano.sql
--
-- X14m · «Darlo por bueno» en segundo plano (20261129T2215 y 2216) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. SOLO
-- NÚMEROS (T11). Al aplicarse no cambia ningún dato: una tabla nueva (vacía), funciones nuevas, conta_traer_dar_por_bueno
-- cambiada (misma firma) y el cron conta-traer-dar. Corte fijo (W06): lo creado antes del 29/11/2026 a las 23:00 de Madrid.
--   1. Por cuenta (regla 9): las cargas por estado, y los asientos traídos (migrated) por estado.
--   2. Tabla entera: los pedidos de «Darlo por bueno» (to_regclass: antes de la tanda la tabla no existe): ninguno.
select clave, valor from (
  select 1 o, 'cuenta ' || r.account_id || ' · cargas · ' || r.status clave, count(*)::text valor
    from public.import_run r where r.kind = 'carga' and r.started_at < timestamptz '2026-11-29 23:00:00+01'
   group by r.account_id, r.status
  union all
  select 1, 'cuenta ' || j.account_id || ' · asientos traídos · ' || j.status, count(*)::text
    from public.journal_entry j where j.source_type = 'migrated' and j.created_at < timestamptz '2026-11-29 23:00:00+01'
   group by j.account_id, j.status
  union all
  select 2, 'tabla entera · pedidos de darlo por bueno',
         (case when to_regclass('public.conta_traer_dar') is null then 0
               else (xpath('/row/n/text()', query_to_xml('select count(*) n from public.conta_traer_dar', false, true, '')))[1]::text::int end)::text
) t order by o, clave;

-- scripts/conta/produccion/cuentas/claude-project-thread-dj47ip.sql
--
-- PREV6 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda solo reemplaza una función de lectura: todo tiene que salir igual. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · aprobaciones del cobro anteriores al 31/12/2026' clave, count(*)::text valor from public.conta_cuota_aprobacion where aprobada_at < timestamptz '2026-12-31 00:00:00+01'
  union all select 2, 'tabla entera · personas que aprueban puestas antes del 31/12/2026', count(*)::text from public.conta_cobro_aprobador where puesto_at < timestamptz '2026-12-31 00:00:00+01'
  union all select 3, 'tabla entera · cuotas de Sumied creadas antes del 31/12/2026', count(*)::text from public.conta_linea where created_at < timestamptz '2026-12-31 00:00:00+01'
  union all select 4, 'tabla entera · cambios de cuotas y tarifas apuntados antes del 31/12/2026', count(*)::text from public.conta_gestoria_cambio where cuando < timestamptz '2026-12-31 00:00:00+01'
) t order by o, clave;

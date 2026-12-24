-- scripts/conta/produccion/cuentas/claude-project-thread-4ujgub.sql
--
-- NOT1 y MSN1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. No cambia ninguna fila: todo tiene que salir igual. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · tareas del CRM creadas antes del 23/12/2026' clave, count(*)::text valor from public.conta_crm_tarea where creado_at < timestamptz '2026-12-23 00:00:00+01'
  union all select 2, 'tabla entera · archivos del CRM creados antes del 23/12/2026', count(*)::text from public.conta_crm_archivo where creado_at < timestamptz '2026-12-23 00:00:00+01'
  union all select 3, 'tabla entera · notificaciones apuntadas antes del 23/12/2026', count(*)::text from public.conta_cyn_notificacion where creado_at < timestamptz '2026-12-23 00:00:00+01'
) t order by o, clave;

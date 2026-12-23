-- scripts/conta/produccion/cuentas/claude-project-thread-fpf90x.sql
--
-- EMB4 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. No cambia ninguna fila: todo tiene que salir igual. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · automatizaciones (todas y encendidas)' clave, count(*)::text || ' y ' || count(*) filter (where activa)::text valor from public.conta_crm_regla where creado_at < timestamptz '2026-12-23 00:00:00+01'
  union all select 2, 'tabla entera · plantillas de tarea', count(*)::text from public.conta_crm_tarea_plantilla where creado_at < timestamptz '2026-12-23 00:00:00+01'
  union all select 3, 'tabla entera · tareas del CRM creadas antes del 23/12/2026', count(*)::text from public.conta_crm_tarea where creado_at < timestamptz '2026-12-23 00:00:00+01'
) t order by o, clave;

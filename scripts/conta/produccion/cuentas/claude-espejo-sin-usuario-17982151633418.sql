-- scripts/conta/produccion/cuentas/claude-espejo-sin-usuario-17982151633418.sql
--
-- ESPJ3 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. No cambia ninguna fila: todo tiene que salir igual. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · tareas del CRM creadas antes del 25/12/2026' clave, count(*)::text valor from public.conta_crm_tarea where creado_at < timestamptz '2026-12-25 00:00:00+01'
  union all select 2, 'tabla entera · mensajes y líneas de antes del 25/12/2026', count(*)::text from public.conta_crm_comentario where creado_at < timestamptz '2026-12-25 00:00:00+01'
  union all select 3, 'tabla entera · tareas con la copia puesta antes del 25/12/2026 a las 15:00', count(*)::text from public.conta_crm_tarea_espejo where creado_at < timestamptz '2026-12-25 15:00:00+01'
) t order by o, clave;

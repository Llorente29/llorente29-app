-- scripts/conta/produccion/cuentas/claude-project-thread-yivowr.sql
--
-- DIR1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda no cambia ninguna fila (el Directorio lo recalcula después el motor del CRM):
-- todo tiene que salir igual. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · fichas creadas antes del 31/12/2026' clave, count(*)::text valor from public.party where created_at < timestamptz '2026-12-31 00:00:00+01'
  union all select 2, 'tabla entera · papeles de cliente creados antes del 31/12/2026', count(*)::text from public.party_role where role = 'customer' and created_at < timestamptz '2026-12-31 00:00:00+01'
  union all select 3, 'tabla entera · facturas emitidas creadas antes del 31/12/2026', count(*)::text from public.customer_invoice where created_at < timestamptz '2026-12-31 00:00:00+01'
  union all select 4, 'tabla entera · cuotas de Sumied creadas antes del 31/12/2026', count(*)::text from public.conta_linea where created_at < timestamptz '2026-12-31 00:00:00+01'
) t order by o, clave;

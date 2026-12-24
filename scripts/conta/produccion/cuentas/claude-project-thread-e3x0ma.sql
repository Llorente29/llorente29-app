-- scripts/conta/produccion/cuentas/claude-project-thread-e3x0ma.sql
--
-- REN3 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. No cambia ninguna fila: todo tiene que salir igual. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · declaraciones de renta' clave, count(*)::text valor from public.conta_renta_declaracion where creado_at < timestamptz '2026-12-24 00:00:00+01'
  union all select 2, 'tabla entera · datos de renta y su suma', count(*)::text || ' y ' || coalesce(sum(importe_cents), 0)::text from public.conta_renta_dato where creado_at < timestamptz '2026-12-24 00:00:00+01'
  union all select 3, 'tabla entera · fichas del CRM creadas antes del 23/12/2026', count(*)::text from public.conta_crm_registro where creado_at < timestamptz '2026-12-23 00:00:00+01'
  union all select 4, 'tabla entera · embudos del CRM creados antes del 23/12/2026', count(*)::text from public.conta_crm_embudo where creado_at < timestamptz '2026-12-23 00:00:00+01'
) t order by o, clave;

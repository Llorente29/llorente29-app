-- scripts/conta/produccion/cuentas/claude-project-thread-fpf90x.sql
--
-- EMB10 y EMB11 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. No cambia ninguna fila: todo tiene que salir igual. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · enlaces de pago (todos y pagados)' clave, count(*)::text || ' y ' || count(*) filter (where status = 'pagado')::text valor from public.conta_enlace_pago where created_at < timestamptz '2026-12-23 00:00:00+01'
  union all select 2, 'tabla entera · importe de los pagados', coalesce(sum(importe), 0)::text from public.conta_enlace_pago where status = 'pagado' and pagado_at < timestamptz '2026-12-23 00:00:00+01'
  union all select 3, 'tabla entera · fichas del CRM creadas antes del 23/12/2026', count(*)::text from public.conta_crm_registro where creado_at < timestamptz '2026-12-23 00:00:00+01'
) t order by o, clave;

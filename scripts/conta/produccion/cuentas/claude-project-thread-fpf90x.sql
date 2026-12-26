-- scripts/conta/produccion/cuentas/claude-project-thread-fpf90x.sql
--
-- CHW1 + CRMI1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. No cambia ninguna fila: todo tiene que salir igual. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · enlaces de pago (todos y pagados)' clave, count(*)::text || ' y ' || count(*) filter (where status = 'pagado')::text valor from public.conta_enlace_pago where created_at < timestamptz '2026-12-26 00:00:00+01'
  union all select 2, 'tabla entera · importe de los pagados', coalesce(sum(importe), 0)::text from public.conta_enlace_pago where status = 'pagado' and pagado_at < timestamptz '2026-12-26 00:00:00+01'
  union all select 3, 'tabla entera · fichas del CRM creadas antes del 26/12/2026', count(*)::text from public.conta_crm_registro where creado_at < timestamptz '2026-12-26 00:00:00+01'
  union all select 4, 'tabla entera · conversaciones anteriores al 26/12/2026, por canal', coalesce(string_agg(canal || ' ' || n, ', ' order by canal), 'ninguna') from (select canal, count(*) n from public.conta_crm_canal_conversacion where creado_at < timestamptz '2026-12-26 00:00:00+01' group by canal) x
) t order by o, clave;

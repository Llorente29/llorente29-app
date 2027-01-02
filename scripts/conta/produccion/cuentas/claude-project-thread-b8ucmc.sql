-- scripts/conta/produccion/cuentas/claude-project-thread-b8ucmc.sql
--
-- ENG1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda solo cambia dos funciones: todo esto tiene que salir igual.
-- Con corte fijo, el 02/01/2027 a las 06:00 UTC.
select clave, valor from (
  select 1 o, 'asientos' clave, count(*)::text valor from public.journal_entry where created_at < timestamptz '2027-01-02 06:00:00+00'
  union all select 2, 'facturas recibidas', count(*)::text || ' · ' || coalesce(sum(grand_total), 0)::text from public.supplier_invoice where created_at < timestamptz '2027-01-02 06:00:00+00' and status in ('aprobada', 'pagada')
) t order by o, clave;

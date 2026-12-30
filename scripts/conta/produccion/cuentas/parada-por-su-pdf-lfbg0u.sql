-- scripts/conta/produccion/cuentas/parada-por-su-pdf-lfbg0u.sql
--
-- La parada por no tener su PDF vuelve a la cola (20261230T1700) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Solo números (T11).
select clave, valor from (
  -- quieta: el catálogo; con la tanda pasa de 0 a 1
  select 1 o, 'conta_erp10_libro_pendientes suelta la parada por su PDF' clave, (position('No tiene su PDF en Sumied' in prosrc) > 0)::int::text valor from pg_proc where oid = 'public.conta_erp10_libro_pendientes(integer)'::regprocedure
  union all
  -- quieta: nueve números fijos; la tanda no las cambia ni las envía
  select 2, 'De la 690 a la 698 de Anny · cuántas · total · enviadas', (select count(*) || ' · ' || coalesce(sum(i.total), 0) || ' · ' || count(i.sent_at) from public.customer_invoice i
    where i.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and i.status = 'emitida' and i.series_code = '1' and i.fiscal_year = 2026 and i.number between 690 and 698)
) x order by o;

-- scripts/conta/produccion/cuentas/claude-project-thread-5ifkx2.sql
--
-- SAL3 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda no escribe en ninguna fila: todo tiene que salir igual. De TABLA ENTERA, con corte fijo de fecha.
-- Las cifras de los saldos, empresa a empresa, las compara la propia migración: con una sola diferencia, falla entera.
select clave, valor from (
  select 1 o, 'tabla entera · asientos con fecha hasta el 31/12/2025' clave, count(*)::text valor from public.journal_entry where entry_date < '2026-01-01'
  union all select 2, 'tabla entera · debe de esos asientos, en céntimos', (sum(l.debit) * 100)::bigint::text from public.journal_line l join public.journal_entry e on e.id = l.entry_id where e.entry_date < '2026-01-01'
  union all select 3, 'tabla entera · haber de esos asientos, en céntimos', (sum(l.credit) * 100)::bigint::text from public.journal_line l join public.journal_entry e on e.id = l.entry_id where e.entry_date < '2026-01-01'
  union all select 4, 'tabla entera · cierres de ejercicio', count(*)::text from public.fiscal_year_closing
) t order by o, clave;

-- scripts/conta/produccion/cuentas/frango-ventas-wloerj.sql
--
-- FRANGO 2026 · Las ventas de enero a junio sin registrar (2030) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo números (T11).
--   1 y 2. La venta que entra: cuántas y su total.   3 y 4. Lo ya apuntado de enero a septiembre en ventas y en IVA repercutido: no se mueve.
with a as (
  select j.id, j.entry_date, j.document_ref, c.code, l.debit, l.credit
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account c on c.id = l.company_account_id
   where j.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and j.status = 'validado' and j.entry_date between date '2026-01-01' and date '2026-10-01'
)
select clave, valor from (
  -- quieta: solo la crea esta tanda, con su número de documento
  select 1 as o, 'ventas de enero a junio sin registrar · cuántas' as clave, count(distinct id)::text as valor from a where document_ref = 'REVO-1S-2026'
  union all select 2, 'ventas de enero a junio sin registrar · base · IVA · total', coalesce(sum(credit) filter (where code like '705%'), 0) || ' · ' || coalesce(sum(credit) filter (where code like '477%'), 0) || ' · ' || coalesce(sum(debit), 0) from a where document_ref = 'REVO-1S-2026'
  -- quieta: trimestres presentados
  union all select 3, 'ventas ya apuntadas de enero a septiembre', coalesce(sum(credit - debit) filter (where code like '705%'), 0)::text from a where entry_date <= date '2026-09-30'
  union all select 4, 'IVA repercutido ya apuntado de enero a septiembre', coalesce(sum(credit - debit) filter (where code like '477%'), 0)::text from a where entry_date <= date '2026-09-30'
) z order by o;

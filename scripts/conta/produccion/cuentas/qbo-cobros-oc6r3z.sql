-- scripts/conta/produccion/cuentas/qbo-cobros-oc6r3z.sql
--
-- QBO · Lo que Cobros enseña pendiente y no se debe (1000) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números y códigos (T11: ni nombres ni NIF). De las traídas, hasta el 06/11/2026: la última de las medidas.
--   1. Lo que enseña pendiente: 984 facturas y 146.061,07 € → 1 y 112,11 €.
--   2. Las facturas traídas por año: con asiento y sueltas (275 menos; ninguna suelta).
--   3. Las marcadas «repetida en ERP10»: las 8 que ERP10 sí tiene dos veces.
--   4. El libro de emitidas y los asientos de esas fechas: no se mueven.
with i as (
  select i.*, c.pendiente from public.customer_invoice i join public.conta_factura_cobro c on c.invoice_id = i.id
   where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.origin = 'traida' and i.issue_date <= date '2026-11-06'
)
select clave, valor from (
  select 1 o, 'pendiente en Cobros de lo traído · facturas · importe' clave, count(*) || ' · ' || coalesce(sum(pendiente), 0) valor from i where total > 0 and pendiente >= 0.005
  union all
  select 2, 'facturas traídas ' || fiscal_year || ' · con asiento · sueltas', count(entry_id) || ' · ' || count(*) filter (where entry_id is null) from i group by fiscal_year
  union all
  select 3, 'marcadas «repetida en ERP10»', count(*)::text from i where import_repeated
  union all
  select 4, 'libro de emitidas · líneas · base · cuota', count(*) || ' · ' || coalesce(sum(v.tax_base), 0) || ' · ' || coalesce(sum(v.tax_amount), 0)
    from public.vat_book_entry v where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and v.book = 'issued' and v.voided_at is null and v.issue_date <= date '2026-10-31'
  union all
  select 5, 'asientos hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.entry_date <= date '2026-10-31'
) z order by o, clave;

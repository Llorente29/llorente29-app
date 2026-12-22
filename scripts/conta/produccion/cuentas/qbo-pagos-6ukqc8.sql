-- scripts/conta/produccion/cuentas/qbo-pagos-6ukqc8.sql
--
-- QBO · Lo que Pagos enseña por pagar y no se debe (1100) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números y códigos (T11: ni nombres ni NIF).
--   1. Lo que enseña por pagar de lo traído: 278 facturas y 284.848,89 € → 18 y 2.651,30 €.
--   2. Lo que enseña de lo hecho en Sumied: no se mueve.
--   3. Las recibidas traídas por estado: 260 pasan de «aprobada» a «pagada»; el total, igual.
--   4. El libro de recibidas y los asientos hasta el 31/10/2026: no se mueven.
with i as (
  select i.*, c.pendiente, c.estado from public.supplier_invoice i join public.conta_recibida_pago c on c.invoice_id = i.id where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
     and i.created_at < timestamptz '2026-12-22 19:00+00'   -- solo las de cuando se midió: las que entren después no cuentan
)
select clave, valor from (
  select 1 o, 'por pagar en Pagos de lo traído · facturas · importe' clave, count(*) || ' · ' || coalesce(sum(pendiente), 0) valor from i where source = 'traida' and status = 'aprobada' and pendiente >= 0.005
  union all
  select 2, 'por pagar en Pagos de lo hecho en Sumied · facturas · importe', count(*) || ' · ' || coalesce(sum(pendiente), 0) from i where source <> 'traida' and status = 'aprobada' and pendiente >= 0.005
  union all
  select 3, 'recibidas traídas · ' || status || ' · importe', count(*) || ' · ' || round(coalesce(sum(grand_total), 0), 2) from i where source = 'traida' group by status
  union all
  select 4, 'libro de recibidas · líneas · base · cuota', count(*) || ' · ' || coalesce(sum(v.tax_base), 0) || ' · ' || coalesce(sum(v.tax_amount), 0)
    from public.vat_book_entry v where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and v.book = 'received' and v.voided_at is null and v.issue_date <= date '2026-10-31' and v.created_at < timestamptz '2026-12-22 19:00+00'
  union all
  select 5, 'asientos hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.entry_date <= date '2026-10-31'
) z order by o, clave;

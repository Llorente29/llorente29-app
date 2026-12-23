-- scripts/conta/produccion/cuentas/qbo-drive-kk3jeb.sql
--
-- QBO · Los documentos de la carpeta de gastos (2000) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números y códigos (T11: ni nombres ni NIF).
--   1. Las recibidas de QBO por estado: 54 menos «en_revision», 23 más «aprobada» y 31 más «descartada».
--   2. Los asientos de compra desde el 01/11/2026 y lo que suman en proveedores: 23 y 3.600,83 € más.
--   3. Su IVA soportado: lo que se deduce de más en el 4T.
--   4. Los asientos hasta el 31/10/2026: no se mueven.
--   5. El interruptor de apuntar solo: QBO sigue sin tenerlo.
with j as (select * from public.journal_entry where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and status = 'validado')
select clave, valor from (
  select 1 o, 'recibidas de QBO · ' || status clave, count(*)::text valor from public.supplier_invoice where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' group by status
  union all
  select 2, 'asientos de compra desde el 01/11/2026 · en proveedores', count(distinct j.id) || ' · ' || coalesce(sum(l.credit - l.debit), 0)
    from j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id where j.source_type = 'supplier_invoice' and a.code ~ '^4[01]'
  union all
  select 3, 'su IVA soportado', coalesce(sum(l.debit - l.credit), 0)::text
    from j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id where j.source_type = 'supplier_invoice' and a.code ~ '^472'
  union all
  select 4, 'asientos hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0) from j join public.journal_line l on l.entry_id = j.id where j.entry_date <= date '2026-10-31'
  union all
  select 5, 'QBO con «apuntar solo»', count(*)::text from public.company_purchase_setting where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and post_safe_invoices
) z order by o, clave;

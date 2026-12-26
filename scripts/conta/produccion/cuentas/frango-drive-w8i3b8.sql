-- scripts/conta/produccion/cuentas/frango-drive-w8i3b8.sql
--
-- FRANGO 2026 · Facturas de Drive (2010) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo números (T11).
--   Las facturas desde el 01/10 de esos tres proveedores y su IVA; lo que se les debe y la caja, que no se mueven; y el efectivo que espera justificante.
with s as (
  -- quieta: los saldos de estas cuentas de Frango; solo los mueve un asiento nuevo suyo
  select a.code, l.debit - l.credit as x
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' join public.company_account a on a.id = l.company_account_id
   where j.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and a.code in ('40000001', '40000193', '41000015', '55500002', '57000000')
), f as (
  select i.grand_total, i.tax_total, i.status from public.supplier_invoice i
   where i.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and i.invoice_date >= date '2026-10-01'
     and i.supplier_id in ('1b9efc36-2c34-4582-ba92-25ee3eef55c6', '5bc492df-6cf2-4457-9b34-88e0fc27db2f', 'ac6ed8d2-eb4b-4532-b6e9-22e6e96563cc')
)
select clave, valor from (
  select '1' as o, 'facturas pagadas de esos proveedores' as clave, count(*)::text as valor from f where status = 'pagada'
  union all select '2', 'su total', coalesce(sum(grand_total), 0)::numeric(14,2)::text from f
  union all select '3', 'su IVA', coalesce(sum(tax_total), 0)::numeric(14,2)::text from f
  union all select '4', 'efectivo pendiente de justificar (55500002)', coalesce(sum(x), 0)::numeric(14,2)::text from s where code = '55500002'
  union all select '5', 'lo que se les debe', coalesce(sum(x), 0)::numeric(14,2)::text from s where code like '4%'
  union all select '6', 'caja (570)', coalesce(sum(x), 0)::numeric(14,2)::text from s where code = '57000000'
) z order by o;

-- scripts/conta/produccion/cuentas/frango-justeat-w8i3b8.sql
--
-- FRANGO 2026 · Just Eat de noviembre (2300) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo números (T11).
with s as (
  -- quieta: los saldos de estas cuentas de Frango; solo los mueve un asiento nuevo suyo
  select a.code, l.debit - l.credit as x
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' join public.company_account a on a.id = l.company_account_id
   where j.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and a.code in ('41000026', '43000004')
), f as (
  select i.grand_total, i.tax_total, i.status from public.supplier_invoice i
   where i.id in ('209c0849-0b0a-4149-8d59-74a2c4600131', '2055d45f-0e77-4739-a5d6-d45988d52a42')
)
select clave, valor from (
  select '1' as o, 'facturas pagadas' as clave, count(*)::text as valor from f where status = 'pagada'
  union all select '2', 'su total', coalesce(sum(grand_total), 0)::numeric(14,2)::text from f
  union all select '3', 'su IVA', coalesce(sum(tax_total), 0)::numeric(14,2)::text from f
  union all select '4', 'lo que debe Just Eat (43000004)', coalesce(sum(x), 0)::numeric(14,2)::text from s where code = '43000004'
  union all select '5', 'lo que se le debe (41000026)', coalesce(sum(x), 0)::numeric(14,2)::text from s where code = '41000026'
) z order by o;

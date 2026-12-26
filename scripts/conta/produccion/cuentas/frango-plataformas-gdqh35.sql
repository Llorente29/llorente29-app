-- scripts/conta/produccion/cuentas/frango-plataformas-gdqh35.sql
--
-- FRANGO 2026 · Plataformas y caja (0600) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo números (T11).
--   1 a 4. El saldo a 24/12 de los clientes de antes de octubre, las plataformas como clientes, las plataformas como proveedores y la caja (debe menos haber).
--   5. El efectivo que espera justificante.   6. Las comisiones desde el 01/10 sin compensar, de 26.   7. Los dos bancos: no se mueven.
with s as (
  -- quieta: los saldos de Frango hasta el 24/12; solo los mueve un asiento nuevo de esa empresa
  select a.code, sum(l.debit - l.credit) as x
    from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' join public.company_account a on a.id = l.company_account_id
   where j.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and j.entry_date between date '2026-01-01' and date '2026-12-24'
   group by a.code
), f as (
  -- quieta: facturas fijas, que solo cambian con esta tanda o si una persona las toca en su ficha
  select count(*) as n from (values ('I170326000511809'), ('I170326000527926'), ('I170326000561521'), ('I170326000599316'), ('I170326000637229'), ('593004'), ('605968'), ('616421'),
      ('INV-47795'), ('INV-49211'), ('INV-50180'), ('FP-2439037'), ('FP-2456416'), ('FP-2476546'), ('B88515200-2026-F1-2083708'), ('B88515200-2026-F1-2131374'), ('B88515200-2026-F1-2167292'),
      ('B88515200-2026-F1-2220069'), ('B88515200-2026-F1-2293669'), ('B88515200-2026-F1-2322784'), ('B88515200-2026-F1-2360036'), ('B88515200-2026-F1-2428481'), ('B88515200-2026-F1-2487397'),
      ('4133417'), ('4157077'), ('4178705')) v(numero)
   where exists (select 1 from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065')
     and not exists (select 1 from public.supplier_invoice i where i.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and i.invoice_number = v.numero and i.status = 'pagada')
)
select clave, valor from (
  select 1 as o, 'clientes de antes de octubre (43000000 y 43000099)' as clave, coalesce(sum(x) filter (where code in ('43000000', '43000099')), 0)::text as valor from s
  union all select 2, 'lo que deben las plataformas y los vales (43000002, 3, 4, 9, 11 y 14)', coalesce(sum(x) filter (where code in ('43000002', '43000003', '43000004', '43000009', '43000011', '43000014')), 0)::text from s
  union all select 3, 'lo que se debe a las plataformas y a Edenred', coalesce(sum(x) filter (where code in ('40000071', '40000096', '40000127', '40000143', '41000010', '41000026')), 0)::text from s
  union all select 4, 'caja (57000000)', coalesce(sum(x) filter (where code = '57000000'), 0)::text from s
  union all select 5, 'efectivo pendiente de justificar (55500002)', coalesce(sum(x) filter (where code = '55500002'), 0)::text from s
  union all select 6, 'comisiones desde el 01/10 sin compensar, de 26', n::text from f
  union all select 7, 'los dos bancos (57200001 y 57200002)', coalesce(sum(x) filter (where code in ('57200001', '57200002')), 0)::text from s
) z order by o;

-- scripts/conta/produccion/cuentas/qbo-solred-8ir6t0.sql
--
-- QBO · la factura de Solred de octubre y su anticipo (20261228T2200) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). En staging, que no tiene esa empresa, 0 antes y después.
--   1. La factura sin contabilizar o sin pagar: de 1 a 0.
--   2. Apuntes de 89,85 en la 40000031 desde el 24/10: de 0 a 2 (uno al debe y uno al haber).
--   3. El saldo de la 40000031: no se mueve.
with l as (
  -- quieta: la cuenta de un proveedor con una factura al mes; solo cambia con esta tanda o si una persona apunta en ella
  select l.debit, l.credit, j.entry_date from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and a.code = '40000031'
)
select clave, valor from (
  select 1 o, 'factura sin contabilizar o sin pagar' clave,
         (select count(*)::text from public.supplier_invoice where id = 'a67d96e3-5e52-426f-98ab-d580725ab0ed' and (journal_entry_id is null or payment_entry_id is null)) valor
  union all
  select 2, 'apuntes de 89,85 en la cuenta de Solred', (select count(*)::text from l where 89.85 in (debit, credit) and entry_date >= date '2026-10-24')
  union all
  select 3, 'saldo de la cuenta de Solred', (select coalesce(sum(debit - credit), 0)::text from l)
) z order by o, clave;

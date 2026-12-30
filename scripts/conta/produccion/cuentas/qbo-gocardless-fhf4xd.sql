-- scripts/conta/produccion/cuentas/qbo-gocardless-fhf4xd.sql
--
-- QBO · cerrar noviembre, GoCardless (20261230T0010) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). En staging, que no tiene la empresa, 0 antes y después.
--   1, 2, 3 y 4. El banco a 30/11 y a 31/10, lo que queda sin conciliar y lo traído de ERP10: no se mueven.
--   5. Las tres facturas de GoCardless sin contabilizar o sin pagar: de 3 a 0.
--   6. La cuenta de GoCardless (57200002) a 30/11, en céntimos: 87957 menos, las comisiones que ya había descontado.
--   7. Su subcuenta de proveedor (40000015): 0 antes y después.
--   8. Los suplidos sin cliente (55500000) a 30/11: 15213 menos.
select clave, valor from (
  -- quieta: el banco de QBO a 30/11 solo cambia con esta tanda
  select 1 o, 'banco de QBO a 30/11, en céntimos' clave, (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-11-30')::text valor
  union all
  -- quieta: los movimientos de noviembre ya están todos; solo cambian con esta tanda o si una persona los toca en Bancos
  select 2, 'movimientos de noviembre sin conciliar', (select count(*) from public.bank_movement b where b.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    and b.treasury_account_id = '0094f430-89a8-45b4-b115-bbae8f4cbda1' and b.op_date between date '2026-11-01' and date '2026-11-30' and b.status not in ('casado', 'ignorado'))::text
  union all
  -- quieta: octubre está cerrado
  select 3, 'banco de QBO a 31/10, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-10-31')::text
  union all
  select 4, 'lo traído de ERP10 hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date <= date '2026-10-31' and j.created_at < timestamptz '2026-12-23 13:00+00'
  union all
  -- quieta: estas facturas solo cambian con esta tanda
  select 5, 'GoCardless sin contabilizar o sin pagar', (select count(*) from public.supplier_invoice i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    and i.invoice_number in ('GCSAS0000944343Y', 'GCSAS0000964289Y', 'GCSAS0000984396Y') and i.status not in ('anulada', 'descartada') and (i.journal_entry_id is null or i.payment_entry_id is null or i.status <> 'pagada'))::text
  union all
  -- quieta: a 30/11 esta cuenta solo cambia con esta tanda
  select 6, 'cuenta de GoCardless a 30/11, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '57200002' and j.entry_date <= date '2026-11-30')::text
  union all
  -- quieta: su subcuenta solo cambia con esta tanda
  select 7, 'GoCardless como proveedor, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '40000015')::text
  union all
  -- quieta: a 30/11 esta cuenta solo cambia con esta tanda
  select 8, 'suplidos sin cliente a 30/11, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '55500000' and j.entry_date <= date '2026-11-30')::text
) z order by o, clave;

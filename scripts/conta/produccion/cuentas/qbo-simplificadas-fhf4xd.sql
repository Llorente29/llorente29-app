-- scripts/conta/produccion/cuentas/qbo-simplificadas-fhf4xd.sql
--
-- QBO · cerrar noviembre, las dos simplificadas y el abono (20261230T0005) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). En staging, que no tiene la empresa, 0 antes y después.
--   1, 2, 3 y 4. El banco a 30/11 y a 31/10, lo que queda sin conciliar y lo traído de ERP10: no se mueven.
--   5. Las simplificadas emitidas de 2026: de 4 a 6, y su total.   6. Los abonos en borrador de la 2026/1/2775: de 0 a 1.
--   7. La tarjeta (57200003) a 30/11, en céntimos: 193,60 menos sin explicar.   8. «Clientes varios» (43000504): 0 antes y después.
--   9. El ingreso de 193,60 del 26/11 sin factura, en céntimos: de 19360 a 0.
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
  -- quieta: la serie S solo la usa una persona, y a esta hora nadie emite
  select 5, 'simplificadas de 2026 · cuántas · céntimos', count(*) || ' · ' || coalesce(round(sum(i.total) * 100), 0)::bigint from public.customer_invoice i
   where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.series_code = 'S' and i.fiscal_year = 2026 and i.status = 'emitida'
  union all
  -- quieta: solo cambia con esta tanda
  select 6, 'abonos en borrador de la 2026/1/2775', (select count(*) from public.customer_invoice i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    and i.corrects_id = '32099d4c-8521-4963-9dbd-cd7f0ebeeb4a' and i.status = 'borrador')::text
  union all
  -- quieta: solo cambia con esta tanda
  select 7, 'tarjeta a 30/11, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '57200003' and j.entry_date <= date '2026-11-30')::text
  union all
  -- quieta: solo cambia con esta tanda
  select 8, 'Clientes varios, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '43000504')::text
  union all
  -- quieta: solo cambia con esta tanda
  select 9, 'ingreso de 193,60 sin factura, en céntimos', (select coalesce(sum(c.cent), 0) from public._conta_cobrado_sin_factura('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-20') c where c.clave = 'tpvdia:91912bd7-f579-4ed7-a9fe-868d92c057fe')::text
) z order by o, clave;

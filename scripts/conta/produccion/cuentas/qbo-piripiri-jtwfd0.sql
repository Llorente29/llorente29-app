-- scripts/conta/produccion/cuentas/qbo-piripiri-jtwfd0.sql
--
-- QBO · 21 cobros de GoCardless de diciembre con su factura (20261230T0915) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). En staging, que no tiene la empresa, 0 antes y después.
--   1. Las facturas 2988, 3138, 3139 y 3140 cobradas enteras: de 0 a 4.
--   2. Lo cobrado de esas cuatro, en céntimos: de 0 a 122110.
--   3 y 4. El banco a 24/12 (82.362,10) y a 30/11 (69.779,02): no se mueven.
--   5. Lo traído de ERP10 hasta el 31/10/2026: no se mueve.
select clave, valor from (
  -- quieta: esas cuatro facturas solo se cobran con esta tanda
  select 1 o, 'facturas 2988, 3138, 3139 y 3140 cobradas enteras' clave, (select count(*) from public.customer_invoice ci where ci.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and ci.number_text in ('2026/1/2988', '2026/1/3138', '2026/1/3139', '2026/1/3140')
    and ci.total = (select sum(p.amount) from public.customer_invoice_payment p where p.invoice_id = ci.id))::text valor
  union all
  -- quieta: esas cuatro facturas solo se cobran con esta tanda
  select 2, 'lo cobrado de esas cuatro facturas, en céntimos', (select coalesce(round(sum(p.amount) * 100), 0)::bigint from public.customer_invoice ci join public.customer_invoice_payment p on p.invoice_id = ci.id
    where ci.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and ci.number_text in ('2026/1/2988', '2026/1/3138', '2026/1/3139', '2026/1/3140'))::text
  union all
  -- quieta: el banco de QBO a 24/12 solo cambia con esta tanda
  select 3, 'banco de QBO a 24/12, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-12-24')::text
  union all
  -- quieta: noviembre está cerrado
  select 4, 'banco de QBO a 30/11, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-11-30')::text
  union all
  select 5, 'lo traído de ERP10 hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date <= date '2026-10-31' and j.created_at < timestamptz '2026-12-23 13:00+00'
) z order by o, clave;

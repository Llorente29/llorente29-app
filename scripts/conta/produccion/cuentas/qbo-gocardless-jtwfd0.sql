-- scripts/conta/produccion/cuentas/qbo-gocardless-jtwfd0.sql
--
-- QBO · cobros de GoCardless de diciembre sin factura (20261230T0815) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). En staging, que no tiene la empresa, 0 antes y después.
--   1. Los cuatro cobros sin apuntar: de 4 a 0.
--   2. Los cuatro, apuntados en la plataforma, en céntimos: de 0 a 115588.
--   3 y 4. El banco a 24/12 (82.362,10) y a 30/11 (69.779,02): no se mueven.
--   5. Lo traído de ERP10 hasta el 31/10/2026: no se mueve.
select clave, valor from (
  -- quieta: esos cuatro cobros solo cambian con esta tanda
  select 1 o, 'los cuatro cobros sin apuntar' clave, (select count(*) from public.conta_gc_asiento a where a.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and a.clase = 'cobro' and a.entry_id is null
    and a.gc_id in ('PM01Y0MYS592W16VFG5A4DXWFZQK', 'PM01Y2TNBS1EJVX9VFQ0DAFNMVRZ', 'PM01Y0N99RQ6BV1CFX8JJP4PHB3A', 'PM01Y0QHG6FZFGTMQBFAR6V09AH4'))::text valor
  union all
  -- quieta: esos cuatro cobros solo cambian con esta tanda
  select 2, 'los cuatro cobros apuntados, en céntimos', (select coalesce(round(sum(l.debit) * 100), 0)::bigint from public.conta_gc_asiento a join public.journal_entry j on j.id = a.entry_id and j.status = 'validado'
    join public.journal_line l on l.entry_id = j.id join public.company_account c on c.id = l.company_account_id and c.code = '57200002' where a.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and a.clase = 'cobro'
    and a.gc_id in ('PM01Y0MYS592W16VFG5A4DXWFZQK', 'PM01Y2TNBS1EJVX9VFQ0DAFNMVRZ', 'PM01Y0N99RQ6BV1CFX8JJP4PHB3A', 'PM01Y0QHG6FZFGTMQBFAR6V09AH4'))::text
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

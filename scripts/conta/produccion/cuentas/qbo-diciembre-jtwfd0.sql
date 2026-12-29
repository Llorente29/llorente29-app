-- scripts/conta/produccion/cuentas/qbo-diciembre-jtwfd0.sql
--
-- QBO · cerrar diciembre hasta el 24/12 (20261230T0130) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). En staging, que no tiene la empresa, 0 antes y después.
--   1. El banco a 24/12, en céntimos: de 8108572 a 8236210, que es lo que dice el extracto.
--   2. Movimientos del banco de diciembre, hasta el 24, sin conciliar: de 29 a 0.
--   3 y 4. El banco a 30/11 (69.779,02) y a 31/10 (62.156,96): no se mueven.
--   5. Lo traído de ERP10 hasta el 31/10/2026: no se mueve.
select clave, valor from (
  -- quieta: el banco de QBO a 24/12 solo cambia con esta tanda
  select 1 o, 'banco de QBO a 24/12, en céntimos' clave, (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-12-24')::text valor
  union all
  -- quieta: los movimientos hasta el 24/12 ya están todos; solo cambian con esta tanda o si una persona los toca en Bancos
  select 2, 'movimientos de diciembre sin conciliar, hasta el 24', (select count(*) from public.bank_movement b where b.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    and b.treasury_account_id = '0094f430-89a8-45b4-b115-bbae8f4cbda1' and b.op_date between date '2026-12-01' and date '2026-12-24' and b.status not in ('casado', 'ignorado'))::text
  union all
  -- quieta: noviembre está cerrado
  select 3, 'banco de QBO a 30/11, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-11-30')::text
  union all
  -- quieta: octubre está cerrado
  select 4, 'banco de QBO a 31/10, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-10-31')::text
  union all
  select 5, 'lo traído de ERP10 hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date <= date '2026-10-31' and j.created_at < timestamptz '2026-12-23 13:00+00'
) z order by o, clave;

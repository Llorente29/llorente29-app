-- scripts/conta/produccion/cuentas/qbo-octubre2-9lggu4.sql
--
-- QBO · cerrar octubre, segunda parte (20261229T2130 a 2200) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). En staging, que no tiene la empresa, 0 antes y después.
--   1. Cuentas 521 con suplidos abiertos: de 7 a 0.
--   2. La 438 y la 555 de la socia, en céntimos: suben 1.300,00 y bajan 27,27 (es decir, +127273).
--   4. El banco a 31/10: 62.156,96.
--   3. Lo traído de ERP10 hasta el 31/10/2026: no se mueve.
select clave, valor from (
  -- quieta: las 521 solo cambian con esta tanda, o si una persona apunta un suplido
  select 1 o, 'cuentas 521 de suplidos con saldo' clave, (select count(*) from (select l.company_account_id from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code like '521%'
    group by 1 having sum(l.debit - l.credit) <> 0) q)::text valor
  union all
  -- quieta: los anticipos de octubre que dicen «suplido» y siguen en la 438
  select 2, 'saldo de la 438 y de la 555 de la socia, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code in ('43800000', '55500023'))::text
  union all
  select 3, 'lo traído de ERP10 hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date <= date '2026-10-31' and j.created_at < timestamptz '2026-12-23 13:00+00'
  union all
  -- quieta: el banco de QBO a 31/10; solo cambia con esta tanda, de 5949080 a 6215696, que es lo que dice el banco
  select 4, 'banco de QBO a 31/10, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-10-31')::text
) z order by o, clave;

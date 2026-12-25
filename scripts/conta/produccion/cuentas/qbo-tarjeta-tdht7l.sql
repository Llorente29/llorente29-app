-- scripts/conta/produccion/cuentas/qbo-tarjeta-tdht7l.sql
--
-- QBO · la tarjeta de crédito, octubre y noviembre (20261225T1500) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). Dice lo que FALTA por hacer: después, 0 (y en staging, que no tiene esa empresa, 0 antes y después).
--   1. Los movimientos de los dos extractos sin cargar: de 14 a 0.
--   2. Los claros sin conciliar con un asiento validado: de 12 a 0.
--   3. El recibo que pagó el banco sin su contrapartida en la tarjeta (52010001): de 908,89 a 0.
--   4. Lo traído de ERP10 hasta el 31/10/2026: no se mueve.
with c as (select id from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
m as (
  -- quieta: los movimientos de dos extractos cerrados, que solo cambian con esta tanda o si una persona los toca en Bancos
  select count(*) cargados,
         count(*) filter (where b.amount not in (-50.00, -450.00) and exists (select 1 from public.bank_match x join public.journal_entry j on j.id = x.journal_entry_id and j.status = 'validado'
                                                                                 where x.movement_id = b.id and x.status = 'vivo')) conciliados
    from public.bank_movement b where b.treasury_account_id = 'd3d695e6-4fec-4ccf-a39a-92074c80ac23' and b.op_date between date '2026-09-22' and date '2026-12-01'
)
select clave, valor from (
  select 1 o, 'movimientos sin cargar, de 14' clave, (select (case when exists (select 1 from c) then 14 - m.cargados else 0 end)::text from m) valor
  union all
  select 2, 'claros sin conciliar, de 12', (select (case when exists (select 1 from c) then 12 - m.conciliados else 0 end)::text from m)
  union all
  -- quieta: la deuda de la tarjeta hasta el recibo de noviembre
  select 3, 'recibo pagado sin su contrapartida', coalesce(sum(l.debit - l.credit), 0)::numeric(14,2)::text
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and a.code = '52010001' and j.entry_date <= date '2026-12-01'
  union all
  select 4, 'lo traído de ERP10 hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date <= date '2026-10-31' and j.created_at < timestamptz '2026-12-23 13:00+00'
) z order by o, clave;

-- scripts/conta/produccion/cuentas/frango-bloque1-jqgk4a.sql
--
-- FRANGO 2026 · Bloque 1 (2340 y 2350) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo números (T11).
-- Dice lo que FALTA por corregir: después, 0 (y en staging, que no tiene la empresa, 0 antes y después).
--   1. La tarjeta de octubre que sigue en la 57200003 (2340).      2. Los traspasos propios sin corregir (2340).
--   3. El ajuste 4/2 sin anular (2340).                            4 y 5. Los cobros y los pagos de la otra sociedad sin sacar (2350).
--   6. Su gasto sin sacar (2350).                                  7. Lo traído de ERP10 en 2026: no se mueve.
with l as (
  -- quieta: los apuntes validados de una empresa; lo de antes de octubre solo cambia con esta tanda
  select j.id, j.entry_date dia, j.source_type tipo, j.series, j.number, j.concept asiento, a.code, l.debit, l.credit, l.concept,
         exists (select 1 from public.journal_line x join public.company_account xa on xa.id = x.company_account_id where x.entry_id = j.id and xa.code = '57200003') banco
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
   where j.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and j.status = 'validado' and j.entry_date between date '2026-01-01' and date '2026-10-31'
)
select clave, valor from (
  select 1 o, 'tarjeta de octubre en el banco de la otra sociedad' clave,
         (coalesce(sum(debit) filter (where tipo = 'sales_day_payment'), 0) - coalesce(sum(credit) filter (where tipo = 'manual'), 0))::numeric(14,2)::text valor
    from l where code = '57200003' and dia >= date '2026-10-01'
  union all
  select 2, 'traspasos propios sin corregir',
         (coalesce(sum(credit) filter (where tipo = 'migrated' and series = 3 and ((code in ('43000000', '55500001') and concept ilike 'Abono transferencia de frango takeaway%') or (code = '55200001' and number = 2836))), 0)
          + coalesce(sum(debit) filter (where tipo = 'migrated' and series = 3 and number = 2837 and code = '55100000'), 0)
          - coalesce(sum(credit) filter (where tipo = 'manual' and code = '55100000' and (asiento like 'Traspaso entre cuentas propias (3/%' or asiento like 'Traspaso y préstamo del 08/09%')), 0))::numeric(14,2)::text
    from l
  union all
  select 3, 'ajuste 4/2 sin anular',
         (coalesce(sum(debit) filter (where tipo = 'migrated' and series = 4 and number = 2), 0) - coalesce(sum(credit) filter (where tipo = 'manual' and asiento like 'Anula el ajuste 4/2%'), 0))::numeric(14,2)::text
    from l where code = '43000000' and dia = date '2026-03-31'
  union all
  select 4, 'cobros de la otra sociedad sin sacar', (coalesce(sum(debit) filter (where tipo = 'migrated'), 0) - coalesce(sum(credit) filter (where tipo = 'manual'), 0))::numeric(14,2)::text
    from l where code = '57200003' and dia <= date '2026-09-30'
  union all
  select 5, 'pagos de la otra sociedad sin sacar', (coalesce(sum(credit) filter (where tipo = 'migrated'), 0) - coalesce(sum(debit) filter (where tipo = 'manual'), 0))::numeric(14,2)::text
    from l where code = '57200003' and dia <= date '2026-09-30'
  union all
  select 6, 'gasto de la otra sociedad sin sacar',
         (coalesce(sum(debit - credit) filter (where tipo = 'migrated' and banco), 0) - coalesce(sum(credit - debit) filter (where tipo = 'manual' and asiento = 'Gasto de otra sociedad, enero a septiembre'), 0))::numeric(14,2)::text
    from l where code like '6%'
  union all
  select 7, 'lo traído de ERP10 en 2026 · cuántos · debe', count(distinct id) || ' · ' || coalesce(sum(debit), 0) from l where tipo = 'migrated'
) z order by o;

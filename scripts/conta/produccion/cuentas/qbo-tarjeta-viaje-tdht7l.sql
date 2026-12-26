-- scripts/conta/produccion/cuentas/qbo-tarjeta-viaje-tdht7l.sql
--
-- QBO · el cargo de viajes de la tarjeta (20261225T1605) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). En staging, que no tiene esa empresa, 0 antes y después.
--   1. El movimiento de 450,00 sin conciliar con un asiento validado: de 1 a 0.
--   2. Los movimientos de los dos extractos: no se mueven.
with m as (
  -- quieta: dos extractos cerrados, que solo cambian con esta tanda o si una persona los toca en Bancos
  select b.amount, exists (select 1 from public.bank_match x join public.journal_entry j on j.id = x.journal_entry_id and j.status = 'validado'
                            where x.movement_id = b.id and x.status = 'vivo') conciliado
    from public.bank_movement b where b.treasury_account_id = 'd3d695e6-4fec-4ccf-a39a-92074c80ac23' and b.op_date between date '2026-09-22' and date '2026-12-01'
)
select clave, valor from (
  select 1 o, 'cargo de viajes sin conciliar' clave, (select count(*) filter (where amount = -450.00 and not conciliado)::text from m) valor
  union all
  select 2, 'movimientos de la tarjeta · cuántos · suma', (select count(*) || ' · ' || coalesce(sum(amount), 0) from m)
) z order by o, clave;

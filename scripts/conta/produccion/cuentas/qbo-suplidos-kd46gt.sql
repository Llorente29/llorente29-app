-- scripts/conta/produccion/cuentas/qbo-suplidos-kd46gt.sql
--
-- QBO · suplidos claros del 4T (20261225T1610) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). Dice lo que FALTA por hacer: después, 0 (y en staging, que no los tiene, 0 antes y después).
--   1. Movimientos sin conciliar con un asiento validado: de 4 a 0.
--   2. Papeles de suplidos por revisar: de 7 a 0.
--   3. Suplidos que no dicen qué documento tienen: de 16 a 0.
--   4. Lo traído de ERP10 hasta el 31/10/2026: no se mueve.
with m as (
  -- quieta: 16 movimientos fijos, que solo cambian con esta tanda o si una persona los toca en Bancos
  select b.id from public.bank_movement b where b.id = any(array[
    'dea90d61-9908-41ff-9d2b-d3c6ce90bb18', 'feada0e3-1e05-4a35-a503-10af628ecadc', '286936c6-3b65-455f-97f4-530f3515029f', 'fac63594-c055-486d-b4a4-659f92d497c5',
    'dbbf9073-d11d-43a7-84a6-76caf5a83c43', 'a2a5c5b0-abc8-44b1-8661-c4c8a90a5437', '31d49ee8-c1d4-4659-84ef-42ad28de9f42', '1a31b4f1-48ca-4c94-aeb8-ce0345a2443d',
    '93c710cd-79ed-4390-9411-8b41588d80b8', '41ea9968-bd3e-4bf1-bb09-50be7a2fd4a3', 'f3c18b9b-1c25-40c6-8a1b-581173590712', '0cb54d71-5b70-4f93-b31d-3d78410cddbd',
    '214044e0-5efa-4317-bd61-9950bec78bbb', 'd003eba5-0bb4-419b-9f2b-31842e77c7a2', 'e36380be-4204-4b15-a5ab-1561fde7da6a', 'c843810b-3d73-4164-a11f-29b6cc37883d'
  ]::uuid[])
)
select clave, valor from (
  select 1 o, 'movimientos sin conciliar, de 4' clave, (select count(*) from m where not exists (
    select 1 from public.bank_match x join public.journal_entry j on j.id = x.journal_entry_id and j.status = 'validado' where x.movement_id = m.id and x.status = 'vivo'))::text valor
  union all
  -- quieta: 7 papeles fijos, que solo cambian con esta tanda o si una persona los toca
  select 2, 'papeles de suplidos por revisar, de 7', (select count(*) from public.supplier_invoice i where i.status = 'en_revision' and i.id = any(array[
    '6eb152a4-9c79-4fe2-b84a-91a2388b561f', '2c1bb9fb-d20e-44ab-bcaa-3277cca5c7ca', '87cf0043-f166-45ed-9b17-aa65e91df39a', '50ff5bb4-ecc1-4935-a3ad-e3efc16d1eba',
    '64537513-7647-40a3-beb7-a8f0486a045c', '3f25f6fa-de2c-42aa-88bc-429fca9ed3d3', '2386e7c1-e77d-4dda-a197-31b5d03d968b']::uuid[]))::text
  union all
  -- quieta: 16 movimientos fijos, que solo cambian con esta tanda o si una persona los toca en Bancos
  select 3, 'suplidos que no dicen su documento, de 16', (select count(*) from m where not exists (select 1 from public.conta_justificante_revision x where x.movement_id = m.id))::text
  union all
  select 4, 'lo traído de ERP10 hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date <= date '2026-10-31' and j.created_at < timestamptz '2026-12-23 13:00+00'
) z order by o, clave;

-- scripts/conta/produccion/cuentas/qbo-claros-o8phjc.sql
--
-- QBO · 28 movimientos claros del 4T (20261228T2130) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). Dice lo que FALTA por hacer: después, 0 (y en staging, que no los tiene, 0 antes y después).
--   1. Movimientos sin conciliar con un asiento validado ni apartar: de 20 a 0 (los otros 8 ya estaban conciliados).
--   2. Facturas por pagar y tiques por apartar: de 11 a 0.
--   3. Movimientos que no dicen qué documento tienen: de 22 a 0.
--   4. El asiento 4/658, que repite un ingreso de 1.000,00: de 1 a 0.
--   5. Lo traído de ERP10 hasta el 31/10/2026: no se mueve.
select clave, valor from (
  -- quieta: 28 movimientos fijos, que solo cambian con esta tanda o si una persona los toca en Bancos
  select 1 o, 'movimientos sin cerrar, de 28' clave, (select count(*) from public.bank_movement b where b.status <> 'ignorado' and b.id = any(array[
    'b84ed489-9125-49f4-8c24-3296c167d7d0', '81953af2-0ed5-4558-a585-07466e1510c5', '9a4ef62d-1598-41fd-a554-a1f6be2e2d11', '4ccc615b-d3a1-4517-bc1d-5e7b4bef019a',
    'dada9dd1-cef1-4900-a3b8-2a139c610e01', '369c58ec-089c-4bb2-a03d-ac7faca84d08', 'b1f76026-7dff-47cc-aebe-90e5856b8dbd', 'c7a6d91c-1744-4e73-a6e2-5fc728a923f6',
    'd073a888-d55f-4e81-ac50-ecb3f29acb9a', '2110cf9d-bfa4-4dc1-91c3-07d67c9f6095', 'e5097031-3c16-4691-a229-1b76c9fdbcc0', 'f7982fd6-4c90-4dd3-9fec-aed7bc454bbd',
    '675c0f2e-4e97-4211-940f-fa6aec9f6453', '65057e8f-1abc-4219-bfc0-bd57696a7e0a', '02f458c4-f61a-40c2-99a2-6b255ff5c96e', '26b4f1a8-3839-4765-b66f-d6f7d9cadd3d',
    '1de7f447-a2ba-4a0c-8766-deeb655ed1d8', '4349b778-33ab-4e25-a16a-36a1c23b4518', 'e526d93b-878d-4313-a0a9-1c61da47e41d', 'b951f30d-dbd1-40d1-8b5e-df603b8cc6a8',
    '9512114b-d439-4da9-8c9c-15bb34539a43', '824c7319-9f1e-4591-a7a7-ed74e5aed71d', '7f1c687d-0c9c-40b2-83e3-2d6f2df17566', '5a15c0cf-96e9-47d6-8efe-12ee11221391',
    '098b47e1-0a5e-40a7-abf0-763e9676d2e1', '725ac186-7398-493c-b328-b2e64156dd49', 'e20b930b-0f39-46b6-82e7-33f90322111d', '51d577ee-1f8f-49df-b855-e796322fd7ac']::uuid[])
    and not exists (select 1 from public.bank_match x join public.journal_entry j on j.id = x.journal_entry_id and j.status = 'validado' where x.movement_id = b.id and x.status = 'vivo'))::text valor
  union all
  -- quieta: 11 facturas fijas, que solo cambian con esta tanda o si una persona las toca
  select 2, 'facturas por pagar o tiques por apartar, de 11', (select count(*) from public.supplier_invoice i where i.status not in ('pagada', 'descartada') and i.id = any(array[
    'c576480d-64cb-45c5-82dc-89df89b949f0', 'b7d2ac55-1b30-4ac1-86f6-3a7f1cb64d37', 'c9c47346-b900-429c-814a-3130ef3e72cd', '047151e1-197a-4718-8a77-9d65fa192bed',
    '6e8b733a-f629-4eb6-ac27-7a07fe0ce01d', '6951ce10-d586-4011-8434-7dfac910d0c1', 'b1ce24b4-722b-4620-bed3-25ecaa61165a', '3538c391-5d9e-4cbe-a174-733d0b6c5560',
    '98ee6e43-5910-4be8-852c-ebec0f894a98', '7d02948f-0942-4d78-8fdc-8d11692e26b4', 'b07ce724-2542-4c76-9a81-c75181cece92']::uuid[]))::text
  union all
  -- quieta: 22 movimientos fijos, que solo cambian con esta tanda o si una persona los toca en Bancos
  select 3, 'movimientos que no dicen su documento, de 22', (select count(*) from public.bank_movement b where b.id = any(array[
    '81953af2-0ed5-4558-a585-07466e1510c5', '9a4ef62d-1598-41fd-a554-a1f6be2e2d11', 'c7a6d91c-1744-4e73-a6e2-5fc728a923f6', 'd073a888-d55f-4e81-ac50-ecb3f29acb9a',
    '2110cf9d-bfa4-4dc1-91c3-07d67c9f6095', 'e5097031-3c16-4691-a229-1b76c9fdbcc0', 'f7982fd6-4c90-4dd3-9fec-aed7bc454bbd', '675c0f2e-4e97-4211-940f-fa6aec9f6453',
    '65057e8f-1abc-4219-bfc0-bd57696a7e0a', '02f458c4-f61a-40c2-99a2-6b255ff5c96e', '26b4f1a8-3839-4765-b66f-d6f7d9cadd3d', '1de7f447-a2ba-4a0c-8766-deeb655ed1d8',
    'e526d93b-878d-4313-a0a9-1c61da47e41d', 'b951f30d-dbd1-40d1-8b5e-df603b8cc6a8', '9512114b-d439-4da9-8c9c-15bb34539a43', '824c7319-9f1e-4591-a7a7-ed74e5aed71d',
    '7f1c687d-0c9c-40b2-83e3-2d6f2df17566', '5a15c0cf-96e9-47d6-8efe-12ee11221391', '098b47e1-0a5e-40a7-abf0-763e9676d2e1', '725ac186-7398-493c-b328-b2e64156dd49',
    'e20b930b-0f39-46b6-82e7-33f90322111d', '51d577ee-1f8f-49df-b855-e796322fd7ac']::uuid[])
    and not exists (select 1 from public.conta_justificante_revision x where x.movement_id = b.id))::text
  union all
  -- quieta: un asiento fijo, que solo cambia con esta tanda
  select 4, 'ingreso de 1.000,00 apuntado dos veces', (select count(*) from public.journal_entry j where j.id = 'd7ba631a-7eb8-4d73-b226-680af2fc085b' and j.status = 'validado')::text
  union all
  select 5, 'lo traído de ERP10 hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date <= date '2026-10-31' and j.created_at < timestamptz '2026-12-23 13:00+00'
) z order by o, clave;

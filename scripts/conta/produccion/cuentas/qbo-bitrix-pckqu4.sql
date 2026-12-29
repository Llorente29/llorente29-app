-- scripts/conta/produccion/cuentas/qbo-bitrix-pckqu4.sql
--
-- QBO · documentos de Bitrix y Drive (20261229T2000) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). Dice lo que FALTA por hacer: después, 0 (y en staging, que no los tiene, 0 antes y después).
--   1. Movimientos que se cierran con su documento y aún no lo tienen: de 7 a 0 (el octavo cambia el suyo por el bueno).
--   2. La factura C26/1675 sin pagar: de 1 a 0.
--   3. Compras pequeñas sin cerrar: de 14 a 0.
--   4. Lo traído de ERP10 hasta el 31/10/2026: no se mueve.
select clave, valor from (
  -- quieta: 8 movimientos fijos, que solo cambian con esta tanda o si una persona los toca en Bancos
  select 1 o, 'movimientos sin su documento, de 8' clave, (select count(*) from public.bank_movement b where b.id = any(array[
    'c4123fc1-dea6-40c3-9db2-38bd4463e31d', '2ed3cb9f-511c-4183-acc3-8c800dfd6126', 'dea90d61-9908-41ff-9d2b-d3c6ce90bb18', 'd8b453fe-6886-43bc-b9c7-fa380f683d69',
    '05ccc06d-5055-4bf2-a356-3131851189cd', '26b4f1a8-3839-4765-b66f-d6f7d9cadd3d', 'a66e34a9-bec6-4c02-9000-a925b5d2ccbc', 'f0b1388e-cb8a-479e-bf8c-345eba7e790f']::uuid[])
    and not exists (select 1 from public.conta_justificante_revision x where x.movement_id = b.id and x.estado = 'con_documento'))::text valor
  union all
  -- quieta: una factura fija, que solo cambia con esta tanda o si una persona la toca
  select 2, 'factura C26/1675 sin pagar', (select count(*) from public.supplier_invoice i where i.id = 'bd5253da-e060-47dd-afb9-8883260fbefe' and i.status <> 'pagada')::text
  union all
  -- quieta: 14 movimientos fijos, que solo cambian con esta tanda o si una persona los toca en Bancos
  select 3, 'compras pequeñas sin cerrar, de 14', (select count(*) from public.bank_movement b where b.id = any(array[
    'bbeeccbe-37b4-4c29-af26-4e23cbbb04af', '2fbd9255-42c9-46e3-982c-6bb7cc582aa8', '1634abc3-c86b-4d94-9122-0e57d5b3ec95', '8f34acd0-679f-4984-9a22-1412b13f9088',
    'ad3dd67f-3121-4fb8-802d-46fcf65692f7', '7929c240-4e34-42b2-a044-846ae86a14a6', '4ee39fc6-79ae-4b2c-9954-611addaa5e8b', 'b7a818a4-378e-4a49-9d3d-dd279a317e4b',
    'e161e1a0-9b2c-4b12-a5bc-39b6773fe906', '601855e5-cb48-45a1-a768-f5fe2b36f89a', 'a0cd2385-0f32-4644-812f-42973b439f22', 'b7fd8fcc-a0ff-4bff-a8d0-9a81ef3a19fc',
    'a8877b74-c92c-4efa-874f-f8fe2d23ae54', '29ff7cc5-26ff-43a8-a652-fa543b8c47b4']::uuid[])
    and not exists (select 1 from public.conta_justificante_revision x where x.movement_id = b.id and x.estado in ('no_lleva', 'con_documento')))::text
  union all
  select 4, 'lo traído de ERP10 hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date <= date '2026-10-31' and j.created_at < timestamptz '2026-12-23 13:00+00'
) z order by o, clave;

-- scripts/conta/produccion/cuentas/qbo-bitrix-pckqu4.sql
--
-- QBO · documentos de Bitrix y Drive (20261229T2000) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). Dice lo que FALTA por hacer: después, 0 (y en staging, que no los tiene, 0 antes y después).
--   1. Movimientos que se cierran con su documento y aún no lo tienen: de 5 a 0.
--   2. La factura C26/1675 sin pagar: de 1 a 0.
--   3. Lo traído de ERP10 hasta el 31/10/2026: no se mueve.
select clave, valor from (
  -- quieta: 5 movimientos fijos, que solo cambian con esta tanda o si una persona los toca en Bancos
  select 1 o, 'movimientos sin su documento, de 5' clave, (select count(*) from public.bank_movement b where b.id = any(array[
    'c4123fc1-dea6-40c3-9db2-38bd4463e31d', '2ed3cb9f-511c-4183-acc3-8c800dfd6126', 'dea90d61-9908-41ff-9d2b-d3c6ce90bb18', 'd8b453fe-6886-43bc-b9c7-fa380f683d69',
    '05ccc06d-5055-4bf2-a356-3131851189cd']::uuid[])
    and not exists (select 1 from public.conta_justificante_revision x where x.movement_id = b.id and x.estado = 'con_documento'))::text valor
  union all
  -- quieta: una factura fija, que solo cambia con esta tanda o si una persona la toca
  select 2, 'factura C26/1675 sin pagar', (select count(*) from public.supplier_invoice i where i.id = 'bd5253da-e060-47dd-afb9-8883260fbefe' and i.status <> 'pagada')::text
  union all
  select 3, 'lo traído de ERP10 hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date <= date '2026-10-31' and j.created_at < timestamptz '2026-12-23 13:00+00'
) z order by o, clave;

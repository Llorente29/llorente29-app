-- scripts/conta/produccion/cuentas/qbo-repetidas-o8phjc.sql
--
-- QBO · compras de octubre repetidas (20261229T0300) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). Dice lo que FALTA por hacer: después, 0 (y en staging, que no los tiene, 0 antes y después).
--   1. Asientos que ERP10 ya no tiene y Sumied sí: de 8 a 0.
--   2. Facturas que se quedan, sin pagar: de 3 a 0.
--   3. Movimientos cuyo documento dice todavía que está dos veces: de 3 a 0.
--   4. Lo traído de ERP10 de antes de octubre: no se mueve. (Que ninguna otra cuenta cambie lo comprueba la propia tanda.)
select clave, valor from (
  -- quieta: 8 asientos fijos de octubre, que solo cambian con esta tanda
  select 1 o, 'asientos que ERP10 ya no tiene, de 8' clave, (select count(*) from public.journal_entry j where j.id = any(array[
    '0948f35a-18ad-48fa-93cc-5cf76c466e4c', 'ff2b45bf-dac5-4fb7-bc31-8283d027658f', '4dfb519d-64e7-45ee-80c8-554db36d2ab3', '7b7a4a1d-f117-4664-b90d-3982afb07fd2',
    'a64e281b-e713-4352-b95c-a69723e7f11b', '7aba5e3f-7900-4e7d-818c-d1f3538b59cc', 'dca224ee-b3c9-492a-96ff-c1fa25f5933e', '3236ba29-397c-4943-8a77-064cddf52336']::uuid[]))::text valor
  union all
  -- quieta: 3 facturas fijas, que solo cambian con esta tanda o si una persona las paga
  select 2, 'facturas que se quedan, sin pagar, de 3', (select count(*) from public.supplier_invoice i where i.status <> 'pagada' and i.id = any(array[
    '62a2f934-7acf-4698-acc8-d00c7bdbd9b7', 'a45ad78d-2aff-453e-a9a3-e5ebe69a13de', '99d8a109-1443-44b5-93f5-0cdb5458068e']::uuid[]))::text
  union all
  -- quieta: 3 movimientos fijos, que solo cambian con esta tanda o si una persona los toca en Bancos
  select 3, 'movimientos cuyo documento dice que está dos veces, de 3', (select count(*) from public.conta_justificante_revision x where x.documento like '%dos veces%' and x.movement_id = any(array[
    'e5097031-3c16-4691-a229-1b76c9fdbcc0', 'f7982fd6-4c90-4dd3-9fec-aed7bc454bbd', '675c0f2e-4e97-4211-940f-fa6aec9f6453']::uuid[]))::text
  union all
  -- quieta: lo traído de ERP10 con fecha anterior al 01/10/2026, que no se toca
  select 4, 'lo traído de ERP10 hasta el 30/09/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date < date '2026-10-01' and j.created_at < timestamptz '2026-12-23 13:00+00'
) z order by o, clave;

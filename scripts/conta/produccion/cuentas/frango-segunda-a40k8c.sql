-- scripts/conta/produccion/cuentas/frango-segunda-a40k8c.sql
--
-- Frango · La segunda tanda de facturas de 2026 (0230) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). Las medidas dicen lo que FALTA por hacer y nada más: después de la tanda, 0 en todas (y en staging, que no
-- tiene la empresa, 0 antes y después). Lo que entre mientras no las mueve.
--   1. Del renting de 2026 en gastos excepcionales, los meses sin su asiento a arrendamientos: de 7 a 0.
--   2. De las repetidas y las ventas puestas como compra, las que siguen sin anular: de 6 a 0.
--   3. De las siete ventas a la plataforma, las que no están en el libro de emitidas: de 7 a 0.
--   4. De las seis de Reino Unido, la reparación y las dos comisiones, las que no están aprobadas con su asiento validado: de 9 a 0.
--   5. Lo de antes del 01/10/2026 que no es de esta tanda: no se mueve.
with e as (
  select id from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065'
), a as (
  -- quieta: lo hecho a mano en esta empresa; las medidas solo buscan las cuentas, los importes y los números de esta tanda
  select j.id, j.entry_date, j.document_ref doc, c.code, l.debit, l.credit
    from e join public.journal_entry j on j.company_id = e.id and j.status = 'validado' and j.voided_at is null and j.source_type = 'manual'
    join public.journal_line l on l.entry_id = j.id join public.company_account c on c.id = l.company_account_id
), renting as (
  select x.fecha from e cross join (values (date '2026-01-01'), ('2026-03-01'), ('2026-04-01'), ('2026-05-01'), ('2026-06-01'), ('2026-07-01'), ('2026-08-01')) x(fecha)
   where not exists (select 1 from a where a.entry_date = x.fecha and a.code = '67800000' and a.credit = 367.65)
), anular as (
  select x.cuenta from e cross join (values ('40000091', 119.00), ('40000163', 1009.58), ('40000163', 977.60), ('40000163', 901.68), ('41000010', 94.82), ('41000010', 9.22)) x(cuenta, total)
   where not exists (select 1 from a where a.entry_date = date '2026-10-01' and a.code = x.cuenta and a.debit = x.total)
), papeles as (
  -- quieta: 16 facturas fijas, que solo cambian con esta tanda o si una persona las toca en su ficha
  select i.id, i.invoice_number, i.grand_total, i.status, i.id = any(array['f3b25a65-7ccb-4f11-b139-43ef5f4f9e98', '50127682-cd0d-46bd-89ed-22cf9320d345', '7845d2d9-1dc8-4582-ad4c-8a700e2bb1f7',
           '982b3c11-0d80-4eae-b394-2d7b2fd333e5', 'fd2003ad-88c0-482e-b4ac-a88afd30dcc0', '1ec8dd91-4a4a-46ea-85b1-06d33f319ebe', '762892c8-9a99-4c03-9f43-603cf3f76bf1', '5c9a32db-0c00-476c-a25a-8e39e1200271', '4c18ca0d-43f1-4cb6-a28d-56a212078ea5']::uuid[]) es_compra
    from public.supplier_invoice i where i.id = any(array['f3b25a65-7ccb-4f11-b139-43ef5f4f9e98', '50127682-cd0d-46bd-89ed-22cf9320d345', '7845d2d9-1dc8-4582-ad4c-8a700e2bb1f7',
           '982b3c11-0d80-4eae-b394-2d7b2fd333e5', 'fd2003ad-88c0-482e-b4ac-a88afd30dcc0', '1ec8dd91-4a4a-46ea-85b1-06d33f319ebe', '762892c8-9a99-4c03-9f43-603cf3f76bf1', '5c9a32db-0c00-476c-a25a-8e39e1200271', '4c18ca0d-43f1-4cb6-a28d-56a212078ea5',
           'b34a713b-8e64-4862-8502-79bc19b9a770', 'f5a246c2-2bab-4f9c-a727-1939fa7de9cc', 'c3c7d347-96be-4f37-9fab-76c4fc8ad7e9', '34ed3a05-58c1-4e94-bd28-e578c8ae99bb',
           '6d549cb6-bdeb-406d-9d52-1e7bcae852de', '1cff48d5-5ca0-4467-88a6-25267e1c48df', '065ab206-e597-4453-a6ca-4ee10200fcf3']::uuid[])
)
select clave, valor from (
  select 1 o, 'meses de renting en gastos excepcionales, de 7' clave, count(*)::text valor from renting
  union all
  select 2, 'compras de más sin anular, de 6', count(*)::text from anular
  union all
  select 3, 'ventas a la plataforma sin apuntar, de 7', count(*)::text from papeles p
   where not p.es_compra and not (p.status = 'descartada' and exists (select 1 from a where a.doc = p.invoice_number and a.code = '43000003' and a.debit = p.grand_total))
  union all
  -- quieta: los asientos de nueve facturas fijas, que solo hace esta tanda
  select 4, 'compras sin contabilizar, de 9', count(*)::text from papeles p
   where p.es_compra and not (p.status = 'aprobada' and exists (select 1 from public.journal_entry j where j.source_type = 'supplier_invoice' and j.source_id = p.id and j.status = 'validado'))
  union all
  select 5, 'asientos de Frango de antes del 01/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and j.status = 'validado' and j.entry_date < date '2026-10-01' and j.source_type = 'migrated'
  union all
  -- quieta: la salida de una sola empresa, que solo cambia con esta tanda o si una persona la enciende en Ajustes
  select 6, 'salida de Frango a ERP10', (case when z.encendida then 'encendida' else 'apagada' end) || ' · ' || coalesce(z.codigo_erp10, 'sin código') || ' · desde ' || z.desde
    from public.conta_erp10_salida_empresa z where z.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065'
) z order by o, clave;

-- scripts/conta/produccion/cuentas/frango-compras-nfn1xc.sql
--
-- Frango · Las compras pendientes de 2026 (2330) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11: ni nombres ni NIF). Las medidas dicen lo que FALTA por hacer de esas 73 facturas y nada más: después de la tanda,
-- 0 en todas (y en staging, que no las tiene, 0 antes y después). Lo que entre mientras no las mueve.
--   1. De las 64, las que no están aprobadas con su asiento validado: de 64 a 0.
--   2. Lo que les falta en la cuenta de sus proveedores: de 53.150,83 € a 0.
--   3. Lo que les falta de IVA que se deduce: de 8.253,88 € a 0.
--   4. De las nueve que ya estaban en Cegid, las que no lo dicen: de 9 a 0.
--   5. Los asientos de antes del 01/10/2026: no se mueven.
with si as (
  -- quieta: 64 facturas fijas, que solo cambian con esta tanda o si una persona las toca en su ficha
  select i.id, i.status, i.grand_total total, i.tax_total iva,
         (select j.id from public.journal_entry j where j.source_type = 'supplier_invoice' and j.source_id = i.id and j.status = 'validado') asiento
    from public.supplier_invoice i where i.id = any(array[
    '43e524d9-1241-4235-9472-2f2d542f651b', '83bb4905-731b-4933-8e7a-20db9854de14', 'eafb82b7-ad82-44cb-983b-4a2f6a4cb1ea', '818420ca-652e-4787-aea7-86ad6231307d',
    '7d8c6aab-8646-4832-80fd-7007850bdddd', '76160cf6-775a-4374-b126-08bad455f4d1', 'f6444309-1d5c-4ec3-8e2a-42201b4ed618', 'b1becbf4-694e-4233-a069-fe739a158a8b',
    '72c62607-ac11-437b-995e-646b2525fcd0', 'c48333c8-c1aa-4385-8e45-486bb966df4a', '0552b49a-3bc9-4de8-911d-7bf6056da0cc', 'ba508e65-2de9-4e23-b0e4-d6cf8970be19',
    'b5633136-0d63-4d21-802e-d98cca39f162', 'bf4f41e3-8077-4661-98f8-4b391fa9488a', '28a07c89-203f-4481-9339-4a6123f698db', '07a683a2-5541-4374-8dcd-aae0ac650d07',
    '05d7a964-8803-417c-ac19-5b2b17a58f14', '19cd37d0-24a4-4c72-bd7e-ce046e1381ff', '6525a03a-ecf0-4df5-97ac-8c629950c99a', '698b31f7-68d1-488a-b25c-e36ec24ed9ee',
    '207db888-7220-4535-ab5a-a8c974de6f04', '4766c045-82c2-4929-b857-1d59ba2465dd', 'a026e4a1-7b43-4d3c-a0f5-d73ac910a00b', '9431d03f-bf14-4f99-b763-ecded5297107',
    '401115ed-ec9f-4e7f-ac71-1484cc7219f2', 'b5b61b2c-bffa-44db-bfd4-4bd4f2a87bcf', '44227579-7c45-44b0-8203-77e1e5b30a98', '2b7aadc2-d561-49d2-b295-e267fcc61e41',
    'd9083091-7b51-4c95-9816-bcbab090dd9a', '84d60078-0d52-4b90-b4e1-b7698aeabe80', 'cc025e44-7194-496c-b083-b9a1b38478fe', 'd856b05e-a68f-4348-a816-decef382e86a',
    'ec058517-4d9f-4099-ba0f-e5e86cf4b7fa', '61375ef2-4ef1-4f0e-9918-cb0e834a49c1', '48dfba38-f92d-4c2d-a933-979d6d6dbcb7', 'e695980c-bd8d-447c-aac9-b6836ecd3a2e',
    '9f60ff50-026e-46ba-9f2b-a10f740ca72f', '8c53b9a5-0473-4d17-a538-2dc5039e2fdc', '02f94467-fbaa-4b35-8e1d-bd2445972f7a', '4bb357f9-2ce1-475f-bee8-fb06a64a0850',
    'd9322cc2-accf-4587-b80b-8287de2f6510', 'e4b0b99e-1eed-4eea-98b8-39d648e6804d', 'cfa6e0b1-fa0c-409d-9fdf-cd4149e6093a', 'fe6ebd67-4ef3-4572-b91c-fbd43aefaab0',
    '4669cf63-7bc0-44b9-80fe-6d0cd559bfa4', '229f1126-b546-44c5-8501-f5c1d5abb8be', '30b6f98f-fec4-44f5-bd68-40441c5f7432', '60dd4240-7404-4c4a-92cf-7f2a1ff48ead',
    '00fc54d4-a79c-4494-8fea-cd91af7c0530', '53251c16-10e4-48b0-9159-afe2ee8bbe00', '5cab15ba-49f9-49ed-91c6-b499a1d221fc', '206c945b-0d66-4043-80ac-7edcaf6651db',
    '5eea26bc-4bf1-422d-a9a3-77f23ae68a82', '277f3c07-3b00-44d1-be76-296c3daf5cb7', '8083e0ee-1d65-465e-9cfe-f0c63bd7eef9', 'd29eab7e-dcfc-4a5a-ba3b-90bc515b4a5e',
    'ae7110cc-a39f-425d-8ef8-62844da30f5a', '5a1b3a77-e035-4b65-937e-9953af315eeb', 'eaff0dc3-338d-4acf-bf99-4d60873d8e9f', '47290f8a-dd73-43f7-8e17-57e9eaab22d9',
    'ca0827b0-ccdc-4925-b048-8547421491c7', 'b4b135b7-73f0-480a-9232-1e3ea29794c3', 'e96e4438-6330-4f2a-b69d-f6e1cc02eb9c', 'c48aea1d-8374-4866-8f4c-a8bb9187c5e0'
  ]::uuid[])
), ya as (
  -- quieta: 9 facturas fijas, igual
  select i.id, i.before_start_answer from public.supplier_invoice i where i.id = any(array[
    '1cff48d5-5ca0-4467-88a6-25267e1c48df', '69482a8d-3fdd-480f-9f5d-4462f11aa90e', '2407cdcd-38f2-4953-8747-97ceb96ff76c', '065ab206-e597-4453-a6ca-4ee10200fcf3',
    'a6284120-3fa6-402b-86a9-18b056b482c3', 'b57f4aaa-1e1b-4db5-bffd-b489e7eb77a5', 'd464af5d-5cf3-47cb-86d0-7c6b1ffdfe86', 'b35acb3f-a2a9-4003-b7cd-0e418f32af47',
    '644bfa1d-2a59-41a8-a720-739a5187cee7'
  ]::uuid[])
), a as (
  -- quieta: los apuntes de los asientos de esas 64
  select c.code, l.debit, l.credit from si join public.journal_line l on l.entry_id = si.asiento join public.company_account c on c.id = l.company_account_id
)
select clave, valor from (
  select 1 o, 'compras sin contabilizar, de 64' clave, (count(*) filter (where status <> 'aprobada' or asiento is null))::text valor from si
  union all
  select 2, 'lo que falta en sus proveedores', (coalesce((select sum(total) from si), 0) - coalesce((select sum(credit - debit) from a where code ~ '^4[01]'), 0))::numeric(14,2)::text
  union all
  select 3, 'lo que falta de su IVA soportado', (coalesce((select sum(iva) from si), 0) - coalesce((select sum(debit - credit) from a where code ~ '^472'), 0))::numeric(14,2)::text
  union all
  select 4, 'las que ya estaban en Cegid y no lo dicen, de 9', (count(*) filter (where before_start_answer is distinct from 'ya_estaba'))::text from ya
  union all
  select 5, 'asientos de Frango de antes del 01/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065' and j.status = 'validado' and j.entry_date < date '2026-10-01' and j.created_at < timestamptz '2026-12-23 15:00+00'
) z order by o, clave;

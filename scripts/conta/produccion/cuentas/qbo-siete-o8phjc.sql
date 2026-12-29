-- scripts/conta/produccion/cuentas/qbo-siete-o8phjc.sql
--
-- QBO · las 7 propuestas del 4T (20261229T1530) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). Dice lo que FALTA por hacer: después, 0 (y en staging, que no los tiene, 0 antes y después).
--   1. Movimientos sin conciliar con un asiento validado: de 34 a 0.
--   2. La factura de 94,60 sin pagar: de 1 a 0.
--   3. Lo traído de ERP10 hasta el 31/10/2026: no se mueve.
select clave, valor from (
  -- quieta: 34 movimientos fijos, que solo cambian con esta tanda o si una persona los toca en Bancos
  select 1 o, 'movimientos sin conciliar, de 34' clave, (select count(*) from public.bank_movement b where b.id = any(array[
    '22688d94-5e62-424e-85c9-a7b04787d041', '85b97233-5f81-4394-9a26-00126917b9a5', 'a86d25cf-2b55-4a28-81a1-d44fa0cd40a2', '2184a6fd-7013-4cae-9b50-4d4724af11da',
    '6c55c975-afe2-41b4-809a-06cd9dc7fbae', 'f67d6dd7-e0e5-4612-ac9f-f147caa0cdbd', '40e6e55e-7490-47e7-a278-d114b3c48eff', '88836c9b-9712-42a2-a474-9f5f1b85c31d',
    'a7e68b3b-fb1d-4192-9556-7d7ee85f07c1', '0cd15dc9-a62e-41e5-911e-6cad02f466fb', 'f2dedd57-a3c3-4c2b-9ce6-f1cb40f0cd5e', '8231bf2d-ebcf-4753-885d-2ede7bf56e56',
    '2a67899a-fc60-4d42-aa8c-37ec0ad7cb3c', 'e8e8f6c7-6bd4-481c-9e61-14cabceef5c1', '4d61a973-2ab0-4b44-8cc1-981cb07822ae', 'df933dfc-c6b6-4de7-baf9-f2124ea2aaff',
    '501d43ef-5080-4fe8-8ad8-d8111270fa3a', '83d5d460-c314-48dc-a23b-79f1520799da', '4439eb31-910e-457b-97e4-7d87d1701c01', '618d1f24-c632-4907-9909-8a9c97fe272f',
    '0d98d0bc-0c43-431a-8975-56239ad00c27', '0b6a312b-9ec4-4c8b-8923-a1295e65cf99', 'c4123fc1-dea6-40c3-9db2-38bd4463e31d', '2ed3cb9f-511c-4183-acc3-8c800dfd6126',
    '1a28131d-edcb-4e68-9386-ec09dceb7dbf', '17540af6-45da-48fa-9a70-5ff025c9a269', 'f0b1388e-cb8a-479e-bf8c-345eba7e790f', 'a66e34a9-bec6-4c02-9000-a925b5d2ccbc',
    '6f9f5065-0122-4b82-94a0-6916b0eb085e', '7e84ca01-1415-400e-9888-2c556e8dcad7', 'e62572c6-4579-4d31-ad80-a2c098974efa', '69052acf-32c4-4f34-87da-e05d20b2314a',
    '91dc9390-59b5-4e98-bf2a-90067e196472', '419b4ab6-a1dd-4909-b5ae-2d68d2c043cc']::uuid[])
    and not exists (select 1 from public.bank_match x join public.journal_entry j on j.id = x.journal_entry_id and j.status = 'validado' where x.movement_id = b.id and x.status = 'vivo'))::text valor
  union all
  -- quieta: una factura fija, que solo cambia con esta tanda o si una persona la toca
  select 2, 'factura de 94,60 sin pagar', (select count(*) from public.supplier_invoice i where i.id = 'b8f3cc51-548c-40fe-b76e-94b2c0c52fe7' and i.status <> 'pagada')::text
  union all
  select 3, 'lo traído de ERP10 hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date <= date '2026-10-31' and j.created_at < timestamptz '2026-12-23 13:00+00'
) z order by o, clave;

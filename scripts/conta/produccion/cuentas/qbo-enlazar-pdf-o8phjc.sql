-- scripts/conta/produccion/cuentas/qbo-enlazar-pdf-o8phjc.sql
--
-- QBO · 12 movimientos con su documento (20261229T1400) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). Dice lo que FALTA por hacer: después, 0 (y en staging, que no los tiene, 0 antes y después).
with k(id) as (select unnest(array[
  '3f5996c3-afeb-4077-91ba-c184290601aa', '0fd89b79-f7e3-4567-b5ba-bc948de82794', 'cb3cf86d-2702-4310-89eb-4a831a76c50a', 'a0203c1f-264a-4eeb-bc78-0bfeb15aed9f',
  'a7fdd6ce-5877-4c69-a7d2-81a8213e8dd7', '40f7f192-38d0-498d-94af-aada05265ba1', '6bda31fa-75b4-49e0-828a-4545898cba0a', '93cfd480-7745-49dd-a37d-afd33c0e76bf',
  '6770acdc-3131-4ba8-8b76-5d15472266f2', '9ac039b9-a8e4-4f8b-8d90-60610a8adc37', '27686f37-cdab-42ab-b048-8e1b05b7e611', '35d76212-c03d-446d-ae3b-1a199622e136']::uuid[]))
select clave, valor from (
  -- quieta: 12 movimientos fijos, que solo cambian con esta tanda o si una persona los toca en Bancos
  select 1 o, 'movimientos sin conciliar, de 12' clave, (select count(*) from k join public.bank_movement b on b.id = k.id where b.status <> 'casado')::text valor
  union all
  -- quieta: los mismos 12
  select 2, 'movimientos sin decir su documento, de 12', (select count(*) from k join public.bank_movement b on b.id = k.id
    where not exists (select 1 from public.conta_justificante_revision x where x.movement_id = k.id and x.estado = 'con_documento'))::text
) z order by o, clave;

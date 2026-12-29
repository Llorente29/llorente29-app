-- scripts/conta/produccion/cuentas/qbo-octubre-9lggu4.sql
--
-- QBO · cerrar octubre, primera parte (20261229T2030) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). Dice lo que FALTA por hacer: después, 0 (y en staging, que no los tiene, 0 antes y después).
--   1. Movimientos de octubre sin conciliar con un asiento validado: de 85 a 0.
--   2. El certificado de 27,27 en la cuenta de la socia: de 27,27 a 0.
--   3. Lo traído de ERP10 hasta el 31/10/2026: no se mueve.
select clave, valor from (
  -- quieta: 85 movimientos fijos, que solo cambian con esta tanda o si una persona los toca en Bancos
  select 1 o, 'movimientos de octubre sin conciliar, de 85' clave, (select count(*) from public.bank_movement b where b.id = any(array[
    '3ae4e25f-0a06-492e-839d-22324de038d7', '4c6c7aba-d0e7-4e5b-a485-045c11be77da', '59b31f00-9a73-4aba-ad45-f719dd48c393', '7aac8798-f426-43a3-bff8-a9177f6f3537',
    '859b3f37-57c4-4051-8032-49035d4fe964', '943a6d3f-24c7-4ee6-a636-eeb0826805dd', '96680ce7-bbf2-4d88-ad44-68c2531ad858', 'b0e11248-fde8-42bb-9c90-3b826eb20e8b',
    'c619c78e-dadd-48b6-a88a-d573709f4d01', 'ff651d43-d205-4b40-a6ee-b65619f0c8c1', '2dd655a5-a9b9-49bf-a0b6-1e7705a621f2', '336e33eb-f1d4-4a82-9a9b-5b0a80a091cc',
    '3d508868-c180-4e00-b597-5637b78a9694', '83cc0d80-fb0c-44fe-a0fd-c628452c94d4', '8cbcacdd-1a56-4238-972f-fc3c3323b49a', 'c269d1a2-e8b1-46aa-8234-1e7a67382f7e',
    'e39d09f5-5c3a-4e08-90bc-d99b4553d440', 'f411be11-8813-4e1e-8cb4-c2caeae79a09', '17dd6351-84cd-492b-afcd-f7ab7c501d94', '1c31db4f-bf88-4dc9-99c0-8639a857c558',
    '1fcf9f29-31e5-44cf-bc55-6b993d605ef5', '58230afe-0e9e-4dd4-b136-37ef5afd2b6a', '6c020f33-a5db-4289-8a63-edf751b5ce6d', '6cc890a4-6af4-4fd4-bd2d-a3dc4b3349bc',
    '7835bff7-f5c3-492e-90dd-e79204b771f8', '2bb5249f-b29f-4693-bc50-73d2e4dadb6b', '5ea014c9-1014-4b48-bb24-94fbb6634f7e', '6b182b4e-ba40-4158-a2d4-8b55eb4ea0ec',
    '71e97b50-0b20-49af-a4fd-3ce02fd4d1aa', 'ad51079c-30c4-48f5-afe1-43add6565246', 'f6c5f780-af8b-465f-9adf-4d2ab0595840', '1b366467-e13a-48ad-b132-b09320dcb54d',
    '1c74a00c-bd37-4b9f-8f98-20010a7e644b', '29c04a92-3155-4e3b-a9dd-cd02f4635560', '574ca882-4359-4eec-9688-329eaa111f07', '96933c66-bd7a-426d-9533-d0339f51071f',
    'a58dc23c-b9f6-41cf-bd36-3f32c74f66b2', 'f781e0c2-2239-4466-8045-3429b9dd9817', '5e04402f-9e7f-42fb-9d3f-cae8427262c6', '92e127f8-9800-4a45-8f17-baa21c749f14',
    '9d9609b4-d8b8-4fb9-aff9-dd5a9b535eb9', 'b3ba3012-d058-4f7f-b47c-6a6db3ca600a', 'de1540f2-ee1b-46f0-8139-5b4653b3b0a4', 'f5302eed-af14-45ab-b623-a2c5da7781ad',
    '39bc5952-3954-4928-99af-37ad8a84249c', '39eeea45-7c83-4de5-a9ac-68eb002a9d21', 'e4b2a63f-57ad-454c-a54b-4ab274408001', '9f540783-39f2-45b3-b353-c8d4c4936f7d',
    'd404f8a6-1d94-4339-9119-cd442a006289', '842ef479-f0e3-4ee8-8365-e6e240fb5bb1', '4b620b4d-27ac-4985-89d9-3908ce9fb813', '65d132ff-37bb-484e-98f0-939c84125128',
    '935d2da1-fe28-414e-99cc-4d60dfecf7e3', 'b70ad2c0-c587-4af7-9b8a-e72c40e4b288', 'ce8d4357-1afb-48d0-a956-12a9e6baa756', 'f7411243-bc3d-41b6-8c11-0acb24383e5b',
    'a1505bf1-c960-46f2-a1b2-7dacfc335ba7', 'b5c81f41-0818-4880-9fdf-cddde77ec983', '9318db5c-08aa-4a88-ac40-80da51a30deb', 'c46860dd-c5b6-424c-8863-027040a677cf',
    '1a10943f-948c-4dc0-aaff-64d83524f0ed', '9af22360-f42f-40bf-9d86-a4b73f9a0317', 'bc6a5658-acb8-42be-87f0-61ba391c6b8f', '0d01ddf5-e29c-4161-b72d-65e690e7ac8b',
    '58425814-b279-4046-bfae-9dcdafdf32fd', 'ae03d656-2ed7-4ded-bbd8-5272012bd192', '33e2274a-e394-46c3-8177-197f134e8df9', '4aa1de18-4324-41f7-a090-df9234c96f4b',
    '3142b990-b487-4c50-a9d4-021448da7539', '66063c5f-d88e-455c-8c07-0563c3490afb', '999a7d10-53d9-4cd4-8b54-bfe34beea7f8', 'bec39385-3bd0-4ab2-b31e-a88815f4147c',
    'd9eff2ef-ad9c-4877-85e8-b95be0a77561', '0755fc0d-384c-4eba-99be-88a449ce5db4', '3ed5c704-6a2c-4153-b799-e8f407832a03', '40e2f13a-8a7a-43c2-b661-cb7d24f0fb24',
    '06247be2-2451-4812-94f9-54500710ece6', '1adf12b4-8b72-42cb-a02b-96f60e1ea3e7', '99cd949d-91d2-48ed-92fb-44c3f7ec59ec', 'f0555a3f-9680-4556-93be-307e78e56d87',
    '0dfad473-820f-4d91-9783-210ce87c1cf6', 'af35a9c6-240a-4106-9656-566907573600', 'd8403201-df9c-4115-91a8-1bba68f237ef', 'ab5ceb5f-86ed-49bc-b0b2-4c38739961be',
    '616d1474-ecc3-4439-b1ba-7026b50954fb']::uuid[])
    and not exists (select 1 from public.bank_match x join public.journal_entry j on j.id = x.journal_entry_id and j.status = 'validado' where x.movement_id = b.id and x.status = 'vivo'))::text valor
  union all
  -- quieta: el saldo de una cuenta de suplidos ya cerrada, que solo cambia con esta tanda
  select 2, 'certificado de 27,27 en la cuenta de la socia, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '55500023')::text
  union all
  select 3, 'lo traído de ERP10 hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date <= date '2026-10-31' and j.created_at < timestamptz '2026-12-23 13:00+00'
) z order by o, clave;

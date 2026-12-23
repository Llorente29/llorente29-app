-- scripts/conta/produccion/cuentas/qbo-banco-kk3jeb.sql
--
-- QBO · Los 103 movimientos claros del banco (2300) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). Dice lo que FALTA por hacer de esos 103 y nada más: después, 0 (y en staging, que no los tiene, 0 antes y después).
--   1. Los que siguen sin conciliar con un asiento validado: de 103 a 0.
--   2. Lo que les falta en el banco del libro: de −18.388,12 € a 0.
--   3. Lo traído de ERP10 hasta el 31/10/2026: no se mueve.
with m as (
  -- quieta: 103 movimientos fijos, que solo cambian con esta tanda o si una persona los toca en Bancos
  select b.id, b.amount, (select j.id from public.bank_match x join public.journal_entry j on j.id = x.journal_entry_id and j.status = 'validado'
                           where x.movement_id = b.id and x.status = 'vivo') asiento
    from public.bank_movement b where b.id = any(array[
    '1ff874e6-8e68-4190-b7b8-c5d24068a558', 'ef0eabd2-f579-4b6c-8ea3-e5eb37a23088', '732d3575-a3ff-4d89-b7ed-8f45037ebc4d',
    'd8a929f6-08f2-46a2-a466-8d6f0b4abaed', '6a31070b-176b-4008-8595-c9947c313bad', '6be36f8a-641f-4557-b30d-703c836b1594',
    '568e1f23-a0c7-42b4-aa46-54a78b894f03', 'b4c36029-891a-41df-8e4f-a836bf658c6f', '992fa5bc-90b4-46ff-a2f8-a780857d6c91',
    'f0acd8b5-1fb0-4995-a610-888460e4d588', '35e48b9b-6065-47b9-b687-29539b29e0b6', 'cfe5afe3-595f-4643-bcd9-aa19d5b325dd',
    '35d5832c-d55e-4112-8455-a54eb9881b93', '4e9f63d2-5326-4e9f-b8da-4290b98d923b', '194dbc2f-77e5-4dcb-8037-ad9100e0e7cd',
    'fe456ba4-c1bf-4444-884d-fb835612bb1b', '75d170ab-7292-4056-8228-c27d1933af42', 'ffac0138-aeb8-42f0-afe7-0c5663e5de48',
    'b72a9bf9-9f77-417d-9487-3f2a728f3560', '4d23bb72-2f80-4205-adde-e735d1a0848b', '058691cf-d778-435e-af18-e528ef3e6f20',
    'aa7d8aa7-fb64-48e8-b8bf-c2335c79898c', 'e4e465e9-5a85-40e2-bff5-66646cd00a8f', '0e30c924-5209-44ab-b356-cf46b0b4a8e0',
    '44f9dadd-ab36-483b-948a-c3f81c434d0d', '03b255b5-e9fa-4e95-a913-bc1bf5f0da26', 'b263cb52-2d70-4fdb-acfc-cbeaaa9ef630',
    '262b3fa3-bbb0-4d00-b836-3683354be4f2', 'ddf16724-6f53-4b79-b4ea-51851cff8960', 'be332983-320a-4dde-8f7b-8520f152ea5f',
    'c785d204-e938-44e4-bd4e-f5e93ca212ea', '4a143ca2-da08-467e-a7b6-cd4e168fdbc4', '7768eaa3-a5fd-4d02-95e1-2ba81f0e4f55',
    'e72dcd52-2a3a-406e-bb1c-25608a529c7e', '0198ae17-7d3a-42f4-878e-2d874e52b7ad', 'b40b9f81-7454-478a-9c07-81c34f76fa51',
    '93cfd480-7745-49dd-a37d-afd33c0e76bf', '6770acdc-3131-4ba8-8b76-5d15472266f2', '06132355-0b43-4cb0-9c3a-5b69d770a9d6',
    '97755e3f-5438-4efb-99e6-d766d3f19af4', 'b7a818a4-378e-4a49-9d3d-dd279a317e4b', 'de945b9d-cb83-4181-9d9d-6519bafc05a6',
    'a283303c-63f2-4716-bb57-0f4f75b933d3', 'a445d9aa-35b5-4776-b5ce-495ad9319764', '9ac039b9-a8e4-4f8b-8d90-60610a8adc37',
    '824c7319-9f1e-4591-a7a7-ed74e5aed71d', 'c3b2c2dc-c38f-40d6-b085-0454e58c9b91', '5a15c0cf-96e9-47d6-8efe-12ee11221391',
    'e005bc06-302a-4b58-9421-227f0c476393', '0d18faf6-fdc0-4f8d-b9f9-3efa233687df', 'd3208a53-1da2-4d2d-8bc3-cef2ab8d4633',
    'e161e1a0-9b2c-4b12-a5bc-39b6773fe906', '51d577ee-1f8f-49df-b855-e796322fd7ac', 'e20b930b-0f39-46b6-82e7-33f90322111d',
    '725ac186-7398-493c-b328-b2e64156dd49', '7f1c687d-0c9c-40b2-83e3-2d6f2df17566', '5b659a8a-3c35-4110-b721-c13b003c924f',
    '098b47e1-0a5e-40a7-abf0-763e9676d2e1', '36b5323b-7d95-4328-b662-ccf3998e410e', '27686f37-cdab-42ab-b048-8e1b05b7e611',
    '9ae909ad-4e19-448b-b13c-175699668112', 'cc28338a-2dfe-4962-9956-47bdc4706abf', 'e62f38ad-bbf0-473e-b155-b067cc902f66',
    'dbbf9073-d11d-43a7-84a6-76caf5a83c43', '31d49ee8-c1d4-4659-84ef-42ad28de9f42', 'a2a5c5b0-abc8-44b1-8661-c4c8a90a5437',
    '93c710cd-79ed-4390-9411-8b41588d80b8', '1a31b4f1-48ca-4c94-aeb8-ce0345a2443d', '41ea9968-bd3e-4bf1-bb09-50be7a2fd4a3',
    'f3c18b9b-1c25-40c6-8a1b-581173590712', '0cb54d71-5b70-4f93-b31d-3d78410cddbd', '214044e0-5efa-4317-bd61-9950bec78bbb',
    'd003eba5-0bb4-419b-9f2b-31842e77c7a2', 'e36380be-4204-4b15-a5ab-1561fde7da6a', 'c843810b-3d73-4164-a11f-29b6cc37883d',
    '2ae46fef-0afd-4457-ade9-c3185d0de68b', '6e32aab5-8de9-4b59-9172-8473e1ebde9e', 'e0a6d832-6f65-4fee-84c6-97ef068b0e36',
    'c2ae1507-6aa2-4361-9fe6-88f07a2a09c3', '6725745d-0e71-4882-a187-0f7ef1f4de67', '43680c69-562a-47ef-9416-3c1534e420ab',
    '3154d902-26d3-4f69-9372-fdc759967419', 'a7434fbc-03f9-40b6-88a9-441ec18aa64f', '6a939403-bb39-4663-992b-a9f84f79a844',
    '1c80871a-533c-465a-b12c-0715b2759821', '79ed069e-172d-49d6-82ff-aece00effd83', '5f78267a-1d5b-4f3b-80a8-1ee5245c77f8',
    '9c940846-89e1-4384-ad48-bd96688b3d87', 'd035257b-9462-4334-8265-4a16e9c7e651', '662e4188-5edd-4f03-8c7f-3fc29631b03a',
    '6e22f426-4a09-48c0-9ae4-da22effac5b4', 'c4670293-ac18-4f13-a42a-10ccef2a03bd', 'd87dc07c-9ad9-4fff-9bc2-38e69be99445',
    'bfae13ab-433f-4933-a290-167378c4e31c', 'c5948d88-37f0-421d-bb83-5f372c8c7bdf', '39ee473c-8757-4ed6-a933-053298c3d682',
    '0f024cbf-babf-4d0c-9ce9-db8a9f5b052f', 'b4c5db5b-d5cb-44d4-977b-84b770556782', '91c1562b-6f55-4e82-81a2-c032552f598a',
    '30d4ff59-d996-4f6f-b384-f0e07c7b2a32', 'c35aa053-4ea1-40a5-bf4a-67f2e921301a', '0bf2a879-b85b-4950-b4a5-37f6eef6d4e9',
    'e912171e-0d8f-4805-98d2-db351aa9850a'
  ]::uuid[])
)
select clave, valor from (
  select 1 o, 'movimientos sin conciliar, de 103' clave, (count(*) filter (where asiento is null))::text valor from m
  union all
  -- quieta: los apuntes de los asientos validados de esos 103, que no cambian
  select 2, 'lo que falta en el banco del libro', (coalesce((select sum(amount) from m), 0) - coalesce((select sum(l.debit - l.credit) from m join public.journal_line l on l.entry_id = m.asiento
    join public.company_account a on a.id = l.company_account_id where a.code = '57200000'), 0))::numeric(14,2)::text
  union all
  select 3, 'lo traído de ERP10 hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date <= date '2026-10-31' and j.created_at < timestamptz '2026-12-23 13:00+00'
) z order by o, clave;

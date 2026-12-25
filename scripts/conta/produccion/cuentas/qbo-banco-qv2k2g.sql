-- scripts/conta/produccion/cuentas/qbo-banco-qv2k2g.sql
--
-- QBO · 72 movimientos claros del banco (20261225T1100) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). Dice lo que FALTA por hacer de esos 72 y nada más: después, 0 (y en staging, que no los tiene, 0 antes y después).
--   1. Los que siguen sin conciliar con un asiento validado: de 72 a 0.
--   2. Lo que les falta en el banco del libro, contando solo lo conciliado: de −21.457,44 € a 0.
--   3. Lo traído de ERP10 hasta el 31/10/2026: no se mueve.
with m as (
  -- quieta: 72 movimientos fijos, que solo cambian con esta tanda o si una persona los toca en Bancos
  select b.id, b.amount, (select j.id from public.bank_match x join public.journal_entry j on j.id = x.journal_entry_id and j.status = 'validado'
                           where x.movement_id = b.id and x.status = 'vivo') asiento
    from public.bank_movement b where b.id = any(array[
    '0c1df1a3-4ecc-44a5-bbeb-df0f7efbd4cb', '2e165061-2e9f-4387-aeda-6cb9af697761', '5819e9eb-739e-4678-abb3-fbd88d7ea482',
    'd5fc6656-ccb3-4d41-8268-b03fc7460b6e', '73858985-d1cc-4716-a396-440c6f740099', 'ab33d3ed-d057-4fe4-95fc-575e1c9650cd',
    '3112c543-d4c8-4b1a-9843-1c64ae15b8f2', '54536810-aed2-4b36-95d5-b24c1ca831c1', '0ca5a8da-501a-4877-be7d-370cbb7b37f4',
    '74c958cf-afb5-45ae-a1fc-cb89bd026702', '4e5e630c-d517-4f7a-b3c7-1ee3ad698d90', '8bb21f5e-bf7a-4c17-a431-1f1047376695',
    'b474746a-81b0-472f-9ca5-51175cc887e4', '3ca2208d-4d25-471c-849c-8a7a170b7a23', 'af8fe8dc-d094-48f2-a13d-621bea68640f',
    '3c47e3ce-8f37-429d-b3fa-08f1255b4096', '8a650bd5-2479-4082-86f2-fcf8e23f75e5', 'e99b91f6-a5cf-4e6f-8e8e-b0242187eaa9',
    'e7523470-cc5e-4611-a23e-267cb924d4f5', '059b3963-9932-4bd3-b8fc-4d44e1cb643f', 'df086ac2-5153-4a8d-9101-20ef7ad2c581',
    'bd58a3f0-4dd4-4928-8aec-5575f49c5eec', '30dbef37-cc7c-40a8-94cb-a0a92b4db9cb', 'bc06c32a-8144-4f33-9f9f-43d310a4b934',
    '93208169-ea6c-43af-80f4-889df78f8f82', '2e336cd8-25aa-488c-97ad-1baa5625a662', '93aeba59-7930-4ccc-9216-107319ff7291',
    '3400d8ec-8cc4-474e-9e37-b0329999d87b', 'fe04ab8e-3dce-4852-83c9-7a30e3cb451d', '489b6504-c321-4dc2-9519-99f5dca5eca9',
    '524c9f76-5b3b-4829-930a-f52392154d50', '50598497-9c4a-4b4b-bcee-c43ac61816fd', 'd342a78f-441f-4b7b-b94a-d83b61e4a4ea',
    '843d95d8-38b6-4ed3-9fe2-aed410b368aa', '6f0d4bbf-15b9-4ac4-9e05-b626b8542fa5', 'f213c98b-178e-4ced-b97a-5c096d36d9e3',
    '55f0f8e8-f14b-4f54-9e44-585f1a1d883b', '21814e48-72ba-4186-82a5-4ad8a017c98c', 'dccb1980-3fa6-49be-ba46-ed672d854d64',
    'cae6a442-414e-492e-8de9-52700632be1b', '13f3b30e-7ac4-48ed-bf43-6822910f2777', '1efe1c14-a72f-460e-941b-370f3a56d0c6',
    'ac78c82e-febf-494a-aecc-3677470ded68', '35d76212-c03d-446d-ae3b-1a199622e136', 'bc4a579d-5e21-4353-80bf-5199fb90e01c',
    '35532e98-d5c7-4c88-877a-d597e44baa17', 'f035c976-1f33-418b-a71c-4be8e5fe7ea7', '2909d5d6-f4f7-4449-b25c-4e6844c382b5',
    '25102fb7-fdbe-497f-a534-61b1bb140270', '1fc02960-5934-4a61-b019-fc175f2629e9', '2f5830c7-a3f2-460e-898a-71883b32439b',
    '9477f241-2fc4-48fc-9a1e-46b611557235', 'c3069c28-6246-4ead-a73d-e6c11596b595', '0913d06c-3044-42a6-8058-2903c69e4de1',
    '157f2256-8b41-4ad8-b729-9e25aa2241af', 'a0739e85-671b-4ac1-aadd-a8e84e569ef9', 'a5de0aa2-a1d8-4631-a6b0-7741ca168c33',
    '1ffbe002-ed9f-45b2-a6fc-3fee771187b7', '7c5a19b5-4e22-478a-a9ed-c0c5d7fd71e1', '2ea23fe6-6512-4bd5-bda3-ee49485a188f',
    '3e918a2b-565d-4a99-aa2b-f91bfe0b5b82', '1b68b648-7475-4133-ba2e-f4dfdd958fc3', 'c5c1bbab-269c-444f-9b3d-8a41275fcc54',
    'ea03a8d6-9a2e-48b9-8ee2-0dc4ab9b3d8c', '1a196dfc-2bc3-4a5c-b34a-155b37e77a6a', '15c52b64-7c99-4446-90f4-0bbdb78e4966',
    'f64b3c28-69c3-4536-bc90-ec4d853d9dd2', 'a044eb61-44a4-4a7a-ad0f-7fb16751ab9d', 'd2df6e27-a4a0-4db4-b1ee-24f3affb36c0',
    '8e690e94-de8e-4ce4-b436-b59e36c24531', '4e31607f-57d1-405d-b251-ce59f0b932f1', 'e653ecf6-f3a2-4510-8593-511332c84098'
  ]::uuid[])
)
select clave, valor from (
  select 1 o, 'movimientos sin conciliar, de 72' clave, (count(*) filter (where asiento is null))::text valor from m
  union all
  -- quieta: los apuntes de los asientos validados de esos 72, que no cambian
  select 2, 'lo que falta en el banco del libro', (coalesce((select sum(amount) from m), 0) - coalesce((select sum(l.debit - l.credit) from m join public.journal_line l on l.entry_id = m.asiento
    join public.company_account a on a.id = l.company_account_id where a.code = '57200000'), 0))::numeric(14,2)::text
  union all
  select 3, 'lo traído de ERP10 hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated' and j.entry_date <= date '2026-10-31' and j.created_at < timestamptz '2026-12-23 13:00+00'
) z order by o, clave;

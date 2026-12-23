-- scripts/conta/produccion/cuentas/qbo-drive-kk3jeb.sql
--
-- QBO · Los documentos de la carpeta de gastos (2000) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11: ni nombres ni NIF). Las medidas dicen lo que FALTA por hacer de esos 54 documentos y nada más: después de la tanda,
-- 0 en todas (y en staging, que no los tiene, 0 antes y después). Lo que entre mientras no las mueve.
--   1. De las 23 compras, las que no están aprobadas con su asiento validado: de 23 a 0.
--   2. Lo que les falta en la cuenta de sus proveedores: de 3.600,83 € a 0.
--   3. Lo que les falta de IVA que se deduce: a 0 (son 518,19 €; lo comprueba la propia tanda).
--   4. De los 31 que sobran, los que no están descartados: de 31 a 0.
--   5. Los asientos hasta el 31/10/2026: no se mueven.
--   6. El interruptor de apuntar solo: QBO sigue sin tenerlo.
with si as (
  -- quieta: 23 compras fijas, que solo cambian con esta tanda o si una persona las toca en su ficha
  select i.id, i.status, abs(i.grand_total) total, case when i.vat_non_deductible then 0 else abs(i.tax_total) end iva,
         (select j.id from public.journal_entry j where j.source_type = 'supplier_invoice' and j.source_id = i.id and j.status = 'validado') asiento
    from public.supplier_invoice i where i.id = any(array[
    'e4d262df-2ccf-4422-90ad-d491cc0cb82a', '340df13a-0846-4974-88e5-3b2c5d235d5b', '02df535f-ac05-415f-b2da-a4d9700bec74',
    'b92b5d31-444a-46ce-8be1-b1f578048e8b', '8cbc0873-602a-454a-9afd-6c6f4ff788dd', '979fce95-7146-4cbe-b36b-62a091d301c8',
    'db803c3f-e821-45da-bcf2-06481b951ea2', 'cf229c36-baab-4035-bf9b-3171cec7f092', '3ea28f98-5501-4359-b481-0ee30a984469',
    '0e310e8b-cfda-47a9-8a97-545d4ddf7311', 'b7ba1f92-735e-47c5-be2b-7fe51d2e0316', 'bf33a023-256d-4948-9753-57d9a42fe173',
    '6318db57-5bd6-4372-ac9c-dbe8c9a8e7c9', 'f154cd24-3723-4012-950c-ef51f10967ce', '636d1c7c-65a4-4998-a5d3-5fdd9a61f8b1',
    '9642a063-f0ed-4f4a-8482-9cefba46b878', '410a016d-3023-4874-b566-5c8eec59907d', '58104269-baaf-472d-b467-058fd73d26e1',
    '39586306-a5a2-4cd5-91e3-dfa74df6185d', '6c521bfa-9ad5-4393-aff4-e4337495c543', 'd7245011-123b-49fd-b384-c134ac6e6dab',
    '17df65ab-3d76-4da6-8c53-df8aa3bad298', '03e38b28-2ef5-4398-bcae-92b3d06c7878'
  ]::uuid[])
), no as (
  -- quieta: 31 documentos fijos, igual
  select i.id, i.status from public.supplier_invoice i where i.id = any(array[
    'b9945171-a928-4447-8a03-93286b918854', 'db3ea45d-109e-4228-ae62-56ecc622c174', 'b72a5b39-ed6e-4f0f-b596-ec6da104b940',
    '34e0f624-5f8c-4306-9030-df1f7004d5d8', '67138836-7474-4fec-856d-aae8247aece8', '09c273f3-3a40-49f4-983a-539fb1b94ca1',
    '1d860dbc-295b-4732-a563-9b289eb98e2a', '9480ab27-9759-4f5f-9ae8-bb0bc6051165', '5b53a128-6079-4d83-b73c-7f294a409c6b',
    '467c2e29-4559-4cfe-86ae-e14890de4618', '0bca348a-a812-4734-8130-3403129a1873', '27d5c6f8-d0d8-47d1-9304-5ec17fc9f5ac',
    '50b0f17b-43c2-4342-a834-fb9af08be2f5', 'dffb3ed4-f856-4e9a-bbb7-57f00e9e8d26', '1241dc8b-2b58-46ba-b1f9-4fa4a943f9d1',
    'ab4be34f-4433-4bd1-b3de-f76497b53b60', 'fb80cbac-33b8-4fd5-b566-e802dbc46591', '3c0ab708-4ff6-4a3a-a004-5981d3d60d5b',
    '4d97f80c-0dac-43bd-8ada-e48535d9ccc1', '7287c53b-afd3-41f2-a770-822156c12d33', 'd63be5a2-c524-4af9-acf9-d14e09aef33e',
    '14c67fd7-f34b-40f4-80b1-ac2e6dae3b58', 'fbb957dd-7cdf-4384-a542-210e90252a12', 'a560ba82-7b89-4d60-bffe-d93dc7bdb6a5',
    '2527ed8a-b525-4812-8bc4-7bc4dd9cbe02', '0e2f2288-a9ac-48a8-ab83-14cb333ed21d', 'b7fdb900-f34d-4275-8db8-bb0ca257056e',
    'b1edd472-8fef-4007-9285-0675ffad7939', 'b0db9520-9963-48bb-9572-7709af57cdb1', 'c654b859-c7a7-4767-84de-6bec6e5cb705',
    '3bd32c0a-3d74-466b-ae60-6a6df878cc34'
  ]::uuid[])
), a as (
  -- quieta: los apuntes de los asientos de esas 23
  select c.code, l.debit, l.credit from si join public.journal_line l on l.entry_id = si.asiento join public.company_account c on c.id = l.company_account_id
)
select clave, valor from (
  select 1 o, 'compras sin contabilizar, de 23' clave, (count(*) filter (where status <> 'aprobada' or asiento is null))::text valor from si
  union all
  select 2, 'lo que falta en sus proveedores', (coalesce((select sum(total) from si), 0) - coalesce((select sum(credit - debit) from a where code ~ '^4[01]'), 0))::numeric(14,2)::text
  union all
  select 3, 'lo que falta de su IVA soportado', (coalesce((select sum(iva) from si), 0) - coalesce((select sum(debit - credit) from a where code ~ '^472'), 0))::numeric(14,2)::text
  union all
  select 4, 'documentos sin descartar, de 31', (count(*) filter (where status <> 'descartada'))::text from no
  union all
  select 5, 'asientos de QBO hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.entry_date <= date '2026-10-31' and j.created_at < timestamptz '2026-12-23 07:00+00'
  union all
  select 6, 'QBO con «apuntar solo»', count(*)::text -- quieta: lo enciende una persona en Ajustes
    from public.company_purchase_setting where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and post_safe_invoices
) z order by o, clave;

-- scripts/conta/produccion/cuentas/qbo-drive-kk3jeb.sql
--
-- QBO · Los documentos de la carpeta de gastos (2000) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números y códigos (T11: ni nombres ni NIF). Las medidas miran esos 54 documentos y nada más: lo que entre mientras no las mueve.
--   1. Los 54 por estado: de 54 «en_revision» a 23 «aprobada» y 31 «descartada».
--   2. Los asientos de esos documentos y lo que suman en proveedores: de nada a 23 y 3.600,83 €.
--   3. Su IVA soportado, lo que se deduce: de nada a 518,19 €.
--   4. Los asientos hasta el 31/10/2026: no se mueven.
--   5. El interruptor de apuntar solo: QBO sigue sin tenerlo.
with d(id) as (
  -- quieta: son 54 documentos fijos, que solo cambian con esta tanda o si una persona los toca en su ficha
  select unnest(array[
    'e4d262df-2ccf-4422-90ad-d491cc0cb82a', '340df13a-0846-4974-88e5-3b2c5d235d5b', '02df535f-ac05-415f-b2da-a4d9700bec74',
    'b92b5d31-444a-46ce-8be1-b1f578048e8b', '8cbc0873-602a-454a-9afd-6c6f4ff788dd', '979fce95-7146-4cbe-b36b-62a091d301c8',
    'db803c3f-e821-45da-bcf2-06481b951ea2', 'cf229c36-baab-4035-bf9b-3171cec7f092', '3ea28f98-5501-4359-b481-0ee30a984469',
    '0e310e8b-cfda-47a9-8a97-545d4ddf7311', 'b7ba1f92-735e-47c5-be2b-7fe51d2e0316', 'bf33a023-256d-4948-9753-57d9a42fe173',
    '6318db57-5bd6-4372-ac9c-dbe8c9a8e7c9', 'f154cd24-3723-4012-950c-ef51f10967ce', '636d1c7c-65a4-4998-a5d3-5fdd9a61f8b1',
    '9642a063-f0ed-4f4a-8482-9cefba46b878', '410a016d-3023-4874-b566-5c8eec59907d', '58104269-baaf-472d-b467-058fd73d26e1',
    '39586306-a5a2-4cd5-91e3-dfa74df6185d', '6c521bfa-9ad5-4393-aff4-e4337495c543', 'd7245011-123b-49fd-b384-c134ac6e6dab',
    '17df65ab-3d76-4da6-8c53-df8aa3bad298', '03e38b28-2ef5-4398-bcae-92b3d06c7878'
  ]::uuid[] || array[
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
)
select clave, valor from (
  select 1 o, 'los 54 documentos · ' || e.status clave, count(i.id)::text valor -- quieta: solo los 54 de «d»
    from (values ('en_revision'), ('aprobada'), ('descartada')) e(status)
    left join (public.supplier_invoice i join d on d.id = i.id) on i.status = e.status
   group by e.status
  union all
  select 2, 'sus asientos · en proveedores', count(distinct j.id) || ' · ' || coalesce(sum(l.credit - l.debit), 0) -- quieta: solo los de «d»
    from d join public.journal_entry j on j.source_type = 'supplier_invoice' and j.source_id = d.id and j.status = 'validado'
    join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id where a.code ~ '^4[01]'
  union all
  select 3, 'su IVA soportado', coalesce(sum(l.debit - l.credit), 0)::text -- quieta: solo los de «d»
    from d join public.journal_entry j on j.source_type = 'supplier_invoice' and j.source_id = d.id and j.status = 'validado'
    join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id where a.code ~ '^472'
  union all
  select 4, 'asientos de QBO hasta el 31/10/2026 · cuántos · debe', count(distinct j.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.entry_date <= date '2026-10-31' and j.created_at < timestamptz '2026-12-23 07:00+00'
  union all
  select 5, 'QBO con «apuntar solo»', count(*)::text -- quieta: lo enciende una persona en Ajustes
    from public.company_purchase_setting where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and post_safe_invoices
) z order by o, clave;

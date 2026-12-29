-- scripts/conta/produccion/cuentas/cobrado-sin-factura-lfbg0u.sql
--
-- QBO y Anny · lo cobrado sin factura del 4T (20261229T1300) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). Dice lo que FALTA por hacer: después, 0 (y en staging, que no los tiene, 0 antes y después).
--   1. Cobros de la lista (o sus partes) sin su factura: de 58 a 0.
--   2. Ingresos del banco de QBO sin conciliar: de 28 a 0.
--   3. Las facturas de QBO y Anny emitidas hasta el 24/12: no se mueven.
select clave, valor from (
  -- quieta: 58 cobros fijos, que solo cambian con esta tanda o si una persona los factura
  select 1 o, 'cobros sin su factura, de 58' clave, (select count(*) from unnest(array[
    'PM01XW3P7YJ4W68SZ48113JGD0RK', 'PM01XW3M4BGZPYZ3EMC9HZZAF89K', 'PM01XTVBEE7BZQ1J0CFFT01CAHM9',
    'PM01XX61Q1PJA0DVTEMPJFR0YMSP', 'PM01XW3MT79MV4KPQY9D24VAXYRJ', 'PM01XW3MZC0AWBX7ND2AAQJWJ8BQ',
    'PM01XW3M2RFBRZTTJG3VAF80F2SA', 'PM01Y1VZF8SX689734P9CNJ1FHR0', 'PM01Y1VN9WXXVQFH78NJ8MRYHVB4',
    'PM01Y138PHG841K3EGQ5Z139479N', 'PM01Y139SNQHYFESXNEMMJ1GCQS7', 'PM01Y13AMXW7J2SY6JWWQ9ZNA5T7',
    'PM01Y1VN61AEGJAQD0P0XYBW2QSA', 'PM01Y28184VQNE578J9MMDZH05TE', 'PM01Y2NZT0GTXG6CK31V654D9M9W',
    'PM01Y2PS4MKS5FG58CN5358HNABC', 'mov:97755e3f-5438-4efb-99e6-d766d3f19af4', 'mov:419b4ab6-a1dd-4909-b5ae-2d68d2c043cc:l2',
    'mov:a7fc18f5-05b7-4f78-a6f8-1fcafc1ef07d', 'mov:78f0223e-dc07-4e4f-a81f-96efd16440ad', 'mov:78f0223e-dc07-4e4f-a81f-96efd16440ad:l2',
    'mov:afc66377-10de-42dd-9510-c885c2891d9a', 'mov:9239742e-3dd6-4280-bdcc-68a97c3642ae', 'mov:3b51f7f7-5b43-4d7a-b2b6-e26cb1a15d92',
    'mov:b6d4bd3b-f722-4e42-9162-1d4f4f15e398', 'mov:adaab203-0c81-492c-aae4-bbcc54fad86a', 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931:l3',
    'mov:389895b5-c8c0-4ac1-a42b-f7e5461157cf', 'mov:389895b5-c8c0-4ac1-a42b-f7e5461157cf:l2', 'mov:9f7c5fb2-7f00-4c74-99a9-2055dcfb8f66',
    'mov:49cb002b-111a-4678-998b-2befd7fc621d', 'mov:be638db2-db56-47b7-b0ff-96ec3d1a7f41', 'mov:71d35e7a-1fe4-463f-b636-9b1c192a52c7',
    'mov:a4c28334-0d50-4ae4-99c5-3d5e42ddc6a3', 'mov:078b3632-c19c-4b5c-8f78-9a4e2717419f:recargo', 'mov:7e71f957-7125-41ab-88f1-b1650b6ed9f1',
    'mov:5a7b0a69-5140-406f-9ff1-a225dbe21b65', 'mov:dff155d4-e159-43d1-9ca4-6b14e149809f', 'mov:cae65d19-d9f1-46f6-b2db-683c081787a9',
    'mov:793a8716-234c-4a3c-b3e1-cd6c69f322ce', 'mov:63b83b6e-928f-42b6-beef-d793f433fb61', 'mov:c1e3278a-4730-400b-87da-959da032280f',
    'mov:96e19566-6c3f-4542-8f7e-17b6bc3b5763', 'mov:431d68f9-4635-4ff3-80fa-1ac41ee19861', 'mov:152b9d18-9f17-44ed-9bbb-26b92c54c3ca',
    'mov:7f8bb684-e38f-4297-aac3-38c419ede6df', 'mov:808072da-0cd7-4e5e-93cf-2c11ac66df5c', 'mov:2954b883-dcbc-41d9-a590-87f39bc56723',
    'mov:d0821114-1654-4753-b277-f372ed6b7e78', 'PM01XW3P87NFX3XCV9YP4AKM27T5', 'PM01XW3N273ZXVHM5N04QEZX55Z3',
    'PM01XW3KQMNXEQJW5BXE3FTCX7K6', 'PM01XW3KVDKQ1BK6DX6WYKGKKPBE', 'PM01XW3KZ7F278XC84HY976KM4X3',
    'mov:2985972f-75cf-4d1f-b2ea-22d27d9b6336', 'mov:7005b980-ddd0-4342-955d-2c5375cde708', 'mov:6c07f440-6147-4b6d-8049-83e0d9a1b950',
    'mov:91dc9390-59b5-4e98-bf2a-90067e196472']) k(clave)
    where exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') and not exists (select 1 from public.conta_gc_cobro_factura x where x.gc_id = k.clave))::text valor
  union all
  -- quieta: 28 movimientos fijos, que solo cambian con esta tanda o si una persona los toca en Bancos
  select 2, 'ingresos sin conciliar, de 28', (select count(*) from public.bank_movement b where b.status <> 'casado' and b.id = any(array[
    '078b3632-c19c-4b5c-8f78-9a4e2717419f', '152b9d18-9f17-44ed-9bbb-26b92c54c3ca', '2954b883-dcbc-41d9-a590-87f39bc56723', '389895b5-c8c0-4ac1-a42b-f7e5461157cf',
    '3b51f7f7-5b43-4d7a-b2b6-e26cb1a15d92', '431d68f9-4635-4ff3-80fa-1ac41ee19861', '49cb002b-111a-4678-998b-2befd7fc621d', '5a7b0a69-5140-406f-9ff1-a225dbe21b65',
    '63b83b6e-928f-42b6-beef-d793f433fb61', '71d35e7a-1fe4-463f-b636-9b1c192a52c7', '78f0223e-dc07-4e4f-a81f-96efd16440ad', '793a8716-234c-4a3c-b3e1-cd6c69f322ce',
    '7e71f957-7125-41ab-88f1-b1650b6ed9f1', '7f8bb684-e38f-4297-aac3-38c419ede6df', '808072da-0cd7-4e5e-93cf-2c11ac66df5c', '9239742e-3dd6-4280-bdcc-68a97c3642ae',
    '96e19566-6c3f-4542-8f7e-17b6bc3b5763', '9f7c5fb2-7f00-4c74-99a9-2055dcfb8f66', 'a4c28334-0d50-4ae4-99c5-3d5e42ddc6a3', 'a7fc18f5-05b7-4f78-a6f8-1fcafc1ef07d',
    'adaab203-0c81-492c-aae4-bbcc54fad86a', 'afc66377-10de-42dd-9510-c885c2891d9a', 'b6d4bd3b-f722-4e42-9162-1d4f4f15e398', 'be638db2-db56-47b7-b0ff-96ec3d1a7f41',
    'c1e3278a-4730-400b-87da-959da032280f', 'cae65d19-d9f1-46f6-b2db-683c081787a9', 'd0821114-1654-4753-b277-f372ed6b7e78', 'dff155d4-e159-43d1-9ca4-6b14e149809f']::uuid[]))::text
  union all
  -- quieta: lo ya emitido hasta el 24/12, que no se toca
  select 3, 'facturas emitidas hasta el 24/12/2026 · cuántas · total', count(*) || ' · ' || coalesce(sum(i.total), 0)
    from public.customer_invoice i
   where i.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') and i.status = 'emitida' and i.issue_date <= date '2026-12-24' and i.created_at < timestamptz '2026-12-29 06:00+00'
) z order by o, clave;

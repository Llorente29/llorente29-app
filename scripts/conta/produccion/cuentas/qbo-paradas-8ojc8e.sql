-- scripts/conta/produccion/cuentas/qbo-paradas-8ojc8e.sql
--
-- QBO · Las siete facturas que Sumied paraba hacia ERP10 (30/12) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo números (T11).
select clave, valor from (
  -- quieta: un asiento fijo; con la 0930 pasa de 2 a 4 (en staging, 0)
  select 1 o, 'Apuntes del asiento 2/26' clave, (select count(*)::text from public.journal_line where entry_id = '709c6ad6-3d2a-437f-842d-dac38f1dbad3') valor
  union all
  -- quieta: con la 0930 pasa de 0 a 1 (en staging, 0)
  select 2, 'Líneas del libro de IVA del 2/26', (select count(*)::text from public.vat_book_entry where entry_id = '709c6ad6-3d2a-437f-842d-dac38f1dbad3' and voided_at is null)
  union all
  -- quieta: lo que se debe al proveedor en ese asiento, en céntimos: no se mueve
  select 3, 'Lo que se debe al proveedor en el 2/26, en céntimos', (select coalesce(sum(round(100 * (l.credit - l.debit))), 0)::bigint::text from public.journal_line l
    join public.company_account c on c.id = l.company_account_id where l.entry_id = '709c6ad6-3d2a-437f-842d-dac38f1dbad3' and c.code like '40%')
  union all
  -- quieta: los siete envíos fijos
  select 4, 'De las siete, con documento repetido en ERP10', (select count(*)::text from (select 1 from public.conta_erp10_envio where estado = 'en_erp10' and id in
    ('ebf4eac2-2a02-466f-a33b-559672fc83c8', 'cc72eead-0d98-469f-91f8-9c6c2ef29b9e', '20dbd1b0-dc7f-4af5-916c-5c19615c52c9', 'eba437d5-8361-4bed-9edf-27bf981eb70a',
     '3e314b08-44a3-4310-9895-093860aadcbd', '57d5590a-c6da-488e-b0db-d661c219079b', '399b7471-0f87-48d3-a43b-5183f1a8324b')
    group by erp10_ejercicio, erp10_serie, erp10_documento having count(*) > 1) r)
) z order by o;

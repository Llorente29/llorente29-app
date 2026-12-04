-- scripts/conta/produccion/cuentas/a20m-clientes-1260-1262.sql
-- A20m (1300) · LO QUE CUENTA LA TANDA. SOLO LEE. Solo códigos y números (T11).
--   1. De 1260, 1261 y 1262: cuántos atados en QBO a una ficha con el NIF de su Cegid. Medido el 04/12: 0. Con la tanda: 3.
--   2. Filas de cobro de QBO con código · cuántas. Con la tanda: 3 más.
--   3. Fichas de la cuenta de QBO · cuántas. Con la tanda: 1 más (la del 1262).
select clave, valor from (
  -- quieta: solo la escriben «Atar», las tandas y la lectura nocturna, que no ata códigos nuevos durante el ensayo
  select 1 o, 'De 1260, 1261 y 1262, atados a su ficha' clave,
    (select count(*)::text from public.conta_cobro_cliente c join public.party p on p.id = c.party_id
       join public.conta_cegid_cliente k on k.company_id = c.company_id and k.codigo = c.codigo_cliente
      where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.codigo_cliente in (1260, 1261, 1262) and p.tax_id = public.party_nif(k.nif)) valor
  union all
  -- quieta: como la 1
  select 2, 'Filas de cobro de QBO con código', (select count(*)::text from public.conta_cobro_cliente where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and codigo_cliente is not null)
  union all
  -- quieta: la lectura de Bitrix24 crea fichas de noche, no durante el ensayo
  select 3, 'Fichas de la cuenta de QBO', (select count(*)::text from public.party where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655')
) q order by o;

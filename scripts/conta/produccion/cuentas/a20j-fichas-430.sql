-- scripts/conta/produccion/cuentas/a20j-fichas-430.sql
--
-- A20j (1000) · LO QUE CUENTA LA TANDA. SOLO LEE. Solo códigos y números (T11).
--   1. De los 8 (144, 146, 220, 263, 359, 418, 521, 1013): cuántos tienen su 430 atada a la ficha de su código. Medido el 03/12: 0.
--      Con la tanda: 8.
--   2. De los 8: cuántos tienen en la ficha de su código el NIF de su Cegid. Medido: 6. Con la tanda: 8.
--   3. Enlaces «principal» de cliente de QBO · cuántos (no cambia: se mueven, no se crean).
--   4. Filas de cobro de QBO con código · cuántas (no cambia).
select clave, valor from (
  -- quieta: solo la escriben «Atar», las tandas y la emisión, que nadie pulsa durante el ensayo ni el real
  select 1 o, 'De los 8, con su 430 en la ficha de su código' clave,
    (select count(*)::text from public.conta_cobro_cliente c
       join public.company_account a on a.company_id = c.company_id and a.code = '4300' || lpad(c.codigo_cliente::text, 4, '0')
       join public.company_account_link l on l.company_account_id = a.id and l.role = 'principal' and l.entity = 'customer' and l.entity_id = c.party_id::text
      where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.codigo_cliente in (144, 146, 220, 263, 359, 418, 521, 1013)) valor
  union all
  -- quieta: como la 1
  select 2, 'De los 8, con el NIF de su Cegid en la ficha de su código',
    (select count(*)::text from public.conta_cobro_cliente c join public.party p on p.id = c.party_id
       join public.conta_cegid_cliente k on k.company_id = c.company_id and k.codigo = c.codigo_cliente
      where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.codigo_cliente in (144, 146, 220, 263, 359, 418, 521, 1013) and p.tax_id = public.party_nif(k.nif))
  union all
  -- quieta: como la 1
  select 3, 'Enlaces principal de cliente de QBO', (select count(*)::text from public.company_account_link where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and entity = 'customer' and role = 'principal')
  union all
  -- quieta: como la 1
  select 4, 'Filas de cobro de QBO con código', (select count(*)::text from public.conta_cobro_cliente where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and codigo_cliente is not null)
) q order by o;

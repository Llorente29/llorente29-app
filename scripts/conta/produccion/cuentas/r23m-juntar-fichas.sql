-- scripts/conta/produccion/cuentas/r23m-juntar-fichas.sql
--
-- R23m · «Juntar con…» (2200) y las 8 parejas de QBO (2210) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y
-- después. SOLO LEE. Solo ids, códigos y números (T11).
--   1. Los 8 códigos de Cegid: en qué ficha están y si esa ficha tiene el NIF que Cegid da al código (0 → 8 con la tanda).
--      Los 363 y 807 (de NIE a DNI): de nadie → en la de ERP10, con DNI; sus 4 fichas, archivadas y con dirección.
--   2. Las 16 fichas: archivadas (0 → 8) y cuántas filas de la gestoría y el cobro cuelgan de cada lado (pasan a la de ERP10).
--   3. Lo contable de las 16 fichas: no cambia (la junta no lo toca).
--   4. Las juntas (conta_cliente_union) y los apuntes del NIF por juntar (la 2210 no escribe ninguno: la ficha de ERP10 ya
--      tiene el de Cegid).
--   5. Las líneas mandadas de noviembre de QBO y sus facturas: van por código de cliente y no cambian.
select clave, valor from (
  -- quieta: el código de cliente solo lo cambian «Atar al N», «Datos de los clientes» (una persona) y la 2210
  select 1 o, 'Códigos 85, 271, 470, 630, 697, 701, 724 y 742 · ficha (E = la de ERP10, G = la de la gestoría) · NIF de Cegid' clave,
    (select coalesce(string_agg(c.codigo_cliente || '=' ||
              case when c.party_id in ('1c7ab2fa-269b-44bf-8d15-054b7ff9f359', '3f1d2c1e-ce96-4140-9a82-58ed0e93089e', '606931bc-9bbf-412f-85d9-9dd2bc425952', 'd6355b16-7409-425c-8df9-b745d3da80ea',
                                        '34ea56b3-f258-44dc-a478-b026ab6d14e9', '5e59cdba-1d7b-4a48-ae90-9eabf48f929e', '4c2d0d99-5705-4477-ad61-8aaacbceaf6a', '46707570-7e9b-4110-8740-49f9affdd686')
                   then 'E' else 'G' end || '/' || case when public.party_nif(p.tax_id) = public.party_nif(g.nif) then 'nif' else 'sin' end, ' ' order by c.codigo_cliente), 'ninguno')
       from public.conta_cobro_cliente c join public.party p on p.id = c.party_id
       left join public.conta_cegid_cliente g on g.company_id = c.company_id and g.codigo = c.codigo_cliente
      where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.codigo_cliente in (85, 271, 470, 630, 697, 701, 724, 742)) valor
  union all
  -- quieta: como la 1
  select 1, 'Códigos 363 y 807 (de NIE a DNI) · ficha (E = la de ERP10) · clase de su NIF',
    (select coalesce(string_agg(c.codigo_cliente || '=' || case when c.party_id in ('19e831af-83db-47fc-8d96-42ce6f0d2af2', 'b6f007b8-6b89-4652-9f97-e1df0a8547e1') then 'E' else 'otra' end
              || '/' || coalesce(nullif(public._conta_nif_clase(p.tax_id), ''), 'sin'), ' ' order by c.codigo_cliente), 'ninguno')
       from public.conta_cobro_cliente c join public.party p on p.id = c.party_id
      where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.codigo_cliente in (363, 807))
  union all
  -- quieta: como la 1
  select 1, 'Las 4 fichas de 363 y 807 · archivadas · con dirección fiscal',
    (select count(*) filter (where p.archived_at is not null) || ' · ' || count(*) filter (where nullif(btrim(f.fiscal_street), '') is not null)
       from public.party p left join public.customer_fiscal f on f.party_id = p.id
      where p.id in ('19e831af-83db-47fc-8d96-42ce6f0d2af2', '818026b9-f469-4381-bf15-971fdae88a9f', 'b6f007b8-6b89-4652-9f97-e1df0a8547e1', '08085c97-9f3b-42cb-a7b2-84877808c946'))
  union all
  -- quieta: archivar una ficha solo lo hacen una persona («Fusionar con…», «Juntar con…») y la 2210
  select 2, 'Las 16 fichas · archivadas',
    (select count(*)::text from public.party where archived_at is not null and id in (
       '1c7ab2fa-269b-44bf-8d15-054b7ff9f359', '3f1d2c1e-ce96-4140-9a82-58ed0e93089e', '606931bc-9bbf-412f-85d9-9dd2bc425952', 'd6355b16-7409-425c-8df9-b745d3da80ea',
       '34ea56b3-f258-44dc-a478-b026ab6d14e9', '5e59cdba-1d7b-4a48-ae90-9eabf48f929e', '4c2d0d99-5705-4477-ad61-8aaacbceaf6a', '46707570-7e9b-4110-8740-49f9affdd686',
       '96025548-97bb-40bc-90d9-b36e42a34875', 'a9403c35-26d9-48e7-b693-bec52a223231', '1cdcdf48-ee29-439c-bf26-141dc7b704ea', '982629d9-7adf-43b1-a9af-3aacf2d1b1f6',
       '06af3c1f-5a21-4ad4-bec7-cf69de4e3d46', 'dffb7f63-f8e4-49e7-96b9-43e8cd121a33', '2ddab084-df2d-469e-9725-c3c507175c86', '941915a8-1ba4-4fdb-841b-580aa7fbd881'))
  union all
  -- quieta: líneas, recibos, cobro, GoCardless y datos fiscales de estas 16 fichas no se tocan durante el ensayo (minutos, de
  -- noche); el recibo preparado lo rehace conta-cobro solo cuando una persona lo pide
  select 2, 'Las 8 de la gestoría · filas (líneas · recibos · cobro · GoCardless · fiscal · apuntes)',
    (select (select count(*) from public.conta_linea where party_id = any (g.ids)) || ' · ' || (select count(*) from public.conta_recibo where party_id = any (g.ids))
         || ' · ' || (select count(*) from public.conta_cobro_cliente where party_id = any (g.ids)) || ' · ' || (select count(*) from public.conta_gc_cliente where party_id = any (g.ids))
         || ' · ' || (select count(*) from public.customer_fiscal where party_id = any (g.ids)) || ' · ' || (select count(*) from public.conta_cliente_dato_cambio where party_id = any (g.ids))
       from (select array['96025548-97bb-40bc-90d9-b36e42a34875', 'a9403c35-26d9-48e7-b693-bec52a223231', '1cdcdf48-ee29-439c-bf26-141dc7b704ea', '982629d9-7adf-43b1-a9af-3aacf2d1b1f6',
                          '06af3c1f-5a21-4ad4-bec7-cf69de4e3d46', 'dffb7f63-f8e4-49e7-96b9-43e8cd121a33', '2ddab084-df2d-469e-9725-c3c507175c86', '941915a8-1ba4-4fdb-841b-580aa7fbd881']::uuid[] ids) g)
  union all
  -- quieta: como la anterior
  select 2, 'Las 8 de ERP10 · filas (líneas · recibos · cobro · GoCardless · fiscal · apuntes)',
    (select (select count(*) from public.conta_linea where party_id = any (g.ids)) || ' · ' || (select count(*) from public.conta_recibo where party_id = any (g.ids))
         || ' · ' || (select count(*) from public.conta_cobro_cliente where party_id = any (g.ids)) || ' · ' || (select count(*) from public.conta_gc_cliente where party_id = any (g.ids))
         || ' · ' || (select count(*) from public.customer_fiscal where party_id = any (g.ids)) || ' · ' || (select count(*) from public.conta_cliente_dato_cambio where party_id = any (g.ids))
       from (select array['1c7ab2fa-269b-44bf-8d15-054b7ff9f359', '3f1d2c1e-ce96-4140-9a82-58ed0e93089e', '606931bc-9bbf-412f-85d9-9dd2bc425952', 'd6355b16-7409-425c-8df9-b745d3da80ea',
                          '34ea56b3-f258-44dc-a478-b026ab6d14e9', '5e59cdba-1d7b-4a48-ae90-9eabf48f929e', '4c2d0d99-5705-4477-ad61-8aaacbceaf6a', '46707570-7e9b-4110-8740-49f9affdd686']::uuid[] ids) g)
  union all
  -- quieta: lo contable de clientes de QBO solo cambia al traer de ERP10 o al validar, que nadie hace durante el ensayo
  select 3, 'Las 16 fichas · facturas · apuntes · cuentas de cliente',
    (select (select count(*) from public.customer_invoice where party_id = any (g.ids)) || ' · ' || (select count(*) from public.journal_line where party_id = any (g.ids))
         || ' · ' || (select count(*) from public.company_account_link where entity = 'customer' and entity_id = any (g.ids::text[]))
       from (select array['1c7ab2fa-269b-44bf-8d15-054b7ff9f359', '3f1d2c1e-ce96-4140-9a82-58ed0e93089e', '606931bc-9bbf-412f-85d9-9dd2bc425952', 'd6355b16-7409-425c-8df9-b745d3da80ea',
                          '34ea56b3-f258-44dc-a478-b026ab6d14e9', '5e59cdba-1d7b-4a48-ae90-9eabf48f929e', '4c2d0d99-5705-4477-ad61-8aaacbceaf6a', '46707570-7e9b-4110-8740-49f9affdd686',
                          '96025548-97bb-40bc-90d9-b36e42a34875', 'a9403c35-26d9-48e7-b693-bec52a223231', '1cdcdf48-ee29-439c-bf26-141dc7b704ea', '982629d9-7adf-43b1-a9af-3aacf2d1b1f6',
                          '06af3c1f-5a21-4ad4-bec7-cf69de4e3d46', 'dffb7f63-f8e4-49e7-96b9-43e8cd121a33', '2ddab084-df2d-469e-9725-c3c507175c86', '941915a8-1ba4-4fdb-841b-580aa7fbd881']::uuid[] ids) g)
  union all
  -- quieta: las juntas solo las hacen una persona («Juntar con…», que es nuevo) y la 2210
  select 4, 'Juntas sin deshacer · apuntes del NIF por juntar',
    case when to_regclass('public.conta_cliente_union') is null then 'sin la 2200'
         else (xpath('/row/n/text()', query_to_xml('select count(*) n from public.conta_cliente_union where deshecho_at is null', false, true, '')))[1]::text end
    || ' · ' || (select count(*) from public.conta_cliente_dato_cambio where fuente = 'Juntar fichas')::text
  union all
  -- quieta: solo las escriben «Mandar a Cegid», «Deshacer» y «Retirar de Cegid», que nadie pulsa durante el ensayo ni el real
  select 5, 'Líneas vivas de noviembre de QBO · cuántas · cuánto · huella id=cliente',
    (select count(*) || ' · ' || coalesce(sum(i.total), 0) || ' · ' || coalesce(md5(string_agg(i.id::text || '=' || i.cliente, '|' order by i.id)), '-')
       from public.conta_cegid_incidencia i
      where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.mes = '2026-11' and i.estado in ('mandando', 'mandada', 'facturada'))
) q order by o, clave;

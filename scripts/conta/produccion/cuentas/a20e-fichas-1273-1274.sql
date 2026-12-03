-- scripts/conta/produccion/cuentas/a20e-fichas-1273-1274.sql
--
-- A20e (0500) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE. Solo ids, claves, códigos y
-- números (T11): las direcciones y los NIF se comparan en SQL contra lo leído de Cegid, sin escribirlos.
--   1. Lo que mira «Emitir las facturas» de la ficha del 1273 y del 1274 (conta_qbo_emitir: la ficha por el código en QBO, en la
--      cuenta, con NIF, calle, CP y población): «sin ficha», «le falta la dirección» o «bien». Medido el 03/12 con la A20d
--      puesta: 1273 le falta la dirección · 1274 sin ficha → 1273 bien · 1274 bien.
--   2. Si su ficha tiene el NIF y la dirección (calle, CP, población, provincia) de su Cegid: 1273 NIF sí, dirección no · 1274 -
--      → los dos, NIF sí y dirección sí.
--   3. Fichas de la cuenta con el NIF del 1274 · fichas de cobro con el 1274 en QBO · la ficha eef3d40b-… (0 · 0 · 0 → 1 · 1 · 1).
--   4. El cobro de 338,80 € del 16/11: estado · código de su ficha · decidido · cobro (sin_cliente · - · no · 0.00 → casado ·
--      1274 · sí · 338.80).
--   5. Sus 2 líneas y el cobro del 1273 (2 · 33880 · 66e45836a17f · casado · 1273 el 03/12): no cambian.
--   6. Apuntes de conta_cliente_dato_cambio de la ficha del 1273 (3 → 8: el nombre fiscal y los 4 de la dirección).
--   7. Pendientes abiertos de QBO: cuántos y cuánto (2 · 193.60 el 03/12; no cambian).
--   8. El nombre de la factura (coalesce(legal_name, name), como conta_venta_guardar) es el nombre fiscal de Cegid: 542 no ·
--      1273 no · 1274 - → sí · sí · sí; y la huella de party.name del 542, que no cambia.
select clave, valor from (
  -- quieta: las fichas solo las escriben la tanda, «Datos de los clientes», «Atar» y la lectura de Bitrix24/GoCardless, que nadie
  -- lanza en los minutos del ensayo
  select 1 o, 'Lo que mira la emisión de la ficha · 1273 · 1274' clave,
    (select string_agg(x.cod || ' ' || coalesce((select case when coalesce(btrim(p.tax_id), '') = '' then 'le falta el NIF'
                                                             when coalesce(btrim(f.fiscal_street), '') = '' or coalesce(btrim(f.fiscal_postal_code), '') = '' or coalesce(btrim(f.fiscal_city), '') = '' then 'le falta la dirección'
                                                             else 'bien' end
                                                    from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
                                                    left join public.customer_fiscal f on f.party_id = p.id
                                                   where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.codigo_cliente = x.cod limit 1), 'sin ficha'), ' · ' order by x.cod)
       from (values (1273), (1274)) x(cod)) valor
  union all
  -- quieta: como la 1
  select 2, 'Su ficha con el NIF de su Cegid · con la dirección de su Cegid (calle, CP, población, provincia) · 1273 · 1274',
    (select string_agg(x.cod || ' ' || coalesce((select case when p.tax_id = public.party_nif(k.nif) then 'NIF sí' else 'NIF no' end || ', '
                                                         || case when f.fiscal_street = btrim(k.direccion) and f.fiscal_postal_code = btrim(k.codigo_postal) and f.fiscal_city = btrim(k.poblacion)
                                                                  and f.fiscal_province is not distinct from nullif(btrim(k.provincia), '') then 'dirección sí' else 'dirección no' end
                                                    from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
                                                    left join public.customer_fiscal f on f.party_id = p.id
                                                    join public.conta_cegid_cliente k on k.company_id = c.company_id and k.codigo = c.codigo_cliente
                                                   where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.codigo_cliente = x.cod limit 1), '-'), ' · ' order by x.cod)
       from (values (1273), (1274)) x(cod))
  union all
  -- quieta: como la 1
  select 3, 'Fichas con el NIF del 1274 · fichas de cobro con el 1274 en QBO · la ficha eef3d40b-…',
    (select count(*) from public.party p join public.conta_cegid_cliente k on k.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and k.codigo = 1274
      where p.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and p.tax_id = public.party_nif(k.nif))
    || ' · ' || (select count(*) from public.conta_cobro_cliente where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and codigo_cliente = 1274)
    || ' · ' || (select count(*) from public.party where id = 'eef3d40b-c1c2-4573-b426-556ab0ddf536')
  union all
  -- quieta: el motor del banco solo vuelve a pasar al leer un extracto, que nadie lee durante el ensayo
  select 4, 'El cobro de 338,80 € del 16/11 · estado · código de su ficha · decidido · cobro',
    coalesce((select b.estado || ' · ' || coalesce((select k.codigo_cliente::text from public.conta_cobro_cliente k where k.company_id = b.company_id and k.party_id = b.party_id), '-')
                     || ' · ' || case when b.decidido_en is null then 'no' else 'sí' end || ' · ' || b.cobro
                from public.conta_banco_cobro b where b.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and b.movement_id = '1d892b74-cfa9-4fea-b8f1-6174d9c6c99b'), 'no está')
  union all
  -- quieta: las decisiones y sus líneas solo las escriben la tanda y los botones de «Facturar el mes»; el cobro del 1273, el motor
  select 5, 'Las líneas del 1274 (cuántas · cuánto · huella) · el cobro de 629,20 € del 1273 (estado · código)',
    (select count(*) || ' · ' || coalesce(sum(l.cent), 0) || ' · ' || coalesce(left(md5(string_agg(concat_ws('/', l.n, l.concepto, l.texto, l.cent, l.cantidad, l.precio, l.retencion), '|' order by l.n)), 12), '-')
       from public.conta_banco_decision_linea l where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and l.clave = 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b')
    || ' · ' || coalesce((select b.estado || ' · ' || coalesce((select k.codigo_cliente::text from public.conta_cobro_cliente k where k.company_id = b.company_id and k.party_id = b.party_id), '-')
                            from public.conta_banco_cobro b where b.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and b.movement_id = '11f66ee7-a01f-481f-8aae-63c772d1c089'), 'no está')
  union all
  -- quieta: los apuntes solo los escriben la tanda y «Datos de los clientes», que nadie pulsa en el ensayo
  select 6, 'Apuntes de datos de la ficha del 1273',
    (select count(*)::text from public.conta_cliente_dato_cambio where party_id = 'e9619c04-e050-4406-be2c-8cb36a4cf7a5')
  union all
  -- quieta: como la 1
  select 8, 'El nombre de la factura (coalesce(legal_name, name)) es el nombre fiscal de Cegid · 542 · 1273 · 1274 · party.name del 542 (huella)',
    (select string_agg(x.cod || ' ' || coalesce((select case when coalesce(f.legal_name, p.name) = btrim(k.nombre_fiscal) then 'sí' else 'no' end
                                                    from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
                                                    left join public.customer_fiscal f on f.party_id = p.id
                                                    join public.conta_cegid_cliente k on k.company_id = c.company_id and k.codigo = c.codigo_cliente
                                                   where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.codigo_cliente = x.cod limit 1), '-'), ' · ' order by x.cod)
       from (values (542), (1273), (1274)) x(cod))
    || ' · ' || coalesce((select left(md5(name), 12) from public.party where id = '69d555fa-a0b3-4858-86f8-9c485c15713d'), '-')
  union all
  -- quieta: Pendientes solo lo abren y lo cierran la tanda y «Dejar para después» / «Resolver», que nadie pulsa en el ensayo
  select 7, 'Pendientes abiertos de QBO · cuántos · cuánto',
    (select count(*) || ' · ' || coalesce(sum(p.importe), 0) from public.conta_factura_pendiente p
      where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and p.deshecho_at is null and p.resuelto_at is null)
) q order by o;

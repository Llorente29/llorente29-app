-- scripts/conta/produccion/cuentas/a15-qbo-direccion-cegid.sql
--
-- A15 · La dirección de los clientes de QBO, la de su Cegid · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Sin valores: solo huellas. La 0155 rellena desde el Cegid de QBO la calle, el CP, la población y la provincia de las
-- fichas de la empresa (58e574ec-…) a las que les falta alguna parte (también las que comparte con la autónoma). Se mide:
-- sus fichas (cuántas incompletas, huella de sus direcciones), las atadas a su Cegid sin la dirección completa (y sin
-- NIF, aparte), los cambios apuntados de la empresa y que las fichas del resto de la cuenta no se mueven (regla 9).
select clave, valor from (
  select 0 o, 'QBO · sus fichas: con la dirección incompleta · huella de sus direcciones' clave,
         count(*) filter (where coalesce(btrim(f.fiscal_street), '') = '' or coalesce(btrim(f.fiscal_postal_code), '') = '' or coalesce(btrim(f.fiscal_city), '') = '')
         || ' · ' || coalesce(left(md5(string_agg(c.party_id || '|' || coalesce(f.fiscal_street, '') || '|' || coalesce(f.fiscal_postal_code, '') || '|' || coalesce(f.fiscal_city, '')
                   || '|' || coalesce(f.fiscal_province, '') || '|' || coalesce(f.ciudad_confirmada_at::text, '') || '|' || coalesce(f.ciudad_confirmada_por, ''), ';' order by c.party_id)), 12), 'ninguna') valor
    from public.conta_cobro_cliente c left join public.customer_fiscal f on f.party_id = c.party_id
   where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    -- quieta: las fichas de QBO no se trabajan en Sumied mientras se ensaya su tanda; si alguien las toca, el ensayo para y se repite
  union all
  select 0, 'QBO · fichas de sus clientes con su Cegid: sin la dirección completa (sin NIF aparte)',
         count(*) filter (where coalesce(btrim(f.fiscal_street), '') = '' or coalesce(btrim(f.fiscal_postal_code), '') = '' or coalesce(btrim(f.fiscal_city), '') = '')
         || ' · sin NIF ' || count(*) filter (where coalesce(btrim(p.tax_id), '') = '')
    from public.conta_cobro_cliente c
    join public.party p on p.id = c.party_id and p.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
    join public.conta_cegid_cliente k on k.company_id = c.company_id and k.codigo = c.codigo_cliente
    left join public.customer_fiscal f on f.party_id = c.party_id
   where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    -- quieta: las fichas de QBO no se trabajan en Sumied mientras se ensaya su tanda
  union all
  select 0, 'QBO · cambios apuntados en sus fichas',
         count(*)::text
    from public.conta_cliente_dato_cambio where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
    -- quieta: las fichas de QBO no se trabajan en Sumied mientras se ensaya su tanda
  union all
  select 1, 'la cuenta · las fichas que no son de QBO: filas · huella de sus direcciones',
         count(*) || ' · ' || coalesce(left(md5(string_agg(f.party_id || '|' || coalesce(f.fiscal_street, '') || '|' || coalesce(f.fiscal_postal_code, '') || '|' || coalesce(f.fiscal_city, '')
                   || '|' || coalesce(f.fiscal_province, ''), ';' order by f.party_id)), 12), 'ninguna')
    from public.customer_fiscal f
   where f.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
     and not exists (select 1 from public.conta_cobro_cliente c where c.party_id = f.party_id and c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
    -- quieta: esta tanda no toca las demás fichas; si otra sesión o la lectura de Bitrix24 escribe ahí a mitad del ensayo, para y se repite
) t order by o, clave;

-- scripts/conta/produccion/cuentas/a12-anny-direccion-cegid.sql
--
-- A12 · La dirección de los clientes de la autónoma, la de su Cegid · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Sin valores: solo huellas. La 1615 rellena desde su Cegid la calle, el CP, la población y la provincia de las fichas de
-- la empresa (dc43e21d-…) a las que les falta alguna parte. Se mide: sus fichas (cuántas incompletas, huella de sus
-- direcciones), los clientes de noviembre que no se podrían emitir por la ficha, los cambios apuntados de la empresa y que
-- las fichas del resto de la cuenta no se mueven (regla 9).
select clave, valor from (
  select 0 o, 'autónoma · sus fichas: con la dirección incompleta · huella de sus direcciones' clave,
         count(*) filter (where coalesce(btrim(f.fiscal_street), '') = '' or coalesce(btrim(f.fiscal_postal_code), '') = '' or coalesce(btrim(f.fiscal_city), '') = '')
         || ' · ' || coalesce(left(md5(string_agg(c.party_id || '|' || coalesce(f.fiscal_street, '') || '|' || coalesce(f.fiscal_postal_code, '') || '|' || coalesce(f.fiscal_city, '')
                   || '|' || coalesce(f.fiscal_province, '') || '|' || coalesce(f.ciudad_confirmada_at::text, '') || '|' || coalesce(f.ciudad_confirmada_por, ''), ';' order by c.party_id)), 12), 'ninguna') valor
    from public.conta_cobro_cliente c left join public.customer_fiscal f on f.party_id = c.party_id
   where c.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: las fichas de la autónoma no se trabajan en Sumied mientras se ensaya su tanda; si alguien las toca, el ensayo para y se repite
  union all
  select 0, 'autónoma · clientes de noviembre que no se pueden emitir por la ficha (sin NIF o sin dirección)',
         count(*)::text
    from (select distinct i.cliente from public.conta_cegid_incidencia i
           where i.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and i.mes = '2026-11' and i.estado = 'mandada') t
    left join lateral (select c.party_id from public.conta_cobro_cliente c join public.party p on p.id = c.party_id and p.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
                        where c.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and c.codigo_cliente = t.cliente limit 1) cc on true
    left join public.party p on p.id = cc.party_id left join public.customer_fiscal f on f.party_id = cc.party_id
   where coalesce(btrim(p.tax_id), '') = '' or coalesce(btrim(f.fiscal_street), '') = '' or coalesce(btrim(f.fiscal_postal_code), '') = '' or coalesce(btrim(f.fiscal_city), '') = ''
    -- quieta: las líneas de noviembre de la autónoma no se mandan ni se deshacen mientras se ensaya su tanda
  union all
  select 0, 'autónoma · cambios apuntados en sus fichas',
         count(*)::text
    from public.conta_cliente_dato_cambio where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: las fichas de la autónoma no se trabajan en Sumied mientras se ensaya su tanda
  union all
  select 1, 'la cuenta · las fichas de las demás empresas: filas · huella de sus direcciones',
         count(*) || ' · ' || coalesce(left(md5(string_agg(f.party_id || '|' || coalesce(f.fiscal_street, '') || '|' || coalesce(f.fiscal_postal_code, '') || '|' || coalesce(f.fiscal_city, '')
                   || '|' || coalesce(f.fiscal_province, ''), ';' order by f.party_id)), 12), 'ninguna')
    from public.customer_fiscal f
   where f.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
     and not exists (select 1 from public.conta_cobro_cliente c where c.party_id = f.party_id and c.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644')
    -- quieta: esta tanda no toca las demás fichas; si otra sesión o la lectura de Bitrix24 escribe ahí a mitad del ensayo, para y se repite
) t order by o, clave;

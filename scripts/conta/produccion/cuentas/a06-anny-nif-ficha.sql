-- scripts/conta/produccion/cuentas/a06-anny-nif-ficha.sql
--
-- A06 · El NIF de una ficha de la autónoma · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Sin valores: solo huellas.
-- La 0900 pone en la ficha e479e16c-… el NIF de su cliente 1508 de Cegid y cierra su aviso de choque con Bitrix24. Se mide:
-- esa ficha (huella del NIF, avisos vigentes, cambios apuntados) y que las demás fichas de la cuenta no se mueven (regla 9).
select clave, valor from (
  select 0 o, 'autónoma · la ficha del 1508: NIF igual al de su Cegid · huella del NIF' clave,
         (public.party_nif(p.tax_id) is not distinct from (select public.party_nif(k.nif) from public.conta_cegid_cliente k
            where k.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and k.codigo = 1508))::text || ' · ' || left(md5(coalesce(p.tax_id, '')), 12) valor
    from public.party p where p.id = 'e479e16c-bc5c-4a69-818e-08e51202f85f'
    -- quieta: la ficha de la autónoma no se trabaja en Sumied mientras se ensaya su tanda; si alguien la toca, el ensayo para y se repite
  union all
  select 0, 'autónoma · la ficha del 1508: avisos de choque con Bitrix24 vigentes · del NIF',
         count(*) || ' · ' || count(*) filter (where datos->>'campo' = 'NIF')
    from public.conta_gestoria_diferencia where party_id = 'e479e16c-bc5c-4a69-818e-08e51202f85f' and tipo = 'bitrix_cambiado' and vigente
    -- quieta: la lectura de Bitrix24 de la noche no corre a la vez que el ensayo; si lo hace, el ensayo para y se repite
  union all
  select 0, 'autónoma · la ficha del 1508: cambios apuntados del NIF',
         count(*)::text
    from public.conta_cliente_dato_cambio where party_id = 'e479e16c-bc5c-4a69-818e-08e51202f85f' and campo = 'nif'
    -- quieta: la ficha de la autónoma no se trabaja en Sumied mientras se ensaya su tanda
  union all
  select 1, 'la cuenta · las demás fichas: filas · huella de sus NIF',
         count(*) || ' · ' || coalesce(left(md5(string_agg(p.id || '|' || coalesce(p.tax_id, ''), ';' order by p.id)), 12), 'ninguna')
    from public.party p where p.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and p.id <> 'e479e16c-bc5c-4a69-818e-08e51202f85f'
    -- quieta: esta tanda no toca las demás fichas; si otra sesión escribe ahí a mitad del ensayo, para y se repite
  union all
  select 1, 'la cuenta · los demás avisos de choque con Bitrix24 vigentes',
         count(*)::text
    from public.conta_gestoria_diferencia where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and tipo = 'bitrix_cambiado' and vigente
     and party_id is distinct from 'e479e16c-bc5c-4a69-818e-08e51202f85f'
    -- quieta: esta tanda no toca los demás avisos; si la lectura de Bitrix24 corre a mitad del ensayo, para y se repite
) t order by o, clave;

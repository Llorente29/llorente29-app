-- scripts/conta/produccion/cuentas/a04-anny-datos-noviembre.sql
--
-- A04 · Datos de la autónoma · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2250 rellena códigos de cliente de la autónoma por NIF y apunta dos traspasos como «no es un cobro». Se mide: de la
-- autónoma, fichas con código, clientes de GoCardless enlazados y decisiones del banco; y que de QBO (y de las demás empresas) no se mueve nada (regla 9).
select clave, valor from (
  select 0 o, 'autónoma · fichas con código de cliente de Cegid: filas · huella' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(c.party_id || '|' || c.codigo_cliente, ';' order by c.party_id)), 12), 'ninguna') valor
    from public.conta_cobro_cliente c where c.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and c.codigo_cliente is not null
    -- quieta: la autónoma no se trabaja en Sumied mientras se ensaya su tanda (aún no factura con Sumied); si alguien la toca, el ensayo para y se repite
  union all
  select 0, 'autónoma · decisiones del banco: filas · no es un cobro', count(*) || ' · ' || count(*) filter (where decision = 'no_es_cobro')
    from public.conta_banco_decision where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: la autónoma no se trabaja en Sumied mientras se ensaya su tanda (aún no factura con Sumied); si alguien la toca, el ensayo para y se repite
  union all
  select 0, 'autónoma · clientes de GoCardless con ficha: filas · enlaces atados · huella',
         count(*) filter (where g.party_id is not null) || ' · ' || (select count(*) from public.conta_gc_enlace e where e.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and e.estado = 'atado')
           || ' · ' || coalesce(left(md5(string_agg(g.gc_id || '|' || coalesce(g.party_id::text, ''), ';' order by g.gc_id)), 12), 'ninguno')
    from public.conta_gc_cliente g where g.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: la autónoma no se trabaja en Sumied mientras se ensaya su tanda (aún no factura con Sumied); si alguien la toca, el ensayo para y se repite
  union all
  select 1, 'las demás empresas · clientes de GoCardless con ficha y enlaces: huella',
         coalesce(left(md5(string_agg(g.company_id || '|' || g.gc_id || '|' || coalesce(g.party_id::text, ''), ';' order by g.company_id, g.gc_id)), 12), 'ninguno')
           || ' · ' || (select coalesce(left(md5(string_agg(e.company_id || '|' || e.gc_cliente_id || '|' || e.estado || '|' || coalesce(e.party_id::text, ''), ';' order by e.company_id, e.gc_cliente_id)), 12), 'ninguno')
                          from public.conta_gc_enlace e where e.company_id <> 'dc43e21d-2992-4eb3-a378-c867f86d6644')
    from public.conta_gc_cliente g where g.company_id <> 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: lo de las demás empresas no lo toca esta tanda; si otra sesión escribe ahí a mitad del ensayo, para y se repite
  union all
  select 1, 'las demás empresas · fichas con código de cliente: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(c.company_id || '|' || c.party_id || '|' || c.codigo_cliente, ';' order by c.company_id, c.party_id)), 12), 'ninguna')
    from public.conta_cobro_cliente c where c.company_id <> 'dc43e21d-2992-4eb3-a378-c867f86d6644' and c.codigo_cliente is not null
    -- quieta: lo de las demás empresas no lo toca esta tanda; si otra sesión escribe ahí a mitad del ensayo, para y se repite
  union all
  select 1, 'las demás empresas · decisiones del banco: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(d.company_id || '|' || d.clave || '|' || d.decision, ';' order by d.company_id, d.clave)), 12), 'ninguna')
    from public.conta_banco_decision d where d.company_id <> 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: lo de las demás empresas no lo toca esta tanda; si otra sesión escribe ahí a mitad del ensayo, para y se repite
) t order by o, clave;

-- scripts/conta/produccion/cuentas/a05-anny-remates.sql
--
-- A05 · Remates de la autónoma · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1330 cambia dos funciones (no escribe filas); la 1340 cambia la ficha de BUBBLEDETAIL e inserta una corrección de la
-- autónoma. Se mide: de la autónoma, sus correcciones vivas y la ficha; y que de QBO (y de las demás empresas) no se mueve nada (regla 9).
select clave, valor from (
  select 0 o, 'autónoma · correcciones de facturas vivas: filas · huella' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(c.clave || '|' || c.tipo || '|' || c.datos::text, ';' order by c.clave, c.tipo)), 12), 'ninguna') valor
    from public.conta_factura_correccion c where c.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and c.deshecho_at is null
    -- quieta: la autónoma no se trabaja en Sumied mientras se ensaya su tanda (aún no factura con Sumied); si alguien la toca, el ensayo para y se repite
  union all
  select 0, 'autónoma · la ficha de BUBBLEDETAIL: nombre · calle · código postal',
         coalesce(p.name, '—') || ' · ' || coalesce(f.fiscal_street, '—') || ' · ' || coalesce(f.fiscal_postal_code, '—')
    from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = '61a5152c-224c-41e5-931e-b6583a734dcf'
    -- quieta: la ficha no se toca mientras se ensaya su tanda; si alguien la cambia, el ensayo para y se repite
  union all
  select 1, 'las demás empresas · correcciones de facturas: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(c.id::text || '|' || coalesce(c.deshecho_at::text, ''), ';' order by c.id)), 12), 'ninguna')
    from public.conta_factura_correccion c where c.company_id <> 'dc43e21d-2992-4eb3-a378-c867f86d6644'
    -- quieta: lo de las demás empresas no lo toca esta tanda; si otra sesión corrige una línea de QBO a mitad del ensayo, para y se repite
  union all
  select 1, 'QBO · cobros de antes pagados en una remesa de noviembre sin factura (la regla nueva)',
         count(*)::text
    from public.conta_gc_cobro g join public.conta_gc_payout p on p.company_id = g.company_id and p.gc_id = g.payout_gc_id
   where g.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and g.estado in ('confirmed', 'paid_out') and g.fecha < date '2026-11-01'
     and p.llegada >= date '2026-11-01' and p.llegada < date '2026-12-01'
     and not exists (select 1 from public.conta_cegid_incidencia i where i.company_id = g.company_id and i.gc_cobro_id = g.gc_id and i.estado in ('mandando', 'mandada', 'facturada'))
     and not exists (select 1 from public.conta_gc_cobro_factura f where f.company_id = g.company_id and f.gc_id = g.gc_id)
    -- quieta: 0 el 02/12; los cobros de octubre ya no cambian de remesa
) t order by o, clave;

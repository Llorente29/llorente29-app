-- scripts/conta/produccion/cuentas/f3b1n-numerar.sql
--
-- F3b-1n · LO QUE CUENTA LA TANDA, antes, con la tanda y después de la vuelta atrás. SOLO LEE. La 2345 da número a las fichas de
-- cliente sin número de QBO y de la autónoma (con la tanda, cambiar es lo esperado: se ve cuántas y hasta qué número) y su vuelta
-- atrás se lo quita y borra sus filas del registro: deshecha, todo tiene que salir igual que antes. Por cuenta y empresa (regla 9),
-- solo esas dos empresas.
select clave, valor from (
  select 0 o, 'cuenta ' || c.account_id || ' · empresa ' || c.company_id || ' · fichas y números' clave,
         count(*)::text || ' fichas, ' || count(c.codigo_cliente)::text || ' con número, el más alto ' || coalesce(max(c.codigo_cliente)::text, '—')
         || ' · ' || md5(string_agg(c.party_id || '|' || coalesce(c.codigo_cliente::text, ''), ',' order by c.party_id)) valor
    from public.conta_cobro_cliente c join public.company co on co.id = c.company_id and co.account_id = c.account_id
   where c.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644')
   group by c.account_id, c.company_id
  union all
  select 1, 'cuenta ' || co.account_id || ' · empresa ' || co.id || ' · registro de números (conta_cliente_numeracion)',
         count(n.id)::text || ' filas · ' || coalesce(md5(string_agg(n.party_id || '|' || n.codigo || '|' || n.como || '|' || n.lote || '|' || coalesce(n.deshecho_at::text, ''), ',' order by n.party_id, n.at, n.codigo)), 'vacío')
    from public.company co left join public.conta_cliente_numeracion n on n.company_id = co.id and n.account_id = co.account_id
   where co.id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644')
   group by co.account_id, co.id
) x order by o, clave;

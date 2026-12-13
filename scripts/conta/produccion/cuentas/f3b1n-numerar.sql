-- scripts/conta/produccion/cuentas/f3b1n-numerar.sql
--
-- F3b-1n · LO QUE CUENTA LA TANDA, antes, con la tanda y después de la vuelta atrás. SOLO LEE. La 2345 da número a las fichas de
-- cliente sin número de QBO y de la autónoma (con la tanda, cambiar es lo esperado: se ve cuántas y hasta qué número) y su vuelta
-- atrás se lo quita y borra sus filas del registro: deshecha, todo tiene que salir igual que antes. Por cuenta y empresa (regla 9),
-- solo esas dos empresas (sin comas en el valor: el comparador parte la línea por la primera y la última coma); y encima, dos huellas de TABLA ENTERA, dicho así (regla 9: salen también con la tabla vacía o sin
-- esas empresas, como en staging, y son más fuertes).
select clave, valor from (
  select -1 o, 'tabla entera (todas las cuentas) · números de cliente de las fichas' clave,
         count(*)::text || ' · ' || coalesce(md5(string_agg(company_id || '|' || party_id || '|' || coalesce(codigo_cliente::text, ''), ',' order by company_id, party_id)), 'vacía') valor
    from public.conta_cobro_cliente
    -- quieta: solo cuenta fichas y su número; los números solo los dan esta tanda, la pantalla (Julio) y el apunte del mes, y el leer de GoCardless de las 01:00 puede añadir fichas: no se lanza a esa hora; si alguien la toca, el ensayo para y se repite
  union all
  select -1, 'tabla entera (todas las cuentas) · registro de números (conta_cliente_numeracion)',
         count(*)::text || ' · ' || coalesce(md5(string_agg(id::text || '|' || codigo || '|' || coalesce(deshecho_at::text, ''), ',' order by id)), 'vacía')
    from public.conta_cliente_numeracion
    -- quieta: el registro solo lo escriben esta tanda, numerar desde la pantalla y el apunte del mes (Julio); si alguien numera a la vez, el ensayo para y se repite
  union all
  select 0, 'cuenta ' || c.account_id || ' · empresa ' || c.company_id || ' · fichas y números',
         count(*)::text || ' fichas · ' || count(c.codigo_cliente)::text || ' con número · el más alto ' || coalesce(max(c.codigo_cliente)::text, '—')
         || ' · ' || md5(string_agg(c.party_id || '|' || coalesce(c.codigo_cliente::text, ''), ',' order by c.party_id)) valor
    from public.conta_cobro_cliente c join public.company co on co.id = c.company_id and co.account_id = c.account_id
   where c.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644')
   group by c.account_id, c.company_id
    -- quieta: solo cuenta fichas y su número; los números solo los dan esta tanda, la pantalla (Julio) y el apunte del mes, y el leer de GoCardless de las 01:00 puede añadir fichas: no se lanza a esa hora; si alguien la toca, el ensayo para y se repite
  union all
  select 1, 'cuenta ' || co.account_id || ' · empresa ' || co.id || ' · registro de números (conta_cliente_numeracion)',
         count(n.id)::text || ' filas · ' || coalesce(md5(string_agg(n.party_id || '|' || n.codigo || '|' || n.como || '|' || n.lote || '|' || coalesce(n.deshecho_at::text, ''), ',' order by n.party_id, n.at, n.codigo)), 'vacío')
    from public.company co left join public.conta_cliente_numeracion n on n.company_id = co.id and n.account_id = co.account_id
   where co.id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644')
   group by co.account_id, co.id
    -- quieta: el registro solo lo escriben esta tanda, numerar desde la pantalla y el apunte del mes (Julio); si alguien numera a la vez, el ensayo para y se repite
) x order by o, clave;

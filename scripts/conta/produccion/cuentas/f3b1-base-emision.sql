-- scripts/conta/produccion/cuentas/f3b1-base-emision.sql
--
-- F3b-1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2130 y la 2140 solo añaden tablas y funciones y cambian una
-- función: los números de cliente, las líneas de factura y las decisiones del banco no se mueven al aplicarse. Huellas de TABLA
-- ENTERA, dicho así (regla 9: es más fuerte; salen también con la tabla vacía, como en staging), y debajo, por cuenta y empresa.
-- Corte fijo: lo escrito antes del 12/12/2026 a las 21:00 de Madrid.
select clave, valor from (
  select 0 o, 'tabla entera (todas las cuentas) · números de cliente de las fichas' clave,
         count(*)::text || ' · ' || coalesce(md5(string_agg(company_id || '|' || party_id || '|' || coalesce(codigo_cliente::text, ''), ',' order by company_id, party_id)), 'vacía') valor
    from public.conta_cobro_cliente where updated_at < timestamptz '2026-12-12 21:00:00+01'
  union all
  select 1, 'tabla entera (todas las cuentas) · líneas de factura (conta_cegid_incidencia)',
         count(*)::text || ' · ' || coalesce(md5(string_agg(id || estado || cliente || total, ',' order by id)), 'vacía')
    from public.conta_cegid_incidencia where mandada_at < timestamptz '2026-12-12 21:00:00+01'
  union all
  select 2, 'tabla entera (todas las cuentas) · decisiones del banco',
         count(*)::text || ' · ' || coalesce(md5(string_agg(company_id || clave || decision || coalesce(concepto, '') || coalesce(cliente::text, ''), '|' order by company_id, clave)), 'vacía')
    from public.conta_banco_decision where at < timestamptz '2026-12-12 21:00:00+01'
  union all
  select 3, 'cuenta ' || account_id || ' · empresa ' || company_id || ' · fichas y números',
         count(*)::text || ' fichas, ' || count(codigo_cliente)::text || ' con número · ' || md5(string_agg(party_id || '|' || coalesce(codigo_cliente::text, ''), ',' order by party_id))
    from public.conta_cobro_cliente where updated_at < timestamptz '2026-12-12 21:00:00+01' group by account_id, company_id
) x order by o, clave;

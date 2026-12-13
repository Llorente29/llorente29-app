-- scripts/conta/produccion/cuentas/f3b2-pantallas.sql
--
-- F3b-2 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 0745 solo añade dos funciones y cambia otras dos: los números de
-- cliente, su registro, las elecciones de concepto y las líneas de factura no se mueven al aplicarse. Huellas de TABLA ENTERA, dicho
-- así (regla 9: es más fuerte; salen también con la tabla vacía, como en staging). Corte fijo: lo escrito antes del 13/12/2026 a las
-- 07:45 de Madrid.
select clave, valor from (
  select 0 o, 'tabla entera (todas las cuentas) · números de cliente de las fichas' clave,
         count(*)::text || ' · ' || coalesce(md5(string_agg(company_id || '|' || party_id || '|' || coalesce(codigo_cliente::text, ''), ',' order by company_id, party_id)), 'vacía') valor
    from public.conta_cobro_cliente where updated_at < timestamptz '2026-12-13 07:45:00+01'
  union all
  select 1, 'tabla entera (todas las cuentas) · registro de la numeración',
         count(*)::text || ' · ' || coalesce(md5(string_agg(id || '|' || codigo || '|' || coalesce(deshecho_at::text, ''), ',' order by id)), 'vacía')
    from public.conta_cliente_numeracion where at < timestamptz '2026-12-13 07:45:00+01'
  union all
  select 2, 'tabla entera (todas las cuentas) · conceptos elegidos de GoCardless',
         count(*)::text || ' · ' || coalesce(md5(string_agg(company_id || que || gc_id || concepto, ',' order by company_id, que, gc_id)), 'vacía')
    from public.conta_cegid_concepto_elegido where at < timestamptz '2026-12-13 07:45:00+01'
  union all
  select 3, 'tabla entera (todas las cuentas) · líneas de factura (conta_cegid_incidencia)',
         count(*)::text || ' · ' || coalesce(md5(string_agg(id || estado || cliente || total, ',' order by id)), 'vacía')
    from public.conta_cegid_incidencia where mandada_at < timestamptz '2026-12-13 07:45:00+01'
) x order by o, clave;

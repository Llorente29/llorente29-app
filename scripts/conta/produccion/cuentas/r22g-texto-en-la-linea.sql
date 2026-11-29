-- scripts/conta/produccion/cuentas/r22g-texto-en-la-linea.sql
--
-- R22g · «Añadir un texto» a una línea · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1725 cambia conta_factura_correccion_guardar (misma firma) y no escribe en ninguna fila. Se mide que no se mueve
-- nada: las correcciones de las facturas de QBO (todas las cuentas juntas y por cuenta, regla 9), cuántas llevan texto
-- (0 antes) y la huella del cuerpo de la función (cambia de b9a30a92… a la de la 1725). Corte fijo: lo creado antes del
-- 29/11/2026 a las 19:00 de Madrid.
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · correcciones de líneas: filas · huella' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', c.id, c.tipo, c.datos::text), ';' order by c.id)), 12), 'ninguna') valor
    from public.conta_factura_correccion c where c.at < timestamptz '2026-11-29 19:00:00+01'
  union all
  select 0, null, 'todas las cuentas · correcciones con texto: filas',
         count(*)::text from public.conta_factura_correccion c where c.datos ? 'texto' and c.at < timestamptz '2026-11-29 19:00:00+01'
  union all
  select 0, null, 'conta_factura_correccion_guardar · md5 del cuerpo',
         md5(p.prosrc) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'conta_factura_correccion_guardar'
  union all
  select 1, c.account_id, 'cuenta ' || c.account_id || ' · correcciones de líneas: filas',
         count(*)::text from public.conta_factura_correccion c where c.at < timestamptz '2026-11-29 19:00:00+01'
   group by c.account_id
) t order by o, account_id, clave;

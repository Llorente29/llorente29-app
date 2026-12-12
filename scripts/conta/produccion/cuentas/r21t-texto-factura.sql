-- scripts/conta/produccion/cuentas/r21t-texto-factura.sql
--
-- R21t · «Texto en la factura» (0506) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0506 no cambia ninguna fila al aplicarse (añade dos columnas y cambia la firma de conta_cegid_elegir_concepto). Se mide
-- que lo elegido y lo apuntado no se mueven: por cuenta (regla 9), cuántos conceptos elegidos hay (y de qué concepto) y
-- cuántas líneas apuntadas (conta_cegid_incidencia) por estado. Y, para que siempre haya medida aunque una base no tenga
-- ninguna fila (staging), los totales de las dos tablas enteras, etiquetados como tales.
-- Corte fijo: lo creado antes del 13/12/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 0 o, 'tabla entera · conceptos elegidos' clave, count(*)::text valor
    from public.conta_cegid_concepto_elegido e where e.at < timestamptz '2026-12-13 00:00:00+01'
  union all
  select 0, 'tabla entera · líneas apuntadas', count(*)::text
    from public.conta_cegid_incidencia i where i.mandada_at < timestamptz '2026-12-13 00:00:00+01'
  union all
  select 1, 'cuenta ' || e.account_id || ' · conceptos elegidos · ' || e.concepto, count(*)::text
    from public.conta_cegid_concepto_elegido e where e.at < timestamptz '2026-12-13 00:00:00+01'
   group by e.account_id, e.concepto
  union all
  select 2, 'cuenta ' || i.account_id || ' · líneas apuntadas · ' || i.estado, count(*)::text
    from public.conta_cegid_incidencia i where i.mandada_at < timestamptz '2026-12-13 00:00:00+01'
   group by i.account_id, i.estado
) t order by o, clave;

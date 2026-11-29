-- scripts/conta/produccion/cuentas/r22b-revision-qbo.sql
--
-- R22 · PR 2 · «Revisar las N facturas» con botones · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda solo añade una tabla nueva (vacía) y dos funciones: no toca lo que ya hay. Se cuenta, de TABLA ENTERA
-- (regla 9: así siempre hay una fila, también en staging) y dicho así, lo que la pantalla usa y la tanda no cambia: los
-- vistos buenos de QBO y lo mandado a Cegid. Corte fijo: lo anterior al 28/11/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'tabla entera · vistos buenos de QBO' clave, count(*)::text valor
    from public.conta_factura_visto_bueno v where v.at < timestamptz '2026-11-28 00:00:00+01'
  union all
  select 2, 'tabla entera · líneas mandadas a Cegid', count(*)::text
    from public.conta_cegid_incidencia i where i.mandada_at < timestamptz '2026-11-28 00:00:00+01'
) t order by o, clave;

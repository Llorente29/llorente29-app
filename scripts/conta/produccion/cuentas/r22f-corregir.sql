-- scripts/conta/produccion/cuentas/r22f-corregir.sql
--
-- R22f · PR 1 · «Corregir» en cada línea de las facturas de QBO · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda solo añade una tabla nueva (vacía) y dos funciones: no toca lo que ya hay. Se cuenta, de TABLA ENTERA
-- (regla 9: así siempre hay una fila, también en staging) y dicho así, lo que la pantalla usa y la tanda no cambia: lo
-- revisado de cada factura, los vistos buenos de QBO, los suplidos y lo mandado a Cegid. Corte fijo: lo anterior al
-- 29/11/2026 a las 00:00 de Madrid.
select clave, valor from (
  select 1 o, 'tabla entera · facturas revisadas' clave, count(*)::text valor
    from public.conta_factura_revision r where r.at < timestamptz '2026-11-29 00:00:00+01'
  union all
  select 2, 'tabla entera · vistos buenos de QBO', count(*)::text
    from public.conta_factura_visto_bueno v where v.at < timestamptz '2026-11-29 00:00:00+01'
  union all
  select 3, 'tabla entera · suplidos marcados', count(*)::text
    from public.conta_factura_suplido s where s.at < timestamptz '2026-11-29 00:00:00+01'
  union all
  select 4, 'tabla entera · líneas mandadas a Cegid', count(*)::text
    from public.conta_cegid_incidencia i where i.mandada_at < timestamptz '2026-11-29 00:00:00+01'
) t order by o, clave;

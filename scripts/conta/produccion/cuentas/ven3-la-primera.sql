-- scripts/conta/produccion/cuentas/ven3-la-primera.sql
--
-- VEN3 · La primera venta en papel y las que ya estaban (20261230T2000 y 2005) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda no escribe en los libros ni en ERP10: solo da por buena una (la escribe después la cola) y cambia el texto de 22 papeles. Por eso las tres salen iguales antes y después.
select clave, valor from (
  -- quieta: corte fijo por el día en que se crearon; la tanda no toca los libros de ventas
  select 1 o, 'ventas en los libros de autónomos · cuántas · céntimos' clave, (select count(*) || ' · ' || coalesce(round(sum(e.total) * 100), 0)::bigint from public.conta_estimacion_emitida e
    where e.fecha >= date '2026-10-01' and e.creado_en < timestamptz '2026-12-30 12:00:00+00') valor
  union all
  -- quieta: corte fijo por el día en que se crearon; la tanda no toca lo que emite Sumied
  select 2, 'facturas emitidas en Sumied · cuántas · céntimos', (select count(*) || ' · ' || coalesce(round(sum(i.total) * 100), 0)::bigint from public.customer_invoice i where i.created_at < timestamptz '2026-12-30 12:00:00+00')
  union all
  -- quieta: los apartados y los que ya dicen que están, vistos antes del corte; la tanda pasa 22 de unos a otros
  select 3, 'papeles de venta en Drive, apartados o en los libros', (select count(*)::text from public.conta_drive_fichero f where (f.texto like 'La ha emitido el propio cliente%' or f.texto like 'Su venta ya está en los libros%') and f.visto_at < timestamptz '2026-12-30 12:00:00+00')
) x order by o;

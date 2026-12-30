-- scripts/conta/produccion/cuentas/ven2-ventas-en-papel.sql
--
-- VEN2 · Las ventas de los clientes que llegan en papel, a sus libros (20261230T1800 y 1810) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda no escribe en los libros ni en ERP10: solo crea la cola y propone. Por eso las tres salen iguales antes y después.
select clave, valor from (
  -- quieta: corte fijo por el día en que se crearon; la tanda no toca los libros de ventas
  select 1 o, 'ventas en los libros de autónomos · cuántas · céntimos' clave, (select count(*) || ' · ' || coalesce(round(sum(e.total) * 100), 0)::bigint from public.conta_estimacion_emitida e
    where e.fecha >= date '2026-10-01' and e.creado_en < timestamptz '2026-12-30 12:00:00+00') valor
  union all
  -- quieta: corte fijo por el día en que se crearon; la tanda no toca lo que emite Sumied
  select 2, 'facturas emitidas en Sumied · cuántas · céntimos', (select count(*) || ' · ' || coalesce(round(sum(i.total) * 100), 0)::bigint from public.customer_invoice i where i.created_at < timestamptz '2026-12-30 12:00:00+00')
  union all
  -- quieta: solo los apartados por ser del propio cliente y vistos antes del corte; la tanda no cambia su texto
  select 3, 'papeles de Drive apartados por ser del propio cliente', (select count(*)::text from public.conta_drive_fichero f where f.texto like 'La ha emitido el propio cliente%' and f.visto_at < timestamptz '2026-12-30 12:00:00+00')
) x order by o;

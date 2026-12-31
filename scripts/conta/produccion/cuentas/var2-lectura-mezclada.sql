-- scripts/conta/produccion/cuentas/var2-lectura-mezclada.sql
--
-- VAR2 · Retirar las lecturas que mezclan varias facturas de un PDF (20261231T0030) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda solo añade una función: no retira ninguna lectura ni separa ningún PDF. Por eso las tres salen iguales antes y después.
select clave, valor from (
  -- quieta: corte fijo por el día en que se vieron, sin los que se reintentan; la tanda no toca ningún fichero
  select 1 o, 'ficheros de Drive vistos, por estado' clave, (select string_agg(x.estado || ' ' || x.n, ' · ' order by x.estado) from (select f.estado, count(*) n from public.conta_drive_fichero f
    where f.visto_at < timestamptz '2026-12-30 23:00:00+00' and f.estado <> 'error' group by f.estado) x) valor
  union all
  -- quieta: corte fijo por el día en que se crearon; la tanda no toca las recibidas
  select 2, 'facturas recibidas · cuántas · céntimos', (select count(*) || ' · ' || coalesce(round(sum(i.grand_total) * 100), 0)::bigint from public.supplier_invoice i where i.created_at < timestamptz '2026-12-30 23:00:00+00')
  union all
  -- quieta: corte fijo por el día en que llegaron
  select 3, 'papeles llegados', (select count(*)::text from public.document_inbox i where i.created_at < timestamptz '2026-12-30 23:00:00+00')
) x order by o;

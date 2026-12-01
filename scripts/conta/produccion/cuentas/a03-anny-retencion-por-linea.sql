-- scripts/conta/produccion/cuentas/a03-anny-retencion-por-linea.sql
--
-- A03 · La retención por línea · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2210 añade customer_invoice_line.withholding_rate_id y cambia cómo se calculan las cifras de una factura (solo si alguna
-- línea lleva su retención; hoy, ninguna). No escribe en ninguna fila. Se mide que no se mueve nada: las facturas de venta
-- (sus cifras), sus líneas y lo emitido por Sumied para las gestorías; con todas las cuentas juntas y las facturas por cuenta
-- (regla 9). Corte fijo: lo creado antes del 01/12/2026 a las 23:00 de Madrid.
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · facturas de venta: filas · huella de sus cifras' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', i.id, i.base, i.tax, i.withholding_amount, i.total, i.status), ';' order by i.id)), 12), 'ninguna') valor
    from public.customer_invoice i where i.created_at < timestamptz '2026-12-01 23:00:00+01'
  union all
  select 0, null, 'todas las cuentas · líneas de facturas de venta: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', l.id, l.amount, l.tax_amount, l.tax_pct), ';' order by l.id)), 12), 'ninguna')
    from public.customer_invoice_line l join public.customer_invoice i on i.id = l.invoice_id where i.created_at < timestamptz '2026-12-01 23:00:00+01'
  union all
  select 0, null, 'todas las cuentas · facturas emitidas por Sumied para una gestoría: filas',
         count(*)::text from public.conta_factura_sumied_emitida e join public.customer_invoice i on i.id = e.invoice_id where i.created_at < timestamptz '2026-12-01 23:00:00+01'
  union all
  select 1, i.account_id, 'cuenta ' || i.account_id || ' · facturas de venta: filas · total',
         count(*) || ' · ' || coalesce(sum(i.total), 0) from public.customer_invoice i where i.created_at < timestamptz '2026-12-01 23:00:00+01'
   group by i.account_id
) t order by o, account_id, clave;

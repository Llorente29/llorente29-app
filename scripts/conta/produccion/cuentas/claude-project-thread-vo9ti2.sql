-- scripts/conta/produccion/cuentas/claude-project-thread-vo9ti2.sql
--
-- TXT1 · Corregir el texto de una factura emitida · LO QUE CUENTA LA TANDA. SOLO LEE.
-- La 0030 solo añade dos funciones: no se mueve nada que exista. Se miden las facturas emitidas por cuenta y sus líneas, con un corte fijo.
select clave, valor from (
  select 1 o, 'cuenta ' || f.account_id || ' · facturas emitidas' clave, count(*)::text valor
    from public.customer_invoice f where f.status = 'emitida' and f.created_at < timestamptz '2026-12-19 00:30:00+01' group by f.account_id
  union all
  select 2, 'todas las cuentas · líneas de facturas emitidas', count(*)::text
    from public.customer_invoice_line l join public.customer_invoice f on f.id = l.invoice_id
   where f.status = 'emitida' and f.created_at < timestamptz '2026-12-19 00:30:00+01'
) x order by o, clave;

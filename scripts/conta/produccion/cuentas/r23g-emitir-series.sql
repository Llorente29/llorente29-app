-- scripts/conta/produccion/cuentas/r23g-emitir-series.sql
--
-- R23g · Emitir con las series de Cegid (20261130T0745) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. SOLO NÚMEROS (T11).
-- Al aplicarse no cambia ningún dato: cambia una función, añade tablas, funciones, una columna, disparadores y un cron. Corte
-- fijo (W06): antes del 30/11/2026 a las 08:00 de Madrid.
--   1. Por cuenta (regla 9): facturas de venta emitidas (no borradores) y lo que suman: no cambia al aplicar.
select clave, valor from (
  select 'cuenta ' || i.account_id || ' · facturas de venta emitidas · número y total' clave, count(*)::text || ' · ' || coalesce(sum(i.total), 0)::text valor
    from public.customer_invoice i
   where i.status <> 'borrador' and i.created_at < timestamptz '2026-11-30 08:00:00+01'
   group by i.account_id
) x order by clave;

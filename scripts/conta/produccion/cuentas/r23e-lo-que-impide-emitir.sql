-- scripts/conta/produccion/cuentas/r23e-lo-que-impide-emitir.sql
--
-- R23e · Lo que impide emitir (20261130T0545) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. SOLO NÚMEROS (T11). Al
-- aplicarse no cambia ningún dato: cambia una función y añade otra. Corte fijo (W06): antes del 30/11/2026 a las 06:00 de
-- Madrid.
--   1. Por cuenta (regla 9): facturas de venta emitidas (no borradores) y lo que suman: no cambia al aplicar.
select clave, valor from (
  select 'cuenta ' || i.account_id || ' · facturas de venta emitidas · número y total' clave, count(*)::text || ' · ' || coalesce(sum(i.total), 0)::text valor
    from public.customer_invoice i
   where i.status <> 'borrador' and i.created_at < timestamptz '2026-11-30 06:00:00+01'
   group by i.account_id
) x order by clave;

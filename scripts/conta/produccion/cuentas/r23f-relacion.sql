-- scripts/conta/produccion/cuentas/r23f-relacion.sql
--
-- R23f · La relación de cobros y facturas (20261130T1600) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. SOLO
-- NÚMEROS (T11). Al aplicarse no cambia ningún dato: una tabla nueva (vacía) y funciones nuevas. Corte fijo (W06): antes
-- del 30/11/2026 a las 16:00 de Madrid.
--   1. Por cuenta (regla 9): facturas de venta emitidas (no borradores) y lo que suman: no cambia al aplicar.
--   2. Por cuenta: líneas mandadas a Cegid y lo que suman: no cambia al aplicar.
select clave, valor from (
  select 1 o, 'cuenta ' || i.account_id || ' · facturas de venta emitidas · número y total' clave, count(*)::text || ' · ' || coalesce(sum(i.total), 0)::text valor
    from public.customer_invoice i
   where i.status <> 'borrador' and i.created_at < timestamptz '2026-11-30 16:00:00+01'
   group by i.account_id
  union all
  select 2, 'cuenta ' || c.account_id || ' · líneas mandadas a Cegid · número y total', count(*)::text || ' · ' || coalesce(sum(c.total), 0)::text
    from public.conta_cegid_incidencia c
   where c.mandada_at < timestamptz '2026-11-30 16:00:00+01'
   group by c.account_id
) x order by o, clave;

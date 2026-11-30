-- scripts/conta/produccion/cuentas/r23d-suplidos.sql
--
-- R23d · Los suplidos (20261129T1850) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. SOLO NÚMEROS (T11). Al
-- aplicarse no cambia ningún dato: una tabla nueva (vacía), una columna nueva (vacía) y funciones. Corte fijo (W06): antes
-- del 29/11/2026 a las 21:00 de Madrid.
--   1. Por cuenta (regla 9): facturas de venta emitidas (no borradores) y lo que suman: no cambia al aplicar.
--   2. Por cuenta: subcuentas 521: no se abre ninguna al aplicar.
select clave, valor from (
  select 1 o, 'cuenta ' || i.account_id || ' · facturas de venta emitidas · número y total' clave, count(*)::text || ' · ' || coalesce(sum(i.total), 0)::text valor
    from public.customer_invoice i
   where i.status <> 'borrador' and i.created_at < timestamptz '2026-11-29 21:00:00+01'
   group by i.account_id
  union all
  select 2, 'cuenta ' || a.account_id || ' · subcuentas 521', count(*)::text
    from public.company_account a
   where a.code like '521%' and a.created_at < timestamptz '2026-11-29 21:00:00+01'
   group by a.account_id
) x order by o, clave;

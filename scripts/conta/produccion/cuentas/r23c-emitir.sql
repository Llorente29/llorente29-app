-- scripts/conta/produccion/cuentas/r23c-emitir.sql
--
-- R23 · PR 3 · «Emitir» (20261129T1654) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. SOLO NÚMEROS (T11). Al
-- aplicarse no cambia ningún dato: una tabla nueva (vacía) y dos funciones. Corte fijo (W06): antes del 29/11/2026 a las
-- 19:00 de Madrid.
--   1. Por cuenta (regla 9): facturas de venta emitidas (no borradores): lo emitido no cambia al aplicar.
--   2. Tabla entera: facturas de QBO emitidas por Sumied (to_jsonb sobre la tabla nueva: antes de la tanda no existe).
select clave, valor from (
  select 1 o, 'cuenta ' || i.account_id || ' · facturas de venta emitidas' clave, count(*)::text valor
    from public.customer_invoice i
   where i.status <> 'borrador' and i.created_at < timestamptz '2026-11-29 19:00:00+01'
   group by i.account_id
  union all
  select 2, 'tabla entera · facturas de QBO emitidas por Sumied',
         -- quieta: la tabla la crea esta tanda y solo la escribe conta_qbo_emitir, que es de esta tanda.
         coalesce((select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'conta_factura_sumied_emitida'), 0)::text
) x order by o, clave;

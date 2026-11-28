-- scripts/conta/produccion/cuentas/r23-facturar-con-sumied.sql
--
-- R23 · PR 1 · «Facturar con Sumied» (20261128T1756) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. SOLO NÚMEROS (T11).
-- Al aplicarse no cambia ningún dato: tres columnas nuevas (vacías) en los ajustes de la gestoría y tres funciones.
--   1. Tabla entera: empresas con «Facturar con Sumied» encendido (to_jsonb: antes de la tanda la columna no existe): ninguna.
--   2. Tabla entera: series de factura con el formato de QBO creadas antes del corte fijo (W06), el 28/11/2026 a las 19:00
--      de Madrid.
select clave, valor from (
  select 1 o, 'tabla entera · con facturar con Sumied encendido' clave,
         -- quieta: la columna la crea esta tanda y solo la escribe conta_facturar_con_sumied, que también es de esta tanda.
         count(*) filter (where to_jsonb(a)->>'factura_sumied_desde' is not null)::text valor
    from public.conta_gestoria_ajustes a
  union all
  select 2, 'tabla entera · series con el formato de QBO', count(*)::text from public.invoice_series
   where formato = '{año}/{serie}/{número}' and created_at < timestamptz '2026-11-28 19:00:00+01'
) x order by o;

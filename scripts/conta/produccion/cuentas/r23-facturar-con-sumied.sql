-- scripts/conta/produccion/cuentas/r23-facturar-con-sumied.sql
--
-- R23 · PR 1 · «Facturar con Sumied» (20261128T1756) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. SOLO NÚMEROS (T11).
-- Al aplicarse no cambia ningún dato: tres columnas nuevas (vacías) en los ajustes de la gestoría y tres funciones.
--   1. Tabla entera: empresas con ajustes de gestoría, y cuántas con «Facturar con Sumied» encendido (to_jsonb: antes de la
--      tanda la columna no existe): ninguna.
--   2. Tabla entera: series de factura con el formato de QBO, y contadores de factura.
select clave, valor from (
  select 1 o, 'tabla entera · ajustes de gestoría' clave, count(*)::text valor from public.conta_gestoria_ajustes
  union all
  select 2, 'tabla entera · con facturar con Sumied encendido', count(*) filter (where to_jsonb(a)->>'factura_sumied_desde' is not null)::text
    from public.conta_gestoria_ajustes a
  union all
  select 3, 'tabla entera · series con el formato de QBO', count(*)::text from public.invoice_series where formato = '{año}/{serie}/{número}'
  union all
  select 4, 'tabla entera · contadores de factura', count(*)::text from public.customer_invoice_counter
) x order by o;

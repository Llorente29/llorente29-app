-- scripts/conta/produccion/cuentas/e5d-facturas-predefinidas.sql
--
-- E5d · Facturas predefinidas por empresa · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Cambia: la tabla que crea
-- la tanda (antes no existe; después, las dos de siempre por empresa, con lo que hace hoy Sumied). No cambian: las
-- empresas, las recibidas y las expedidas, ni sus asientos por serie. Corte fijo: lo creado antes del 09/12/2026 a las
-- 00:00 de Madrid (la tabla nueva, sin corte: es lo que la tanda crea).
select clave, valor from (
  select 1 o, 'empresas' clave, count(*)::text valor from public.company where created_at < timestamptz '2026-12-09 00:00:00+01'
  union all
  select 2, 'recibidas', count(*)::text from public.supplier_invoice where created_at < timestamptz '2026-12-09 00:00:00+01'
  union all
  select 3, 'expedidas', count(*)::text from public.customer_invoice where created_at < timestamptz '2026-12-09 00:00:00+01'
  union all
  select 4, 'asientos de la serie ' || series, count(*)::text from public.journal_entry
   where created_at < timestamptz '2026-12-09 00:00:00+01' group by series
  union all
  -- La tabla la crea la tanda: antes no existe, así que se lee con query_to_xml (solo cuando ya está).
  select 5, 'predefinidas (empresas · filas · por defecto · lo de siempre)', coalesce(case when to_regclass('public.conta_factura_predefinida') is not null then
    (xpath('//s/text()', query_to_xml('select count(distinct company_id) || '' · '' || count(*) || '' · '' || count(*) filter (where por_defecto) || '' · '' ||
       string_agg(distinct tipo || '' '' || serie || '' '' || nombre || '' pago/cobro '' || coalesce(directo_serie::text, ''-''), '' | '') as s from public.conta_factura_predefinida', false, true, '')))[1]::text end, '—') -- quieta: lo que la tanda crea (sin corte a propósito)
) t order by o, clave;

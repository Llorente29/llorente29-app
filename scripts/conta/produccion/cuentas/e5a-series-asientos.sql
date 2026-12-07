-- scripts/conta/produccion/cuentas/e5a-series-asientos.sql
--
-- E5a · Series de asientos por empresa · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Cambian: la tabla de
-- series que crea la tanda (antes no existe; después, las cinco de ERP10 por empresa). No cambian: los asientos (cuántos hay
-- de cada serie), el CHECK de journal_entry.series ni el número de empresas. Corte fijo: lo creado antes del 08/12/2026
-- a las 00:00 de Madrid (la tabla nueva, sin corte: es lo que la tanda crea).
select clave, valor from (
  select 1 o, 'empresas' clave, count(*)::text valor from public.company where created_at < timestamptz '2026-12-08 00:00:00+01'
  union all
  select 2, 'asientos de la serie ' || series, count(*)::text from public.journal_entry
   where created_at < timestamptz '2026-12-08 00:00:00+01' group by series
  union all
  select 3, 'CHECK de journal_entry.series', pg_get_constraintdef(oid) from pg_constraint where conname = 'journal_entry_series_check'
  union all
  -- La tabla la crea la tanda: antes no existe, así que se lee con query_to_xml (solo cuando ya está).
  select 4, 'series por empresa (empresas · filas · nombres)', coalesce(case when to_regclass('public.conta_serie_asiento') is not null then
    (xpath('//s/text()', query_to_xml('select count(distinct company_id) || '' · '' || count(*) || '' · '' ||
       string_agg(distinct codigo || '' '' || descripcion, '' | '') as s from public.conta_serie_asiento', false, true, '')))[1]::text end, '—') -- quieta: lo que la tanda crea (sin corte a propósito)
) t order by o, clave;

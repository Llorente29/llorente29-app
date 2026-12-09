-- scripts/conta/produccion/cuentas/e5e-asignacion-cuentas.sql
--
-- E5e · Asignación de cuentas por empresa · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Cambia: la tabla que crea
-- la tanda (antes no existe; después, 12 casillas por empresa con lo de hoy) y el cuerpo de tres funciones (su md5).
-- No cambian: las empresas, las declaraciones contabilizadas o pagadas, las emitidas ni sus asientos. Corte fijo: lo
-- creado antes del 09/12/2026 a las 00:00 de Madrid (la tabla nueva y los cuerpos, sin corte: es lo que la tanda cambia).
select clave, valor from (
  select 1 o, 'empresas' clave, count(*)::text valor from public.company where created_at < timestamptz '2026-12-09 00:00:00+01'
  union all
  select 2, 'declaraciones (contabilizadas · pagadas)', count(*) filter (where liquidation_entry_id is not null) || ' · ' || count(*) filter (where payment_entry_id is not null)
    from public.tax_return where created_at < timestamptz '2026-12-09 00:00:00+01'
  union all
  select 3, 'expedidas', count(*)::text from public.customer_invoice where created_at < timestamptz '2026-12-09 00:00:00+01'
  union all
  select 4, 'asientos de la serie ' || series, count(*)::text from public.journal_entry
   where created_at < timestamptz '2026-12-09 00:00:00+01' group by series
  union all
  -- Los cuerpos: cambian (quieta: lo que la tanda cambia, sin corte a propósito).
  select 5, 'cuerpo de ' || p.proname, md5(p.prosrc) from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_impuesto_303_contabilizar', 'conta_impuesto_casar_cargo', 'conta_venta_emitir')
  union all
  -- La tabla la crea la tanda: antes no existe, así que se lee con query_to_xml (solo cuando ya está).
  select 6, 'asignación (empresas · filas · con cuenta · lo de hoy)', coalesce(case when to_regclass('public.conta_asignacion_cuenta') is not null then
    (xpath('//s/text()', query_to_xml('select count(distinct company_id) || '' · '' || count(*) || '' · '' || count(subcuenta) || '' · '' ||
       coalesce(string_agg(distinct clave || '' '' || subcuenta, '' | '') filter (where subcuenta is not null), ''-'') as s from public.conta_asignacion_cuenta', false, true, '')))[1]::text end, '—') -- quieta: lo que la tanda crea (sin corte a propósito)
) t order by o, clave;

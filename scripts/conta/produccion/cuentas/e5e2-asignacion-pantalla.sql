-- scripts/conta/produccion/cuentas/e5e2-asignacion-pantalla.sql
--
-- E5e parte 2 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Cambia: la serie y la base de suplidos de la tabla
-- de la 0100 (antes vacías; después, la 4 y la 555…01 de cada empresa con plan) y el cuerpo de dos funciones (su md5).
-- No cambian: las 555, los enlaces de IVA y de retención, el modelo de las 4751, las declaraciones ni los asientos.
-- Corte fijo: lo creado antes del 09/12/2026 a las 00:00 de Madrid (la tabla y los cuerpos, sin corte: es lo que cambia).
select clave, valor from (
  select 1 o, 'subcuentas 555' clave, count(*)::text valor from public.company_account
   where code like '555%' and created_at < timestamptz '2026-12-09 00:00:00+01'
  union all
  select 2, 'enlaces de IVA y de retención', count(*) filter (where entity = 'tax_rate') || ' · ' || count(*) filter (where entity = 'withholding_rate')
    from public.company_account_link where created_at < timestamptz '2026-12-09 00:00:00+01'
  union all
  select 3, '4751 con modelo', coalesce(string_agg(withholding_model || ' ' || code, ' | ' order by withholding_model, code), '-')
    from public.company_account where template_code like '4751%' and withholding_model is not null and created_at < timestamptz '2026-12-09 00:00:00+01'
  union all
  select 4, 'declaraciones (contabilizadas · pagadas)', count(*) filter (where liquidation_entry_id is not null) || ' · ' || count(*) filter (where payment_entry_id is not null)
    from public.tax_return where created_at < timestamptz '2026-12-09 00:00:00+01'
  union all
  select 5, 'asientos de la serie ' || series, count(*)::text from public.journal_entry
   where created_at < timestamptz '2026-12-09 00:00:00+01' group by series
  union all
  -- Los cuerpos: cambian (quieta: lo que la tanda cambia, sin corte a propósito).
  select 6, 'cuerpo de ' || p.proname, md5(p.prosrc) from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_impuesto_303_contabilizar', '_conta_qbo_cuenta_555')
  union all
  -- La serie y la base de suplidos: la tabla la crea la 0100, así que se lee con query_to_xml (solo cuando ya está).
  select 7, 'serie · suplidos (con valor)', coalesce(case when to_regclass('public.conta_asignacion_cuenta') is not null then
    (xpath('//s/text()', query_to_xml('select count(serie) filter (where clave = ''auto_serie'') || '' · '' || count(subcuenta) filter (where clave = ''suplidos'') || '' · '' ||
       coalesce(string_agg(distinct coalesce(serie::text, subcuenta), '' | '') filter (where clave in (''auto_serie'', ''suplidos'')), ''-'') as s from public.conta_asignacion_cuenta', false, true, '')))[1]::text end, '—') -- quieta: lo que la tanda cambia (sin corte a propósito)
) t order by o, clave;

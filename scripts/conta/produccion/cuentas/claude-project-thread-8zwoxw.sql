-- CUO4 · Aprobar y bloquear todo lo que se cobra · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Corte fijo: 21/12/2026 a las 22:00 de Madrid. La tanda no mueve ninguna fila de cobros, notas, aprobaciones ni facturas.
select clave, valor from (
  select 1 o, 'aprobaciones de cobro' clave, count(*)::text valor from public.conta_cuota_aprobacion where aprobada_at < timestamptz '2026-12-21 22:00:00+01'
  union all
  select 2, 'personas que aprueban', count(*)::text from public.conta_cobro_aprobador where puesto_at < timestamptz '2026-12-21 22:00:00+01'
  union all
  select 3, 'notas y recibos del mes (conta_recibo)', count(*)::text || ' · ' || coalesce(sum(total_cent), 0)::text || ' cént.' from public.conta_recibo where preparado_at < timestamptz '2026-12-21 22:00:00+01'
  union all
  select 4, 'cobros con factura (conta_gc_cobro_factura)', count(*)::text from public.conta_gc_cobro_factura where creado_en < timestamptz '2026-12-21 22:00:00+01'
  union all
  select 5, 'trabajos extra', count(*)::text from public.conta_cargo_extra where creado_at < timestamptz '2026-12-21 22:00:00+01'
) x order by o, clave;

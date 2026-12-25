-- CAN1 · Volver a cobrar una nota con el cargo cancelado en GoCardless · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Corte fijo: 25/12/2026 a las 13:00 de Madrid. La tanda no mueve ninguna fila de notas, cobros, aprobaciones ni facturas.
select clave, valor from (
  select 1 o, 'notas y recibos del mes (conta_recibo)' clave, count(*)::text || ' · ' || coalesce(sum(total_cent), 0)::text || ' cént. · a cobrar ' || coalesce(sum(cobrar_cent), 0)::text valor from public.conta_recibo where preparado_at < timestamptz '2026-12-25 13:00:00+01'
  union all
  select 2, 'notas con número', count(*)::text from public.conta_recibo where numero is not null and preparado_at < timestamptz '2026-12-25 13:00:00+01'
  union all
  select 3, 'aprobaciones de cobro', count(*)::text from public.conta_cuota_aprobacion where aprobada_at < timestamptz '2026-12-25 13:00:00+01'
  union all
  select 4, 'cobros con factura (conta_gc_cobro_factura)', count(*)::text from public.conta_gc_cobro_factura where creado_en < timestamptz '2026-12-25 13:00:00+01'
  union all
  select 5, 'trabajos extra', count(*)::text || ' · en pausa ' || count(*) filter (where pausado_at is not null)::text from public.conta_cargo_extra where creado_at < timestamptz '2026-12-25 13:00:00+01'
) x order by o, clave;

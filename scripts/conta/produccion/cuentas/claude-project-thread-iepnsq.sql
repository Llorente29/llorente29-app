-- TE3a · Trabajos extra · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Corte fijo: 20/12/2026 a las 11:30 de Madrid.
-- La tanda añade dos tablas nuevas (0 filas), funciones nuevas y cambia en caliente cuatro funciones de trabajos extra. No mueve ninguna fila.
select clave, valor from (
  select 1 o, 'cargos extra (todas las cuentas)' clave, count(*)::text valor from public.conta_cargo_extra where creado_at < timestamptz '2026-12-20 11:30:00+01'
  union all
  select 2, 'cargos extra «aparte»', count(*)::text from public.conta_cargo_extra where forma = 'aparte' and creado_at < timestamptz '2026-12-20 11:30:00+01'
  union all
  select 3, 'cobros de GoCardless facturados (conta_gc_cobro_factura)', count(*)::text from public.conta_gc_cobro_factura where creado_en < timestamptz '2026-12-20 11:30:00+01'
) x order by o, clave;

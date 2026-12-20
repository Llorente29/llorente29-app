-- TE1 · Trabajos extra · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Corte fijo: 20/12/2026 a las 09:00 de Madrid.
-- La tanda añade columnas con valor por defecto a conta_cargo_extra (0 filas hoy), una a conta_gestoria_ajustes y otra a conta_cobro_cliente,
-- funciones nuevas y cambia en caliente el disparador de la nota de cargos extra. No mueve ninguna fila.
select clave, valor from (
  select 1 o, 'cargos extra (todas las cuentas)' clave, count(*)::text valor from public.conta_cargo_extra where creado_at < timestamptz '2026-12-20 09:00:00+01'
  union all
  select 2, 'empresas con ajustes de gestoría', count(*)::text from public.conta_gestoria_ajustes where updated_at < timestamptz '2026-12-20 09:00:00+01'
  union all
  select 3, 'empresas con aprobadores de cuotas', count(distinct company_id)::text from public.conta_cobro_aprobador where puesto_at < timestamptz '2026-12-20 09:00:00+01'
) x order by o, clave;

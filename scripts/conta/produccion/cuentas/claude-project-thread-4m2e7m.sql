-- TE3d · Trabajos extra por enlace de pago · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Corte fijo: 22/12/2026 a las 18:30 de Madrid.
-- La tanda añade dos columnas, un índice y cuatro funciones, y cambia en caliente dieciséis funciones de trabajos extra y de enlaces de pago; no mueve ninguna fila.
select clave, valor from (
  select 1 o, 'enlaces de pago (todas las cuentas)' clave, count(*)::text valor from public.conta_enlace_pago where created_at < timestamptz '2026-12-22 18:30:00+01'
  union all
  select 2, 'enlaces de pago de una factura', count(*)::text from public.conta_enlace_pago where invoice_id is not null and created_at < timestamptz '2026-12-22 18:30:00+01'
  union all
  select 3, 'enlaces de pago de un recibo', count(*)::text from public.conta_enlace_pago where recibo_id is not null and created_at < timestamptz '2026-12-22 18:30:00+01'
  union all
  select 4, 'cargos extra (todas las cuentas)', count(*)::text from public.conta_cargo_extra where creado_at < timestamptz '2026-12-22 18:30:00+01'
  union all
  select 5, 'cargos extra por enlace', count(*)::text from public.conta_cargo_extra where medio = 'enlace' and creado_at < timestamptz '2026-12-22 18:30:00+01'
  union all
  select 6, 'notas extra (todas las cuentas)', count(*)::text from public.conta_extra_nota where created_at < timestamptz '2026-12-22 18:30:00+01'
) x order by o, clave;

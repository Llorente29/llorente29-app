-- TE2 · Trabajo extra (botón) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Corte fijo: 20/12/2026 a las 10:00 de Madrid.
-- La tanda añade una columna nullable a conta_cargo_extra y una función nueva. No mueve ninguna fila.
select 'cargos extra (todas las cuentas)' as clave, count(*)::text as valor from public.conta_cargo_extra where creado_at < timestamptz '2026-12-20 10:00:00+01';

-- TE2 · Trabajo extra (botón) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda añade una columna nullable a conta_cargo_extra y una función nueva. No mueve ninguna fila.
select 'cargos extra (todas las cuentas)' as clave, count(*)::text as valor from public.conta_cargo_extra;

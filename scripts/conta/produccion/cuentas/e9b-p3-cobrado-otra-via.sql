-- scripts/conta/produccion/cuentas/e9b-p3-cobrado-otra-via.sql
--
-- E9b · paso 3 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda solo añade una función: no escribe en ninguna fila al aplicarse. Se cuenta de TABLA ENTERA (regla 9: así
-- siempre hay una fila, también en staging) lo que esa función rehace y que ninguna lectura mueve a mitad del ensayo:
-- los recibos de antes de 2026-12 (la lectura de cada noche rehace el mes de hoy y el siguiente) y las entradas del
-- banco de antes del 01/12/2026 (ya pasaron todas por K14).
select clave, valor from (
  -- quieta: los recibos de antes de diciembre de 2026 no los rehace nadie (la lectura rehace el mes de hoy y el siguiente,
  -- y la función nueva aún no existe en producción durante el ensayo).
  select 1 o, 'tabla entera · recibos del mes (conta_recibo_control) de antes de 2026-12' clave, count(*)::text valor
    from public.conta_recibo_control where mes < '2026-12'
  union all
  -- quieta: las entradas de antes de diciembre ya pasaron todas por K14 (una pasada las reescribe, pero no las quita ni añade).
  select 2, 'tabla entera · entradas del banco casadas por K14 (conta_banco_cobro) de antes del 01/12/2026', count(*)::text
    from public.conta_banco_cobro where fecha < date '2026-12-01'
) t order by o, clave;

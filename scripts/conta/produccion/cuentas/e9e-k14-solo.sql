-- scripts/conta/produccion/cuentas/e9e-k14-solo.sql
--
-- E9e · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda añade dos columnas que admiten nulos y cambia cuatro funciones: no escribe en ninguna fila. Se cuenta de TABLA
-- ENTERA (regla 9: así siempre hay una fila, también en staging) lo que lee y escribe K14, en lo que ninguna lectura
-- mueve a mitad del ensayo: una pasada de K14 (la app la lanza en cualquier momento) rehace calculado_en y los recibos
-- pagados por el banco, y cada lectura de GoCardless rehace los recibos de este mes y el siguiente; por eso no se cuentan.
select clave, valor from (
  -- quieta: las entradas de antes de diciembre ya pasaron todas por K14 (una pasada las reescribe, pero no las quita ni añade).
  select 1 o, 'tabla entera · entradas del banco casadas por K14 (conta_banco_cobro) de antes del 01/12/2026' clave, count(*)::text valor
    from public.conta_banco_cobro where fecha < date '2026-12-01'
  union all
  -- quieta: una fila por empresa que conecta GoCardless; solo cambia al conectar una empresa nueva, no en ninguna lectura.
  select 2, 'tabla entera · conexiones de GoCardless (conta_cobro_gocardless)', count(*)::text
    from public.conta_cobro_gocardless
  union all
  -- quieta: los recibos de antes de diciembre de 2026 no los rehace nadie (la lectura rehace el mes de hoy y el siguiente).
  select 3, 'tabla entera · recibos del mes (conta_recibo_control) de antes de 2026-12', count(*)::text
    from public.conta_recibo_control where mes < '2026-12'
) t order by o, clave;

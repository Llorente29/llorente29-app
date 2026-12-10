-- scripts/conta/produccion/cuentas/e9e-k14-solo.sql
--
-- E9e · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda añade dos columnas que admiten nulos y cambia cuatro funciones: no escribe en ninguna fila. Se cuenta de TABLA
-- ENTERA (regla 9: así siempre hay una fila, también en staging) lo que lee y escribe K14, con un corte fijo (antes del
-- 10/12/2026 a las 14:00 de Madrid): lo que pase a mitad del ensayo no cuenta.
select clave, valor from (
  select 1 o, 'tabla entera · entradas del banco casadas por K14 (conta_banco_cobro) calculadas antes del corte' clave, count(*)::text valor
    from public.conta_banco_cobro where calculado_en < timestamptz '2026-12-10 14:00:00+01'
  union all
  select 2, 'tabla entera · recibos de GoCardless pagados por el banco (conta_banco_cobro_recibo)', count(*)::text
    from public.conta_banco_cobro_recibo
  union all
  select 3, 'tabla entera · conexiones de GoCardless (conta_cobro_gocardless)', count(*)::text
    from public.conta_cobro_gocardless
  union all
  select 4, 'tabla entera · recibos del mes (conta_recibo_control) igualados antes del corte', count(*)::text
    from public.conta_recibo_control where igualado_at < timestamptz '2026-12-10 14:00:00+01'
) t order by o, clave;

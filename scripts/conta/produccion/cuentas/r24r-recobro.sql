-- scripts/conta/produccion/cuentas/r24r-recobro.sql
--
-- R24r · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda solo añade (tres tablas del recobro, vacías, y sus funciones): no escribe en nada que exista. Se cuenta de
-- TABLA ENTERA (regla 9: así siempre hay una fila, también en staging) lo que lee el motor y no tiene que moverse, con un
-- corte fijo (antes del 10/12/2026 a las 00:00 de Madrid): lo que entre a mitad del ensayo no cuenta.
select clave, valor from (
  select 1 o, 'tabla entera · recibos del mes (conta_recibo_control) igualados antes del corte' clave, count(*)::text valor
    from public.conta_recibo_control where igualado_at < timestamptz '2026-12-10 00:00:00+01'
  union all
  select 2, 'tabla entera · cuotas de GoCardless devueltas o sin cargo desde el 01/11', count(*)::text
    from public.conta_gc_cobro where fecha >= date '2026-11-01' and fecha < date '2026-12-10'
      and estado in ('failed', 'charged_back', 'late_failure_settled', 'chargeback_settled', 'cancelled', 'customer_approval_denied')
) t order by o, clave;

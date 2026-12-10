-- scripts/conta/produccion/cuentas/e9b-recibos-y-cobros.sql
--
-- E9b · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda solo añade una función que lee: no escribe en nada. Se cuenta de TABLA ENTERA (regla 9: así siempre hay una
-- fila, también en staging) lo que lee la pantalla y no tiene que moverse, con un corte fijo (antes del 10/12/2026 a las
-- 06:00 de Madrid): lo que entre a mitad del ensayo no cuenta.
select clave, valor from (
  select 1 o, 'tabla entera · recibos del mes (conta_recibo_control) igualados antes del corte' clave, count(*)::text valor
    from public.conta_recibo_control where igualado_at < timestamptz '2026-12-10 06:00:00+01'
  union all
  select 2, 'tabla entera · historial de los recibos (conta_recibo_control_evento) antes del corte', count(*)::text
    from public.conta_recibo_control_evento where cuando < timestamptz '2026-12-10 06:00:00+01'
  union all
  select 3, 'tabla entera · facturas atadas a un cobro de GoCardless (conta_gc_cobro_factura) antes del corte', count(*)::text
    from public.conta_gc_cobro_factura where creado_en < timestamptz '2026-12-10 06:00:00+01'
) t order by o, clave;

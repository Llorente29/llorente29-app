-- scripts/conta/produccion/cuentas/r24c-recobro.sql
--
-- R24 · paso 3 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda añade una columna a conta_banco_cobro_tarjeta y la rellena con la referencia «WEB…» del abono del TPV; las
-- tablas del recobro nacen vacías. Se cuenta de TABLA ENTERA (regla 9: así siempre hay una fila, también en staging), con
-- un corte fijo (creado antes del 30/11/2026 a las 12:00 de Madrid): lo que se cargue a mitad del ensayo no cuenta.
select clave, valor from (
  select 1 o, 'tabla entera · pagos con tarjeta (conta_banco_cobro_tarjeta)' clave, count(*)::text valor from public.conta_banco_cobro_tarjeta where creado_en < timestamptz '2026-11-30 12:00:00+01'
  union all
  select 2, 'tabla entera · pagos con tarjeta con su abono en el banco', count(*)::text from public.conta_banco_cobro_tarjeta where movement_id is not null and creado_en < timestamptz '2026-11-30 12:00:00+01'
) t order by o, clave;

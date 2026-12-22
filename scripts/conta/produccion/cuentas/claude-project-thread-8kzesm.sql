-- 8kzesm · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda cambia el texto de dos filas y no mueve ninguna.
select clave, valor from (
  select 1 o, 'ajustes de envío de facturas' clave, count(*)::text valor from public.conta_envio_facturas_ajuste -- quieta: una fila por empresa, solo crece al encender el envío de una empresa nueva
  union all
  select 2, 'envíos de facturas hasta el 22/12', count(*)::text from public.conta_factura_envio where creado_at < timestamptz '2026-12-22 12:00:00+01'
) x order by o, clave;

-- scripts/conta/produccion/cuentas/btgor2-fecha-operacion.sql
--
-- btgor2 · Fecha de operación de las facturas emitidas · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2100 añade una
-- columna vacía, su CHECK y su disparador, y cambia seis funciones por texto medido: no escribe filas al aplicarse, así que todo
-- esto sale igual antes y después, y con su vuelta atrás. Corte: 17/12 a las 21:00 (Madrid).
select clave, valor from (
  select 0 o, 'facturas emitidas (no borrador) hasta el corte: filas' clave, count(*)::text valor
    from public.customer_invoice ci where ci.status <> 'borrador' and ci.created_at < timestamptz '2026-12-17 21:00:00+01'
  union all
  select 1, 'libro de IVA, expedidas de facturas de venta hasta el corte: con fecha de operación', count(*) filter (where v.operation_date is not null)::text
    from public.vat_book_entry v where v.book = 'issued' and v.source_type = 'customer_invoice' and v.created_at < timestamptz '2026-12-17 21:00:00+01'
  union all
  select 2, 'registros de VeriFactu hasta el corte: con fecha de operación', count(*) filter (where r.fecha_operacion is not null)::text
    from public.verifactu_registro r where r.generado_at < timestamptz '2026-12-17 21:00:00+01'
) t order by o, clave;

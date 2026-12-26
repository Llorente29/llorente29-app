-- scripts/conta/produccion/cuentas/claude-project-thread-ek8c0r.sql
--
-- TIEMPOS · La tanda cambia políticas de lectura, no filas. SOLO LEE y solo recuentos (T11). Con corte de fecha, para que lo que entra solo no pare el
-- ensayo: antes y después tiene que salir lo mismo.
select clave, valor from (
  select 1 o, 'recibidas de antes del 26/12' clave, count(*)::text valor from public.supplier_invoice where created_at < timestamptz '2026-12-26 07:00:00+00'
  union all select 2, 'tablas de la tanda con su seguridad por filas puesta (de 27)', count(*)::text from pg_class
    where relnamespace = 'public'::regnamespace and relrowsecurity and relname in ('bank_activity_log', 'bank_match', 'bank_match_item', 'bank_movement', 'compliance_document', 'conta_cegid_cliente',
      'conta_cegid_factura', 'conta_estimacion_emitida', 'conta_estimacion_linea', 'conta_factura_envio', 'conta_gc_cobro', 'conta_gc_cobro_factura', 'conta_recibo', 'customer_invoice_event',
      'customer_invoice_line', 'customer_invoice_suplido', 'external_send', 'journal_entry_document', 'supplier', 'supplier_invoice', 'supplier_invoice_auto', 'supplier_invoice_change',
      'supplier_invoice_expense', 'supplier_invoice_line', 'supplier_invoice_payment', 'supplier_invoice_receipt', 'supplier_invoice_tax')
) t order by o;

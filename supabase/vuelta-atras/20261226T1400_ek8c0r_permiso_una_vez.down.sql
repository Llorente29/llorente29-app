-- Vuelta atrás de la 1400 (ek8c0r): las políticas de lectura, como estaban (el permiso, fila a fila), y sin el índice nuevo.
-- cambia: las mismas 27 de la migración. No toca datos.
set local lock_timeout = '20s';

-- Los 27 candados, todos a la vez o ninguno, sin esperar con unos cogidos: con gente usando Sumied, cogerlos de uno en uno se cruza con una consulta que
-- lee varias de estas tablas (abrazo mortal, visto en staging el 26/12). Si alguna está ocupada se sueltan todos y se prueba otra vez, hasta 60 s.
do $$ declare i int := 0; begin
  loop
    begin
      lock table public.bank_activity_log, public.bank_match, public.bank_match_item, public.bank_movement, public.compliance_document, 
        public.conta_cegid_cliente, public.conta_cegid_factura, public.conta_estimacion_emitida, public.conta_estimacion_linea, public.conta_factura_envio, 
        public.conta_gc_cobro, public.conta_gc_cobro_factura, public.conta_recibo, public.customer_invoice_event, public.customer_invoice_line, 
        public.customer_invoice_suplido, public.external_send, public.journal_entry_document, public.supplier, public.supplier_invoice, 
        public.supplier_invoice_auto, public.supplier_invoice_change, public.supplier_invoice_expense, public.supplier_invoice_line, public.supplier_invoice_payment, 
        public.supplier_invoice_receipt, public.supplier_invoice_tax in access exclusive mode nowait;
      exit;
    exception when lock_not_available then
      i := i + 1;
      if i >= 300 then raise exception 'No he podido coger las tablas en 60 s: hay algo largo en marcha. No se ha cambiado nada; prueba otra vez.'; end if;
      perform pg_sleep(0.2);
    end;
  end loop;
end $$;

drop index if exists public.supplier_invoice_numero_clave;

drop policy if exists bank_activity_log_select on public.bank_activity_log;
create policy bank_activity_log_select on public.bank_activity_log for select
  using ((select public.belongs_to_account(bank_activity_log.account_id)));
drop policy if exists bank_match_select on public.bank_match;
create policy bank_match_select on public.bank_match for select
  using ((select public.belongs_to_account(bank_match.account_id)));
drop policy if exists bank_match_item_select on public.bank_match_item;
create policy bank_match_item_select on public.bank_match_item for select
  using ((select public.belongs_to_account(bank_match_item.account_id)));
drop policy if exists bank_movement_select on public.bank_movement;
create policy bank_movement_select on public.bank_movement for select
  using ((select public.belongs_to_account(bank_movement.account_id)));
drop policy if exists compliance_document_select on public.compliance_document;
create policy compliance_document_select on public.compliance_document for select
  using (public.belongs_to_account(account_id));
drop policy if exists conta_cegid_cliente_leer on public.conta_cegid_cliente;
create policy conta_cegid_cliente_leer on public.conta_cegid_cliente for select to authenticated
  using (public.belongs_to_account(account_id));
drop policy if exists conta_cegid_factura_leer on public.conta_cegid_factura;
create policy conta_cegid_factura_leer on public.conta_cegid_factura for select to authenticated
  using (public.belongs_to_account(account_id));
drop policy if exists conta_estimacion_emitida_leer on public.conta_estimacion_emitida;
create policy conta_estimacion_emitida_leer on public.conta_estimacion_emitida for select to authenticated
  using (public.belongs_to_account(account_id));
drop policy if exists conta_estimacion_linea_leer on public.conta_estimacion_linea;
create policy conta_estimacion_linea_leer on public.conta_estimacion_linea for select to authenticated
  using (public.belongs_to_account(account_id));
drop policy if exists conta_factura_envio_leer on public.conta_factura_envio;
create policy conta_factura_envio_leer on public.conta_factura_envio for select to authenticated
  using (public.belongs_to_account(account_id));
drop policy if exists conta_gc_cobro_leer on public.conta_gc_cobro;
create policy conta_gc_cobro_leer on public.conta_gc_cobro for select to authenticated
  using (public.belongs_to_account(account_id));
drop policy if exists conta_gc_cobro_factura_leer on public.conta_gc_cobro_factura;
create policy conta_gc_cobro_factura_leer on public.conta_gc_cobro_factura for select to authenticated
  using (public.belongs_to_account(account_id));
drop policy if exists conta_recibo_leer on public.conta_recibo;
create policy conta_recibo_leer on public.conta_recibo for select to authenticated
  using (public.belongs_to_account(account_id));
drop policy if exists customer_invoice_event_leer on public.customer_invoice_event;
create policy customer_invoice_event_leer on public.customer_invoice_event for select to authenticated
  using (public.belongs_to_account(account_id));
drop policy if exists customer_invoice_line_leer on public.customer_invoice_line;
create policy customer_invoice_line_leer on public.customer_invoice_line for select to authenticated
  using (public.belongs_to_account(account_id));
drop policy if exists customer_invoice_suplido_leer on public.customer_invoice_suplido;
create policy customer_invoice_suplido_leer on public.customer_invoice_suplido for select to authenticated
  using (public.belongs_to_account(account_id));
drop policy if exists external_send_read on public.external_send;
create policy external_send_read on public.external_send for select
  using (account_id = any (public.current_user_account_ids()));
drop policy if exists journal_entry_document_read on public.journal_entry_document;
create policy journal_entry_document_read on public.journal_entry_document for select
  using (account_id = any (public.current_user_account_ids()));
drop policy if exists supplier_select on public.supplier;
create policy supplier_select on public.supplier for select
  using (public.belongs_to_account(account_id));
drop policy if exists supplier_invoice_all on public.supplier_invoice;
create policy supplier_invoice_all on public.supplier_invoice for all
  using (public.belongs_to_account(account_id))
  with check (public.belongs_to_account(account_id));
drop policy if exists supplier_invoice_auto_leer on public.supplier_invoice_auto;
create policy supplier_invoice_auto_leer on public.supplier_invoice_auto for select to authenticated
  using (public.belongs_to_account(account_id));
drop policy if exists supplier_invoice_change_leer on public.supplier_invoice_change;
create policy supplier_invoice_change_leer on public.supplier_invoice_change for select to authenticated
  using (public.belongs_to_account(account_id));
drop policy if exists supplier_invoice_expense_leer on public.supplier_invoice_expense;
create policy supplier_invoice_expense_leer on public.supplier_invoice_expense for select to authenticated
  using (public.belongs_to_account(account_id));
drop policy if exists supplier_invoice_line_all on public.supplier_invoice_line;
create policy supplier_invoice_line_all on public.supplier_invoice_line for all
  using (exists (select 1 from public.supplier_invoice si where si.id = supplier_invoice_line.supplier_invoice_id and public.belongs_to_account(si.account_id)))
  with check (exists (select 1 from public.supplier_invoice si where si.id = supplier_invoice_line.supplier_invoice_id and public.belongs_to_account(si.account_id)));
drop policy if exists supplier_invoice_payment_leer on public.supplier_invoice_payment;
create policy supplier_invoice_payment_leer on public.supplier_invoice_payment for select to authenticated
  using (public.belongs_to_account(account_id));
drop policy if exists supplier_invoice_receipt_all on public.supplier_invoice_receipt;
create policy supplier_invoice_receipt_all on public.supplier_invoice_receipt for all
  using (exists (select 1 from public.supplier_invoice si where si.id = supplier_invoice_receipt.supplier_invoice_id and public.belongs_to_account(si.account_id)))
  with check (exists (select 1 from public.supplier_invoice si where si.id = supplier_invoice_receipt.supplier_invoice_id and public.belongs_to_account(si.account_id)));
drop policy if exists supplier_invoice_tax_read on public.supplier_invoice_tax;
create policy supplier_invoice_tax_read on public.supplier_invoice_tax for select
  using (account_id = any (public.current_user_account_ids()));

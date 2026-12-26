-- Vuelta atrás de la 1400 (ek8c0r): las políticas de lectura, como estaban (el permiso, fila a fila), y sin el índice nuevo.
-- cambia: las mismas 27 de la migración. No toca datos.
set local lock_timeout = '20s';

-- Los 27 candados, en menos de 0,9 s o ninguno. Con gente usando Sumied, cogerlos de uno en uno sin tope se cruza con una consulta que lee varias de
-- estas tablas (abrazo mortal, visto en staging el 26/12), y pedirlos sin esperar nada muchas veces no los consigue (dos ensayos en producción, el 26/12). Postgres
-- busca los abrazos cuando alguien lleva 1 s esperando: soltándolo todo antes, no llega a matar la consulta de nadie. Se deja un segundo de aire y se
-- prueba otra vez, hasta 90 veces.
do $$ declare i int := 0; t text; fin timestamptz; begin
  loop
    begin
      fin := clock_timestamp() + interval '900 milliseconds';
      foreach t in array array[
      'bank_activity_log', 'bank_match', 'bank_match_item', 'bank_movement', 'compliance_document', 'conta_cegid_cliente', 'conta_cegid_factura',
      'conta_estimacion_emitida', 'conta_estimacion_linea', 'conta_factura_envio', 'conta_gc_cobro', 'conta_gc_cobro_factura', 'conta_recibo',
      'customer_invoice_event', 'customer_invoice_line', 'customer_invoice_suplido', 'external_send', 'journal_entry_document', 'supplier',
      'supplier_invoice', 'supplier_invoice_auto', 'supplier_invoice_change', 'supplier_invoice_expense', 'supplier_invoice_line',
      'supplier_invoice_payment', 'supplier_invoice_receipt', 'supplier_invoice_tax'] loop
        perform set_config('lock_timeout', greatest(1, floor(extract(epoch from fin - clock_timestamp()) * 1000))::int || 'ms', true);
        execute format('lock table public.%I in access exclusive mode', t);
      end loop;
      exit;
    exception when lock_not_available or deadlock_detected then
      i := i + 1;
      if i >= 90 then raise exception 'No he podido coger las tablas en 90 intentos (la ocupada: %): hay algo largo en marcha. No se ha cambiado nada; prueba otra vez.', t; end if;
      perform pg_sleep(1);
    end;
  end loop;
  perform set_config('lock_timeout', '20s', true);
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

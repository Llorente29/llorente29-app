-- supabase/migrations/20261226T1400_ek8c0r_permiso_una_vez.sql
-- cambia: public.bank_activity_log · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.bank_match · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.bank_match_item · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.bank_movement · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.compliance_document · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.conta_cegid_cliente · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.conta_cegid_factura · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.conta_estimacion_emitida · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.conta_estimacion_linea · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.conta_factura_envio · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.conta_gc_cobro · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.conta_gc_cobro_factura · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.conta_recibo · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.customer_invoice_event · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.customer_invoice_line · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.customer_invoice_suplido · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.external_send · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.journal_entry_document · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.supplier · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.supplier_invoice · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.supplier_invoice_auto · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.supplier_invoice_change · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.supplier_invoice_expense · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.supplier_invoice_line · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.supplier_invoice_payment · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.supplier_invoice_receipt · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
-- cambia: public.supplier_invoice_tax · prueba: supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
--
-- TIEMPOS · EL PERMISO SE COMPRUEBA UNA VEZ POR CONSULTA, NO FILA A FILA. Las políticas de lectura de estas 27 tablas llamaban a
-- belongs_to_account(account_id), o a current_user_account_ids() suelta, en CADA fila: unos 0,1 ms por fila. Medido el 26/12 en una base local con un
-- despacho inventado de 256 clientes: contar 38.600 recibidas, 3,9 s; las 38.600 emitidas, que ya lo comprueban una vez, 0,01 s.
--
-- Pasan a «account_id = any ((select current_user_account_ids())::uuid[])», como customer_invoice o journal_entry. DEJAN VER LO MISMO: belongs_to_account es
-- esa misma lista más «o es superadmin de la plataforma», y para el superadmin la lista ya son todas las cuentas. account_id es obligatorio en
-- todas. La prueba compara, tabla a tabla y con varios usuarios, lo que ve cada uno con la de antes y con la nueva.
-- CAMBIA: la política de cada tabla, con el mismo nombre, la misma orden y los mismos roles. acc_limite (quién ve qué empresa) no se toca. De supplier
-- y compliance_document, solo la de lectura.
-- AÑADE: un índice en supplier_invoice para buscar una factura repetida por su número (_conta_numero_clave), que hoy recorre todas las del despacho.
-- No toca ni una fila. Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1400_ek8c0r_permiso_una_vez.down.sql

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

create index if not exists supplier_invoice_numero_clave on public.supplier_invoice (account_id, public._conta_numero_clave(invoice_number));

drop policy if exists bank_activity_log_select on public.bank_activity_log;
create policy bank_activity_log_select on public.bank_activity_log for select
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists bank_match_select on public.bank_match;
create policy bank_match_select on public.bank_match for select
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists bank_match_item_select on public.bank_match_item;
create policy bank_match_item_select on public.bank_match_item for select
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists bank_movement_select on public.bank_movement;
create policy bank_movement_select on public.bank_movement for select
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists compliance_document_select on public.compliance_document;
create policy compliance_document_select on public.compliance_document for select
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_cegid_cliente_leer on public.conta_cegid_cliente;
create policy conta_cegid_cliente_leer on public.conta_cegid_cliente for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_cegid_factura_leer on public.conta_cegid_factura;
create policy conta_cegid_factura_leer on public.conta_cegid_factura for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_estimacion_emitida_leer on public.conta_estimacion_emitida;
create policy conta_estimacion_emitida_leer on public.conta_estimacion_emitida for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_estimacion_linea_leer on public.conta_estimacion_linea;
create policy conta_estimacion_linea_leer on public.conta_estimacion_linea for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_factura_envio_leer on public.conta_factura_envio;
create policy conta_factura_envio_leer on public.conta_factura_envio for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_gc_cobro_leer on public.conta_gc_cobro;
create policy conta_gc_cobro_leer on public.conta_gc_cobro for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_gc_cobro_factura_leer on public.conta_gc_cobro_factura;
create policy conta_gc_cobro_factura_leer on public.conta_gc_cobro_factura for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists conta_recibo_leer on public.conta_recibo;
create policy conta_recibo_leer on public.conta_recibo for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists customer_invoice_event_leer on public.customer_invoice_event;
create policy customer_invoice_event_leer on public.customer_invoice_event for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists customer_invoice_line_leer on public.customer_invoice_line;
create policy customer_invoice_line_leer on public.customer_invoice_line for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists customer_invoice_suplido_leer on public.customer_invoice_suplido;
create policy customer_invoice_suplido_leer on public.customer_invoice_suplido for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists external_send_read on public.external_send;
create policy external_send_read on public.external_send for select
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists journal_entry_document_read on public.journal_entry_document;
create policy journal_entry_document_read on public.journal_entry_document for select
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists supplier_select on public.supplier;
create policy supplier_select on public.supplier for select
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists supplier_invoice_all on public.supplier_invoice;
create policy supplier_invoice_all on public.supplier_invoice for all
  using (account_id = any ((select public.current_user_account_ids())::uuid[]))
  with check (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists supplier_invoice_auto_leer on public.supplier_invoice_auto;
create policy supplier_invoice_auto_leer on public.supplier_invoice_auto for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists supplier_invoice_change_leer on public.supplier_invoice_change;
create policy supplier_invoice_change_leer on public.supplier_invoice_change for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists supplier_invoice_expense_leer on public.supplier_invoice_expense;
create policy supplier_invoice_expense_leer on public.supplier_invoice_expense for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists supplier_invoice_line_all on public.supplier_invoice_line;
create policy supplier_invoice_line_all on public.supplier_invoice_line for all
  using (exists (select 1 from public.supplier_invoice si where si.id = supplier_invoice_line.supplier_invoice_id and si.account_id = any ((select public.current_user_account_ids())::uuid[])))
  with check (exists (select 1 from public.supplier_invoice si where si.id = supplier_invoice_line.supplier_invoice_id and si.account_id = any ((select public.current_user_account_ids())::uuid[])));
drop policy if exists supplier_invoice_payment_leer on public.supplier_invoice_payment;
create policy supplier_invoice_payment_leer on public.supplier_invoice_payment for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
drop policy if exists supplier_invoice_receipt_all on public.supplier_invoice_receipt;
create policy supplier_invoice_receipt_all on public.supplier_invoice_receipt for all
  using (exists (select 1 from public.supplier_invoice si where si.id = supplier_invoice_receipt.supplier_invoice_id and si.account_id = any ((select public.current_user_account_ids())::uuid[])))
  with check (exists (select 1 from public.supplier_invoice si where si.id = supplier_invoice_receipt.supplier_invoice_id and si.account_id = any ((select public.current_user_account_ids())::uuid[])));
drop policy if exists supplier_invoice_tax_read on public.supplier_invoice_tax;
create policy supplier_invoice_tax_read on public.supplier_invoice_tax for select
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));

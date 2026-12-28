-- supabase/vuelta-atras/20261229T0110_4tkmw3_mon1_openai_qbo.down.sql
--
-- MON1 · Las de OpenAI de QBO, como estaban, ANTES que la vuelta atrás de la 0100. Si alguna ya está contabilizada, no se deshace nada: su asiento está en los libros.
do $$
declare b record; n int;
begin
  if to_regclass('public.conta_respaldo_4tkmw3_openai') is null then return; end if;
  select count(*) into n from public.conta_respaldo_4tkmw3_openai z join public.journal_entry e on e.source_type = 'supplier_invoice' and e.source_id = z.id and e.status = 'validado' where z.tabla = 'supplier_invoice';
  if n > 0 then raise exception 'MON1: % factura(s) de OpenAI ya contabilizada(s): no se deshace.', n; end if;
  for b in select * from public.conta_respaldo_4tkmw3_openai loop
    if b.tabla = 'supplier' then
      update public.supplier set country_code = b.antes ->> 'country_code', tax_id_type = b.antes ->> 'tax_id_type' where id = b.id;
    elsif b.tabla = 'document_inbox' then
      update public.document_inbox set status = b.antes ->> 'status', reason = b.antes ->> 'reason', supplier_invoice_id = null, updated_at = now() where id = b.id;
    elsif b.antes is not null then
      -- Vuelven a los 20 de la lectura, escritos como estaban (20, no 20.00): la cuenta los compara como texto.
      update public.supplier_invoice_tax set base = 20, vat_amount = 0 where supplier_invoice_id = b.id;
      update public.supplier_invoice_line set unit_price = 20, line_amount = 20 where supplier_invoice_id = b.id;
      update public.supplier_invoice set grand_total = 20, tax_base_total = 20, tax_total = 0,
             vat_operation = b.antes ->> 'vat_operation', notes = b.antes ->> 'notes', before_start_answer = null, before_start_answered_at = null, before_start_answered_by_name = null, updated_at = now()
       where id = b.id;
    end if;
  end loop;
  delete from public.conta_recibida_moneda m using public.conta_respaldo_4tkmw3_openai z where z.tabla = 'supplier_invoice' and m.invoice_id = z.id;
  -- La que se creó, fuera (su documento ya ha vuelto a «Descartado»).
  delete from public.document_activity a using public.conta_respaldo_4tkmw3_openai z where z.tabla = 'supplier_invoice' and z.antes is null and a.supplier_invoice_id = z.id;
  delete from public.supplier_invoice v using public.conta_respaldo_4tkmw3_openai z where z.tabla = 'supplier_invoice' and z.antes is null and v.id = z.id;
end $$;
set constraints all immediate;
drop table if exists public.conta_respaldo_4tkmw3_openai;

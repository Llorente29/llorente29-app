-- supabase/vuelta-atras/20261213T1222_pdf1_pdf_de_las_54_por_rehacer.down.sql
--
-- Vuelta atrás de la 1222 (PDF1): las 54 facturas de noviembre con retención de la autónoma vuelven a apuntar a su PDF de
-- antes (el del signo dibujado; el archivo sigue en el almacén) y el documento de su asiento, al de antes (fuera el que haya
-- puesto un PDF rehecho); fuera los «PDF por rehacer» de su lote y, después, la tabla de respaldo. Un PDF rehecho después de
-- la 1222 se queda en el almacén, sin que nada lo apunte.

alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;

do $$
declare v_lote uuid;
begin
  select x.lote into v_lote from public.conta_respaldo_pdf1_pdf x where x.tabla = 'customer_invoice' limit 1;
  if v_lote is null then raise notice 'PDF1 · vuelta atrás: el respaldo está vacío: no hay nada que deshacer.'; return; end if;

  -- Su historial: fuera los «PDF por rehacer» de su lote.
  delete from public.customer_invoice_event ev
   using public.conta_respaldo_pdf1_pdf x
   where x.tabla = 'customer_invoice' and ev.invoice_id = x.fila and ev.kind = 'pdf_por_rehacer' and ev.detail->>'lote' = v_lote::text;

  -- El documento del asiento: el de antes (fuera el que haya puesto un PDF rehecho).
  delete from public.journal_entry_document d
   using public.customer_invoice i, public.conta_respaldo_pdf1_pdf x
   where x.tabla = 'customer_invoice' and i.id = x.fila and d.entry_id = i.entry_id and d.kind = 'factura_expedida';
  insert into public.journal_entry_document
  select (jsonb_populate_record(null::public.journal_entry_document, x.antes)).*
    from public.conta_respaldo_pdf1_pdf x where x.tabla = 'journal_entry_document';

  -- Las facturas: su PDF de antes.
  update public.customer_invoice i set
    pdf_path = x.antes->>'pdf_path', pdf_sha256 = x.antes->>'pdf_sha256', pdf_bytes = (x.antes->>'pdf_bytes')::int, updated_at = now()
    from public.conta_respaldo_pdf1_pdf x
   where x.tabla = 'customer_invoice' and i.id = x.fila;
end $$;

alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;

drop table if exists public.conta_respaldo_pdf1_pdf;

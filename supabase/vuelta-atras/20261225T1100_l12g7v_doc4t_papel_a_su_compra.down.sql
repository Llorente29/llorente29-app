-- supabase/vuelta-atras/20261225T1100_l12g7v_doc4t_papel_a_su_compra.down.sql
--
-- Vuelta atrás de la 1100 (DOC4T): las 32 compras, otra vez sin documento; las 9 que entraron, fuera; los 48 ficheros de octubre, apartados como
-- estaban; y las dos carpetas, desde el 01/11. Los documentos subidos no se borran. Si alguien ha cambiado después el documento de una compra o el
-- estado de una llegada, o alguna de las 9 ya está guardada en los libros o subida a Cegid, para y no deshace nada.
-- sin prueba con datos: staging no tiene a QBO y la vuelta atrás sale sin hacer nada; se ensayó en local con filas inventadas.
set local lock_timeout = '20s';
do $$
declare v_n int;
begin
  if to_regclass('public.conta_doc4t_respaldo') is null then return; end if;
  if not exists (select 1 from public.conta_doc4t_respaldo) then drop table public.conta_doc4t_respaldo; return; end if;
  select count(*) into v_n from public.conta_doc4t_respaldo b left join public.supplier_invoice c on c.id = (b.fila ->> 'compra')::uuid
   where b.momento = 'nueva' and b.tabla = 'supplier_invoice_change' and c.raw_document_url is distinct from b.fila ->> 'ruta';
  if v_n > 0 then raise exception 'doc4t · vuelta atrás: % compras ya no tienen el documento que puso la tanda; no se deshace nada.', v_n; end if;
  select count(*) into v_n from public.conta_doc4t_respaldo b left join public.document_inbox i on i.id = (b.fila ->> 'llegada')::uuid
   where b.momento = 'nueva' and b.tabla = 'document_activity' and (i.status, i.duplicate_of_invoice_id) is distinct from ('repetida', (b.fila ->> 'compra')::uuid);
  if v_n > 0 then raise exception 'doc4t · vuelta atrás: % llegadas han cambiado desde la tanda; no se deshace nada.', v_n; end if;

  select count(*) into v_n from public.conta_doc4t_respaldo b join public.supplier_invoice c on c.id = b.clave
   where b.momento = 'nueva' and b.tabla = 'supplier_invoice'
     and (c.status <> 'en_revision' or c.journal_entry_id is not null or exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = c.id)
          or exists (select 1 from public.conta_erp10_recibida_cola q where q.invoice_id = c.id));
  if v_n > 0 then raise exception 'doc4t · vuelta atrás: % de las 9 facturas ya están en los libros o en Cegid; no se deshace nada.', v_n; end if;

  -- Las llegadas, como estaban (lo primero: una llegada «factura» no puede quedarse sin la suya).
  update public.document_inbox x set status = f.status, supplier_invoice_id = f.supplier_invoice_id, duplicate_of_invoice_id = f.duplicate_of_invoice_id, reason = f.reason, updated_at = f.updated_at
    from public.conta_doc4t_respaldo b, jsonb_populate_record(null::public.document_inbox, b.fila) f where b.momento = 'antes' and b.tabla = 'document_inbox' and x.id = b.clave;
  -- Las 9: fuera, con lo que cuelga de ellas.
  delete from public.document_activity x using public.conta_doc4t_respaldo b, public.conta_doc4t_respaldo i
   where b.momento = 'nueva' and b.tabla = 'supplier_invoice' and i.momento = 'antes' and i.tabla = 'document_inbox' and x.supplier_invoice_id = b.clave and x.inbox_id = i.clave;
  delete from public.supplier_invoice x using public.conta_doc4t_respaldo b where b.momento = 'nueva' and b.tabla = 'supplier_invoice' and x.id = b.clave;
  delete from public.supplier_invoice_change x using public.conta_doc4t_respaldo b where b.momento = 'nueva' and b.tabla = 'supplier_invoice_change' and x.id = b.clave;
  delete from public.document_activity x using public.conta_doc4t_respaldo b where b.momento = 'nueva' and b.tabla = 'document_activity' and x.id = b.clave;
  update public.supplier_invoice x set raw_document_url = f.raw_document_url, no_document_at = f.no_document_at, no_document_reason = f.no_document_reason,
         no_document_by_name = f.no_document_by_name, updated_at = f.updated_at
    from public.conta_doc4t_respaldo b, jsonb_populate_record(null::public.supplier_invoice, b.fila) f where b.momento = 'antes' and b.tabla = 'supplier_invoice' and x.id = b.clave;
  delete from public.conta_recibida_pdf x using public.conta_doc4t_respaldo b where b.momento = 'antes' and b.tabla = 'supplier_invoice' and x.invoice_id = b.clave;
  insert into public.conta_recibida_pdf select f.* from public.conta_doc4t_respaldo b, jsonb_populate_record(null::public.conta_recibida_pdf, b.fila) f
   where b.momento = 'antes' and b.tabla = 'conta_recibida_pdf';
  update public.conta_drive_fichero x set estado = f.estado, texto = f.texto, visto_at = f.visto_at
    from public.conta_doc4t_respaldo b, jsonb_populate_record(null::public.conta_drive_fichero, b.fila) f where b.momento = 'antes' and b.tabla = 'conta_drive_fichero' and x.id = b.clave;
  update public.conta_drive_carpeta x set desde = f.desde, cambiada_at = f.cambiada_at, cambiada_por = f.cambiada_por
    from public.conta_doc4t_respaldo b, jsonb_populate_record(null::public.conta_drive_carpeta, b.fila) f where b.momento = 'antes' and b.tabla = 'conta_drive_carpeta' and x.id = b.clave;
  drop table public.conta_doc4t_respaldo;
  raise notice 'doc4t · vuelta atrás: hecha.';
end $$;

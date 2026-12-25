-- supabase/vuelta-atras/20261225T1100_l12g7v_doc4t_papel_a_su_compra.down.sql
--
-- Vuelta atrás de la 1100 (DOC4T): las 32 compras, otra vez sin documento; las 9 que entraron, fuera; los 48 ficheros de octubre, apartados como
-- estaban; y las dos carpetas, desde el 01/11. Los documentos subidos no se borran.
-- POR PARTES: lo que haya cambiado después (una compra con otro documento; una de las 9 ya guardada, apartada, en Cegid o casada con el banco; una
-- llegada o una carpeta que ha tocado alguien) se deja como está y se dice cuánto es. Entonces el respaldo se queda; si se deshace todo, se borra.
-- sin prueba con datos: staging no tiene a QBO y la vuelta atrás sale sin hacer nada; se ensayó en local con filas inventadas.
set local lock_timeout = '20s';
do $$
declare v_dejadas int; v_compras int; v_llegadas int; v_carpetas int;
begin
  if to_regclass('public.conta_doc4t_respaldo') is null then return; end if;
  if not exists (select 1 from public.conta_doc4t_respaldo) then drop table public.conta_doc4t_respaldo; return; end if;

  -- Qué de lo hecho sigue como lo dejó la tanda.
  create temp table doc4t_nueva on commit drop as
    select b.clave factura, (b.fila ->> 'llegada')::uuid llegada,
           c.id is not null and c.status = 'en_revision' and c.journal_entry_id is null
             and not exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = b.clave)
             and not exists (select 1 from public.conta_erp10_recibida_cola q where q.invoice_id = b.clave)
             and not exists (select 1 from public.bank_match_item m where m.supplier_invoice_id = b.clave)
             and not exists (select 1 from public.conta_pago_salida p where p.invoice_id = b.clave)
             and not exists (select 1 from public.supplier_invoice h where h.corrects_invoice_id = b.clave) quitar
      from public.conta_doc4t_respaldo b left join public.supplier_invoice c on c.id = b.clave
     where b.momento = 'nueva' and b.tabla = 'supplier_invoice';
  create temp table doc4t_compra on commit drop as
    select (b.fila ->> 'compra')::uuid compra, b.clave cambio, c.raw_document_url is not distinct from b.fila ->> 'ruta' quitar
      from public.conta_doc4t_respaldo b left join public.supplier_invoice c on c.id = (b.fila ->> 'compra')::uuid
     where b.momento = 'nueva' and b.tabla = 'supplier_invoice_change';
  -- Una llegada vuelve atrás si no tiene factura (o es una de las 9 que se quitan) y no es copia de una de las 9 que se quedan.
  create temp table doc4t_llegada on commit drop as
    select b.clave llegada, i.id is not null and i.status in ('descartado', 'repetida', 'factura')
             and (i.supplier_invoice_id is null or exists (select 1 from doc4t_nueva n where n.llegada = i.id and n.factura = i.supplier_invoice_id and n.quitar))
             and not exists (select 1 from doc4t_nueva n where not n.quitar and (n.llegada = i.id or n.factura = i.duplicate_of_invoice_id)) quitar
      from public.conta_doc4t_respaldo b left join public.document_inbox i on i.id = b.clave
     where b.momento = 'antes' and b.tabla = 'document_inbox';
  select count(*) filter (where not quitar) into v_dejadas from doc4t_nueva;
  select count(*) filter (where not quitar) into v_compras from doc4t_compra;
  select count(*) filter (where not quitar) into v_llegadas from doc4t_llegada;

  -- Las llegadas, como estaban (lo primero: una llegada «factura» no puede quedarse sin la suya), y sus ficheros de Drive.
  update public.document_inbox x set status = f.status, supplier_invoice_id = f.supplier_invoice_id, duplicate_of_invoice_id = f.duplicate_of_invoice_id, reason = f.reason, updated_at = f.updated_at
    from public.conta_doc4t_respaldo b, jsonb_populate_record(null::public.document_inbox, b.fila) f
   where b.momento = 'antes' and b.tabla = 'document_inbox' and x.id = b.clave and exists (select 1 from doc4t_llegada l where l.llegada = x.id and l.quitar);
  update public.conta_drive_fichero x set estado = f.estado, texto = f.texto, visto_at = f.visto_at
    from public.conta_doc4t_respaldo b, jsonb_populate_record(null::public.conta_drive_fichero, b.fila) f
   where b.momento = 'antes' and b.tabla = 'conta_drive_fichero' and x.id = b.clave and exists (select 1 from doc4t_llegada l where l.llegada = f.inbox_id and l.quitar);

  -- Las 9: fuera, con lo que cuelga de ellas.
  delete from public.document_activity x using doc4t_nueva n where n.quitar and x.supplier_invoice_id = n.factura;
  delete from public.supplier_invoice x using doc4t_nueva n where n.quitar and x.id = n.factura;

  -- Las 32, sin documento y sin su línea en el historial.
  delete from public.supplier_invoice_change x using doc4t_compra c where c.quitar and x.id = c.cambio;
  delete from public.document_activity x using public.conta_doc4t_respaldo b
   where b.momento = 'nueva' and b.tabla = 'document_activity' and x.id = b.clave and exists (select 1 from doc4t_llegada l where l.llegada = (b.fila ->> 'llegada')::uuid and l.quitar);
  update public.supplier_invoice x set raw_document_url = f.raw_document_url, no_document_at = f.no_document_at, no_document_reason = f.no_document_reason,
         no_document_by_name = f.no_document_by_name, updated_at = f.updated_at
    from public.conta_doc4t_respaldo b, jsonb_populate_record(null::public.supplier_invoice, b.fila) f
   where b.momento = 'antes' and b.tabla = 'supplier_invoice' and x.id = b.clave and exists (select 1 from doc4t_compra c where c.compra = x.id and c.quitar);
  delete from public.conta_recibida_pdf x using doc4t_compra c where c.quitar and x.invoice_id = c.compra;
  insert into public.conta_recibida_pdf select f.* from public.conta_doc4t_respaldo b, jsonb_populate_record(null::public.conta_recibida_pdf, b.fila) f
   where b.momento = 'antes' and b.tabla = 'conta_recibida_pdf' and exists (select 1 from doc4t_compra c where c.compra = b.clave and c.quitar);

  -- Las carpetas, si nadie les ha cambiado la fecha.
  update public.conta_drive_carpeta x set desde = f.desde, cambiada_at = f.cambiada_at, cambiada_por = f.cambiada_por
    from public.conta_doc4t_respaldo b, jsonb_populate_record(null::public.conta_drive_carpeta, b.fila) f
   where b.momento = 'antes' and b.tabla = 'conta_drive_carpeta' and x.id = b.clave and x.desde = date '2026-10-01' and x.cambiada_por = 'Sumied (papel de Drive, 25/12)';
  get diagnostics v_carpetas = row_count;

  if v_dejadas + v_compras + v_llegadas = 0 and v_carpetas = 2 then
    drop table public.conta_doc4t_respaldo;
    raise notice 'doc4t · vuelta atrás: hecha, todo.';
  else
    raise warning 'doc4t · vuelta atrás: hecha en parte. Se quedan como están % de las 9 facturas, % de las 32 compras, % llegadas y % carpetas, porque han cambiado después. El respaldo se queda.',
      v_dejadas, v_compras, v_llegadas, 2 - v_carpetas;
  end if;
end $$;

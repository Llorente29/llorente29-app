-- supabase/vuelta-atras/20261202T1731_a13_anny_fecha_noviembre.down.sql
--
-- Vuelta atrás de la 1731 (A13): las 59 facturas de noviembre de la autónoma vuelven a estar como las dejó «Emitir las
-- facturas» el 02/12: su fecha, su vencimiento, sus huellas y su PDF de entonces (el archivo sigue en el almacén); sus
-- asientos y su libro de IVA, al 02/12, con la cadena de asientos rehecha desde el primero (sale la misma huella de antes:
-- se comprueba); el documento de su asiento, el de antes (fuera el que haya puesto un PDF rehecho); fuera los «Fecha
-- cambiada» de su lote y, después, la tabla de respaldo. PARA si después de la 1731 se ha emitido otra factura en la
-- empresa (su huella colgaría de las nuevas).

alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;

do $$
declare v_e uuid; v_lote uuid; v_seq bigint; v_prev text; r record; v_at timestamptz;
begin
  select i.company_id, x.lote, x.at into v_e, v_lote, v_at
    from public.conta_respaldo_a13_fecha x join public.customer_invoice i on i.id = x.fila
   where x.tabla = 'customer_invoice' limit 1;
  if v_e is null then raise notice 'A13 · vuelta atrás: el respaldo está vacío: no hay nada que deshacer.'; return; end if;
  if exists (select 1 from public.customer_invoice i where i.company_id = v_e and i.hash is not null and i.issued_at >= v_at
               and not exists (select 1 from public.conta_respaldo_a13_fecha x where x.tabla = 'customer_invoice' and x.fila = i.id)) then
    raise exception 'A13 · vuelta atrás: después de la 1731 se ha emitido otra factura en la empresa: su huella cuelga de las nuevas. No se deshace.';
  end if;

  -- Su historial: fuera los «Fecha cambiada» de su lote.
  delete from public.customer_invoice_event ev
   using public.conta_respaldo_a13_fecha x
   where x.tabla = 'customer_invoice' and ev.invoice_id = x.fila and ev.kind = 'fecha_cambiada' and ev.detail->>'lote' = v_lote::text;

  -- El documento del asiento: el de antes (fuera el que haya puesto un PDF rehecho).
  delete from public.journal_entry_document d
   using public.customer_invoice i, public.conta_respaldo_a13_fecha x
   where x.tabla = 'customer_invoice' and i.id = x.fila and d.entry_id = i.entry_id and d.kind = 'factura_expedida';
  insert into public.journal_entry_document
  select (jsonb_populate_record(null::public.journal_entry_document, x.antes)).*
    from public.conta_respaldo_a13_fecha x where x.tabla = 'journal_entry_document';

  -- Las facturas.
  update public.customer_invoice i set
    issue_date = (x.antes->>'issue_date')::date, due_date = (x.antes->>'due_date')::date,
    prev_hash = x.antes->>'prev_hash', hash = x.antes->>'hash',
    pdf_path = x.antes->>'pdf_path', pdf_sha256 = x.antes->>'pdf_sha256', pdf_bytes = (x.antes->>'pdf_bytes')::int,
    updated_at = now()
    from public.conta_respaldo_a13_fecha x
   where x.tabla = 'customer_invoice' and i.id = x.fila;

  -- El libro de IVA.
  update public.vat_book_entry v set issue_date = (x.antes->>'issue_date')::date, updated_at = now()
    from public.conta_respaldo_a13_fecha x
   where x.tabla = 'vat_book_entry' and v.id = x.fila;

  -- Los asientos: su fecha y, desde el primero, la cadena con la función de siempre.
  update public.journal_entry e set entry_date = (x.antes->>'entry_date')::date, document_date = (x.antes->>'document_date')::date, updated_at = now()
    from public.conta_respaldo_a13_fecha x
   where x.tabla = 'journal_entry' and (x.antes->>'de_la_tanda')::boolean and e.id = x.fila;
  select min((x.antes->>'chain_seq')::bigint) into v_seq from public.conta_respaldo_a13_fecha x where x.tabla = 'journal_entry';
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq < v_seq order by chain_seq desc limit 1;
  for r in select e.id from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev where id = r.id;
    update public.journal_entry set hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
  if exists (select 1 from public.journal_entry e join public.conta_respaldo_a13_fecha x on x.tabla = 'journal_entry' and x.fila = e.id
              where e.hash is distinct from x.antes->>'hash' or e.prev_hash is distinct from x.antes->>'prev_hash') then
    raise exception 'A13 · vuelta atrás: la cadena de asientos rehecha no da las huellas de antes. No se deshace.';
  end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'A13 · vuelta atrás: la cadena de huellas de los asientos no cuadra. No se deshace.';
  end if;
end $$;

alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;

drop table if exists public.conta_respaldo_a13_fecha;

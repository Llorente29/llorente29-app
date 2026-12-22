-- supabase/vuelta-atras/20261223T0910_i2azfe_emitidas_fuera_del_libro.down.sql
--
-- Vuelta atrás de la 20261223T0910 (QBO · las 394 emitidas que no cuadraban con ERP10): todo como estaba, desde su respaldo
-- (conta_respaldo_i2azfe_emitidas): fuera las líneas del libro y las facturas que añadió; los apuntes, sin su marca de IVA; las facturas
-- que enlazó o corrigió, como estaban, también su PDF (fuera el que se haya puesto después: llevaba lo corregido); y la cadena, vuelta a
-- encadenar desde el primer asiento que cambió, con la función de siempre: si nada más ha cambiado, da las huellas de antes; si después se
-- ha modificado o validado algún asiento, también cuadra. Después, fuera la tabla de respaldo.
-- PARA, sin tocar nada, si una de las facturas que añadió o enlazó tiene después un cobro, un recibo, un envío o un aviso: se perderían.

set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_seq bigint; v_prev text; v_n int; v_at timestamptz; v_entradas uuid[]; r record;
begin
  if to_regclass('public.conta_respaldo_i2azfe_emitidas') is null then
    raise notice 'QBO emitidas · vuelta atrás: no hay respaldo: no hay nada que deshacer.'; return;
  end if;
  select min((antes->>'chain_seq')::bigint), min(at) into v_seq, v_at from public.conta_respaldo_i2azfe_emitidas where tabla = 'journal_entry';
  if v_seq is null then raise notice 'QBO emitidas · vuelta atrás: el respaldo está vacío: no hay nada que deshacer.'; return; end if;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));

  -- Lo que se perdería.
  create temp table _i2_vuelta on commit drop as
  select x.fila::uuid as id, x.tabla = 'añadido:customer_invoice' as nueva from public.conta_respaldo_i2azfe_emitidas x where x.tabla in ('añadido:customer_invoice', 'customer_invoice');
  select (select count(*) from public.customer_invoice_payment c join _i2_vuelta v on v.id = c.invoice_id where v.nueva or c.created_at > v_at)
       + (select count(*) from public.conta_gc_cobro_factura c join _i2_vuelta v on v.nueva and v.id = c.invoice_id)
       + (select count(*) from public.conta_cobro_remesa_linea c join _i2_vuelta v on v.nueva and v.id = c.invoice_id)
       + (select count(*) from public.conta_recordatorio c join _i2_vuelta v on v.nueva and v.id = c.invoice_id)
       + (select count(*) from public.conta_enlace_pago c join _i2_vuelta v on v.nueva and v.id = c.invoice_id)
       + (select count(*) from public.conta_factura_envio c join _i2_vuelta v on v.nueva and v.id = c.invoice_id)
       + (select count(*) from public.conta_recibo c join _i2_vuelta v on v.nueva and v.id = c.invoice_id)
       + (select count(*) from public.customer_invoice c join _i2_vuelta v on v.nueva and v.id = c.corrects_id) into v_n;
  if v_n > 0 then
    raise exception 'QBO emitidas · vuelta atrás: las facturas que añadió esta tanda ya tienen % cobros, recibos, avisos o rectificativas. No se deshace.', v_n;
  end if;
  select array_agg(i.entry_id) into v_entradas from public.customer_invoice i join _i2_vuelta v on v.id = i.id where i.entry_id is not null;

  -- Lo añadido, fuera.
  delete from public.journal_entry_document d where d.entry_id = any (v_entradas) and d.kind = 'factura_expedida' and d.created_at > v_at;
  delete from public.vat_book_entry v using public.conta_respaldo_i2azfe_emitidas x where x.tabla = 'añadido:vat_book_entry' and v.id = x.fila::uuid;
  delete from public.customer_invoice_event h using public.conta_respaldo_i2azfe_emitidas x where x.tabla = 'añadido:customer_invoice_event' and h.id = x.fila::uuid;
  delete from public.customer_invoice i using public.conta_respaldo_i2azfe_emitidas x where x.tabla = 'añadido:customer_invoice' and i.id = x.fila::uuid;

  -- Los apuntes y las facturas, como estaban.
  update public.journal_line l set tax_rate_id = (x.antes->>'tax_rate_id')::uuid, tax_base = (x.antes->>'tax_base')::numeric, vat_book = x.antes->>'vat_book'
    from public.conta_respaldo_i2azfe_emitidas x where x.tabla = 'journal_line' and l.id = x.fila::uuid;
  update public.customer_invoice i set entry_id = b.entry_id, party_id = b.party_id, customer = b.customer, series_code = b.series_code, number = b.number,
         number_text = b.number_text, import_mark = b.import_mark, import_pending = b.import_pending, pdf_path = b.pdf_path,
         pdf_sha256 = b.pdf_sha256, pdf_bytes = b.pdf_bytes, updated_at = b.updated_at
    from public.conta_respaldo_i2azfe_emitidas x cross join lateral jsonb_populate_record(null::public.customer_invoice, x.antes) b
   where x.tabla = 'customer_invoice' and i.id = x.fila::uuid;

  -- La cadena, desde el primero que cambió hasta el último.
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq is not null and chain_seq < v_seq order by chain_seq desc limit 1;
  for r in select e.id from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
  select count(*) into v_n from public.conta_respaldo_i2azfe_emitidas x join public.journal_entry e on e.id = x.fila::uuid
   where x.tabla = 'journal_entry' and e.hash is distinct from x.antes->>'hash';
  if v_n > 0 then raise warning 'QBO emitidas · vuelta atrás: % huellas no son las de antes: después de la tanda se ha cambiado algún otro asiento. La cadena cuadra.', v_n; end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO emitidas · vuelta atrás: la cadena de huellas no cuadra. No se deshace.';
  end if;
  raise notice 'QBO emitidas · vuelta atrás: los apuntes, el libro, las facturas y la cadena, como estaban.';
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;

drop table if exists public.conta_respaldo_i2azfe_emitidas;

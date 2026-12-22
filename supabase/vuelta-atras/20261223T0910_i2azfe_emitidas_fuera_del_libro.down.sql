-- supabase/vuelta-atras/20261223T0910_i2azfe_emitidas_fuera_del_libro.down.sql
--
-- Vuelta atrás de la 20261223T0910 (QBO · las 394 emitidas que no cuadraban con ERP10): todo como estaba, desde su respaldo
-- (conta_respaldo_i2azfe_emitidas): fuera las líneas del libro y las facturas que añadió; los apuntes, sin su marca de IVA; las facturas
-- que enlazó o corrigió, como estaban; y la cadena desde el primer asiento, con la huella que tenía cada uno. Los asientos validados
-- después de la tanda se vuelven a encadenar detrás, con la función de siempre. Después, fuera la tabla de respaldo.

set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_max bigint; v_prev text; r record;
begin
  if to_regclass('public.conta_respaldo_i2azfe_emitidas') is null then
    raise notice 'QBO emitidas · vuelta atrás: no hay respaldo: no hay nada que deshacer.'; return;
  end if;
  select max((antes->>'chain_seq')::bigint) into v_max from public.conta_respaldo_i2azfe_emitidas where tabla = 'journal_entry';
  if v_max is null then raise notice 'QBO emitidas · vuelta atrás: el respaldo está vacío: no hay nada que deshacer.'; return; end if;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));

  -- Lo añadido, fuera.
  delete from public.vat_book_entry v using public.conta_respaldo_i2azfe_emitidas x where x.tabla = 'añadido:vat_book_entry' and v.id = x.fila::uuid;
  delete from public.customer_invoice_event h using public.conta_respaldo_i2azfe_emitidas x where x.tabla = 'añadido:customer_invoice_event' and h.id = x.fila::uuid;
  delete from public.customer_invoice i using public.conta_respaldo_i2azfe_emitidas x where x.tabla = 'añadido:customer_invoice' and i.id = x.fila::uuid;

  -- Los apuntes y las facturas, como estaban.
  update public.journal_line l set tax_rate_id = (x.antes->>'tax_rate_id')::uuid, tax_base = (x.antes->>'tax_base')::numeric, vat_book = x.antes->>'vat_book'
    from public.conta_respaldo_i2azfe_emitidas x where x.tabla = 'journal_line' and l.id = x.fila::uuid;
  update public.customer_invoice i set entry_id = b.entry_id, party_id = b.party_id, customer = b.customer, series_code = b.series_code, number = b.number,
         number_text = b.number_text, import_mark = b.import_mark, import_pending = b.import_pending, updated_at = b.updated_at
    from public.conta_respaldo_i2azfe_emitidas x cross join lateral jsonb_populate_record(null::public.customer_invoice, x.antes) b
   where x.tabla = 'customer_invoice' and i.id = x.fila::uuid;

  -- La cadena: la huella y la anterior que tenía cada asiento; y, detrás, los validados después.
  update public.journal_entry e set prev_hash = x.antes->>'prev_hash', hash = x.antes->>'hash'
    from public.conta_respaldo_i2azfe_emitidas x where x.tabla = 'journal_entry' and e.id = x.fila::uuid and e.chain_seq = (x.antes->>'chain_seq')::bigint;
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq = v_max;
  for r in select e.id from public.journal_entry e where e.company_id = v_e and e.chain_seq > v_max order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO emitidas · vuelta atrás: la cadena de huellas no cuadra (¿se ha cambiado después alguno de estos asientos?). No se deshace.';
  end if;
  raise notice 'QBO emitidas · vuelta atrás: los apuntes, el libro, las facturas y la cadena, como estaban.';
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;

drop table if exists public.conta_respaldo_i2azfe_emitidas;

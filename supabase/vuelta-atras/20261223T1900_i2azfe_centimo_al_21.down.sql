-- supabase/vuelta-atras/20261223T1900_i2azfe_centimo_al_21.down.sql
--
-- Vuelta atrás de la 20261223T1900 (QBO · tres emitidas con un céntimo de base): fuera el apunte del 477 a cero, la venta otra vez exenta, su
-- línea del libro como estaba (desde conta_respaldo_i2azfe_centimo) y la cadena, vuelta a encadenar con la función de siempre. Después, fuera la
-- tabla de respaldo. PARA, sin tocar nada, si las tres ya no están como las dejó la 1900.

-- El mismo candado que la traída sola de ERP10, antes de cerrar las tablas: así ninguna espera a la otra.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_seq bigint; v_prev text; v_n int; r record;
begin
  if to_regclass('public.conta_respaldo_i2azfe_centimo') is null then
    raise notice 'QBO céntimo · vuelta atrás: no hay respaldo: no hay nada que deshacer.'; return;
  end if;
  -- El sitio que ocupa HOY la primera de las tres: si después se borró un asiento anterior, la cadena se corrió.
  select min(e.chain_seq) into v_seq from public.conta_respaldo_i2azfe_centimo x join public.vat_book_entry v on v.id = x.fila::uuid join public.journal_entry e on e.id = v.entry_id
   where x.tabla = 'vat_book_entry';
  if v_seq is null then raise notice 'QBO céntimo · vuelta atrás: el respaldo está vacío: no hay nada que deshacer.'; return; end if;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));
  select count(*) into v_n from public.conta_respaldo_i2azfe_centimo x
    join public.vat_book_entry v on x.tabla = 'vat_book_entry' and v.id = x.fila::uuid and v.tax_rate = 21 and v.tax_base = 0.01 and v.tax_amount = 0 and v.voided_at is null
    join public.conta_respaldo_i2azfe_centimo n on n.tabla = 'añadido:journal_line' and n.fila = v.line_id::text
    join public.journal_line l on l.id = v.line_id and l.debit = 0 and l.credit = 0;
  if v_n <> 3 then raise exception 'QBO céntimo · vuelta atrás: % de 3 están como las dejó la tanda. No se deshace.', v_n; end if;

  -- El libro primero (su línea apunta al apunte que se va).
  update public.vat_book_entry v set line_id = b.line_id, tax_rate = b.tax_rate, qualification = b.qualification, exempt_cause = b.exempt_cause, updated_at = b.updated_at
    from public.conta_respaldo_i2azfe_centimo x cross join lateral jsonb_populate_record(null::public.vat_book_entry, x.antes) b
   where x.tabla = 'vat_book_entry' and v.id = x.fila::uuid;
  delete from public.journal_line l using public.conta_respaldo_i2azfe_centimo x where x.tabla = 'añadido:journal_line' and l.id = x.fila::uuid;
  update public.journal_line l set tax_rate_id = (x.antes->>'tax_rate_id')::uuid, tax_base = (x.antes->>'tax_base')::numeric, vat_book = x.antes->>'vat_book'
    from public.conta_respaldo_i2azfe_centimo x where x.tabla = 'journal_line' and l.id = x.fila::uuid;

  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq is not null and chain_seq < v_seq order by chain_seq desc limit 1;
  for r in select e.id from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO céntimo · vuelta atrás: la cadena de huellas no cuadra. No se deshace.';
  end if;
  raise notice 'QBO céntimo · vuelta atrás: las tres, su libro y la cadena, como estaban.';
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;

drop table if exists public.conta_respaldo_i2azfe_centimo;

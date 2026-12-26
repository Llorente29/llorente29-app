-- supabase/vuelta-atras/20261226T1310_d5szpu_soc4_emitidas_1502_1543.down.sql
-- SOC4 · La 1502 y la 1543 como las dejó el alta: los apuntes, el libro y las huellas, los del respaldo, y las cuatro facturas fuera, con su aviso.
-- Su prueba: supabase/staging/sql/20261226_d5szpu_soc4_emitidas_1502_1543_prueba.sql
set local lock_timeout = '20s';
set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;
alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
do $$
declare v_prev text; r record; e record;
begin
  if to_regclass('public.conta_respaldo_d5szpu_emitidas') is null or not exists (select 1 from public.conta_respaldo_d5szpu_emitidas) then return; end if;
  delete from public.vat_book_entry v using public.conta_respaldo_d5szpu_emitidas b where b.tabla = 'añadido:vat_book_entry' and v.id::text = b.fila;
  delete from public.journal_line l using public.conta_respaldo_d5szpu_emitidas b where b.tabla = 'añadido:journal_line' and l.id::text = b.fila;
  update public.journal_line l set credit = (b.antes->>'credit')::numeric, vat_book = b.antes->>'vat_book', tax_rate_id = (b.antes->>'tax_rate_id')::uuid, tax_base = (b.antes->>'tax_base')::numeric
    from public.conta_respaldo_d5szpu_emitidas b where b.tabla = 'journal_line' and l.id::text = b.fila and (l.credit, l.vat_book) is distinct from ((b.antes->>'credit')::numeric, b.antes->>'vat_book');
  insert into public.journal_line select (jsonb_populate_record(null::public.journal_line, b.antes)).* from public.conta_respaldo_d5szpu_emitidas b
   where b.tabla = 'journal_line' and not exists (select 1 from public.journal_line l where l.id::text = b.fila);
  insert into public.vat_book_entry select (jsonb_populate_record(null::public.vat_book_entry, b.antes)).* from public.conta_respaldo_d5szpu_emitidas b where b.tabla = 'vat_book_entry';
  -- La cadena se vuelve a encadenar entera desde el primero: después han podido entrar asientos nuevos.
  for e in select j.company_id c, min(j.chain_seq) s from public.journal_entry j join public.conta_respaldo_d5szpu_emitidas b on b.tabla = 'journal_entry' and j.id::text = b.fila group by 1 loop
    select hash into v_prev from public.journal_entry where company_id = e.c and chain_seq < e.s order by chain_seq desc limit 1;
    for r in select id from public.journal_entry where company_id = e.c and chain_seq >= e.s order by chain_seq loop
      update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
    end loop;
    if public._conta_cadena_rota(e.c) <> 0 then raise exception 'SOC4: la cadena de huellas no cuadra al volver.'; end if;
  end loop;
  if exists (select 1 from public.conta_respaldo_d5szpu_emitidas b join public.journal_entry j on j.id::text = b.fila where b.tabla = 'journal_entry' and j.hash is distinct from b.antes->>'hash') then raise exception 'SOC4: alguna huella no vuelve a ser la de antes.'; end if;
end $$;
alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;
do $$
declare c constant uuid := '8119e801-23b1-4962-aaf6-a802824024db'; v_run constant uuid := 'dfd982e8-6c91-4d2f-bee7-8c9b9e939a54'; v_n integer;
begin
  if exists (select 1 from public.customer_invoice_payment p where p.invoice_id::text like '50c40000-0000-4000-8000-00000000010_') then raise exception 'SOC4: alguna de las cuatro ya tiene un cobro: no se quita.'; end if;
  delete from public.customer_invoice where company_id = c and id::text like '50c40000-0000-4000-8000-00000000010_';
  get diagnostics v_n = row_count;
  if v_n = 0 then return; end if;
  update public.import_run set counts = counts || '{"facturas_emitidas": 2, "mirar": 4}', detail = (detail - 'mirar_antes_soc4') || jsonb_build_object('mirar', detail->'mirar_antes_soc4') where id = v_run;
  update public.conta_alta_sociedad set comprobacion = jsonb_set(jsonb_set(comprobacion, '{dentro,facturas}', '20'), '{dentro,facturas_fuera}',
    '[{"n": 4, "motivo": "Es emitida y su número está repetido en ERP10."}]') where company_id = c and codigo = '1502';
end $$;
alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
drop table if exists public.conta_respaldo_d5szpu_emitidas;

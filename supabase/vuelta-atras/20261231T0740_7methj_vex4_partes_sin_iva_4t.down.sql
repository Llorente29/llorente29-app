-- supabase/vuelta-atras/20261231T0740_7methj_vex4_partes_sin_iva_4t.down.sql
-- VEX4 · Las tres sociedades como estaban: los apuntes, el libro y las huellas, los del respaldo.
-- Su prueba: supabase/staging/sql/20261231_7methj_vex4_partes_sin_iva_4t_prueba.sql
set local lock_timeout = '20s';
set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;
do $$
declare v_prev text; r record; e record;
begin
  if to_regclass('public.conta_respaldo_7methj_partes') is null or not exists (select 1 from public.conta_respaldo_7methj_partes) then return; end if;
  delete from public.vat_book_entry v using public.conta_respaldo_7methj_partes x where x.tabla = 'añadido:vat_book_entry' and v.id::text = x.fila;
  delete from public.verifactu_operacion o using public.conta_respaldo_7methj_partes x where x.tabla = 'añadido:verifactu_operacion' and o.invoice_id::text = x.fila;
  update public.vat_book_entry v set qualification = x.antes->>'qualification', exempt_cause = x.antes->>'exempt_cause', operation_key = x.antes->>'operation_key', updated_at = (x.antes->>'updated_at')::timestamptz
    from public.conta_respaldo_7methj_partes x where x.tabla = 'vat_book_entry' and v.id::text = x.fila;
  delete from public.journal_line l using public.conta_respaldo_7methj_partes x where x.tabla = 'añadido:journal_line' and l.id::text = x.fila;
  update public.journal_line l set credit = (x.antes->>'credit')::numeric from public.conta_respaldo_7methj_partes x where x.tabla = 'journal_line' and l.id::text = x.fila;
  insert into public.journal_line
  select (jsonb_populate_record(null::public.journal_line, x.antes)).* from public.conta_respaldo_7methj_partes x
   where x.tabla = 'journal_line' and not exists (select 1 from public.journal_line l where l.id::text = x.fila);
  -- La cadena se vuelve a encadenar entera desde el primero: después han podido entrar asientos nuevos.
  for e in select j.company_id c, min(j.chain_seq) s from public.journal_entry j join public.conta_respaldo_7methj_partes x on x.tabla = 'journal_entry' and j.id::text = x.fila group by 1 loop
    select hash into v_prev from public.journal_entry where company_id = e.c and chain_seq < e.s order by chain_seq desc limit 1;
    for r in select id from public.journal_entry where company_id = e.c and chain_seq >= e.s order by chain_seq loop
      update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
    end loop;
    if public._conta_cadena_rota(e.c) <> 0 then raise exception 'VEX4: la cadena de huellas no cuadra al volver.'; end if;
  end loop;
  if exists (select 1 from public.conta_respaldo_7methj_partes x join public.journal_entry j on j.id::text = x.fila where x.tabla = 'journal_entry' and j.hash is distinct from x.antes->>'hash') then
    raise exception 'VEX4: alguna huella no vuelve a ser la de antes.'; end if;
end $$;
alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;
drop table if exists public.conta_respaldo_7methj_partes;

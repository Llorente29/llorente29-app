-- supabase/vuelta-atras/20261229T1010_7methj_vex3_emitidas_de_fuera_4t.down.sql
-- VEX3 · Las cuatro sociedades como estaban: los apuntes, el libro y las huellas, los del respaldo, y la factura añadida, fuera, con su aviso.
-- Su prueba: supabase/staging/sql/20261229_7methj_vex3_emitidas_de_fuera_4t_prueba.sql
set local lock_timeout = '20s';
set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;
alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
do $$
declare v_prev text; r record; e record; b record; v_id constant uuid := '7e7a0000-0000-4000-8000-000000000001';
begin
  if to_regclass('public.conta_respaldo_7methj_emitidas') is null or not exists (select 1 from public.conta_respaldo_7methj_emitidas) then return; end if;
  delete from public.vat_book_entry v using public.conta_respaldo_7methj_emitidas x where x.tabla = 'añadido:vat_book_entry' and v.id::text = x.fila;
  delete from public.verifactu_operacion o using public.conta_respaldo_7methj_emitidas x where x.tabla = 'añadido:verifactu_operacion' and o.invoice_id::text = x.fila;
  update public.vat_book_entry v set qualification = x.antes->>'qualification', exempt_cause = x.antes->>'exempt_cause', operation_key = x.antes->>'operation_key', updated_at = (x.antes->>'updated_at')::timestamptz
    from public.conta_respaldo_7methj_emitidas x where x.tabla = 'vat_book_entry' and v.id::text = x.fila;
  update public.journal_line l set vat_book = x.antes->>'vat_book', tax_rate_id = (x.antes->>'tax_rate_id')::uuid, tax_base = (x.antes->>'tax_base')::numeric
    from public.conta_respaldo_7methj_emitidas x where x.tabla = 'journal_line' and l.id::text = x.fila;
  -- La cadena se vuelve a encadenar entera desde el primero: después han podido entrar asientos nuevos.
  for e in select j.company_id c, min(j.chain_seq) s from public.journal_entry j join public.conta_respaldo_7methj_emitidas x on x.tabla = 'journal_entry' and j.id::text = x.fila group by 1 loop
    select hash into v_prev from public.journal_entry where company_id = e.c and chain_seq < e.s order by chain_seq desc limit 1;
    for r in select id from public.journal_entry where company_id = e.c and chain_seq >= e.s order by chain_seq loop
      update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
    end loop;
    if public._conta_cadena_rota(e.c) <> 0 then raise exception 'VEX3: la cadena de huellas no cuadra al volver.'; end if;
  end loop;
  if exists (select 1 from public.conta_respaldo_7methj_emitidas x join public.journal_entry j on j.id::text = x.fila where x.tabla = 'journal_entry' and j.hash is distinct from x.antes->>'hash') then raise exception 'VEX3: alguna huella no vuelve a ser la de antes.'; end if;
  if exists (select 1 from public.customer_invoice_payment p where p.invoice_id = v_id) then raise exception 'VEX3: la factura añadida ya tiene un cobro: no se quita.'; end if;
  delete from public.customer_invoice where id = v_id;
  for b in select * from public.conta_respaldo_7methj_emitidas where tabla = 'import_run' loop
    update public.import_run set counts = b.antes->'counts', detail = detail || jsonb_build_object('mirar', b.antes->'mirar') where id::text = b.fila;
  end loop;
  update public.conta_alta_sociedad s set comprobacion = jsonb_set(jsonb_set(s.comprobacion, '{dentro,facturas}', x.antes->'dentro'->'facturas'), '{dentro,facturas_fuera}', x.antes->'dentro'->'facturas_fuera')
    from public.conta_respaldo_7methj_emitidas x where x.tabla = 'conta_alta_sociedad' and s.company_id::text = x.fila and s.codigo = '955';
end $$;
alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;
drop table if exists public.conta_respaldo_7methj_emitidas;

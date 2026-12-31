-- supabase/vuelta-atras/20261229T2000_d5szpu_alt11_iva_varias_cuentas.down.sql
-- ALT11 · Los apuntes de I.V.A. de esas facturas otra vez sin tipo, fuera del libro, y las cadenas vueltas a encadenar.
-- Su prueba: supabase/staging/sql/20261229_d5szpu_alt11_iva_varias_cuentas_prueba.sql
set local lock_timeout = '20s';
set local statement_timeout = '800s';   -- son unos 174.000 asientos a encadenar: con los 2 minutos de siempre se corta (57014 en el ensayo del 31/12)
set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;
do $$
declare v_prev text; v_ids uuid[]; v_prevs text[]; v_hashes text[]; r record; e record;
begin
  if to_regclass('public.conta_respaldo_d5szpu_iva_cuentas') is null or not exists (select 1 from public.conta_respaldo_d5szpu_iva_cuentas) then return; end if;
  -- Si alguien ha cambiado después una de esas retenciones, para: quitarla dejaría la factura descuadrada.
  if exists (select 1 from public.conta_respaldo_d5szpu_iva_cuentas b left join public.supplier_invoice i on i.id = b.fila where b.tabla = 'retencion:supplier_invoice'
              and (i.withholding_rate_id::text, i.withholding_base, i.withholding_amount) is distinct from (b.antes->>'tipo', (b.antes->>'base')::numeric, (b.antes->>'importe')::numeric))
     or exists (select 1 from public.conta_respaldo_d5szpu_iva_cuentas b left join public.journal_line l on l.id = b.fila where b.tabla = 'retencion:journal_line'
              and (l.withholding_rate_id::text, l.withholding_base, l.withholding_model) is distinct from (b.antes->>'tipo', (b.antes->>'base')::numeric, b.antes->>'modelo')) then
    raise exception 'ALT11: una de las retenciones ha cambiado después. Hay que mirarla antes de volver atrás.'; end if;
  delete from public.vat_book_entry v using public.conta_respaldo_d5szpu_iva_cuentas b where b.tabla = 'añadido:vat_book_entry' and v.id = b.fila;
  insert into public.vat_book_entry select (jsonb_populate_record(null::public.vat_book_entry, b.antes)).* from public.conta_respaldo_d5szpu_iva_cuentas b where b.tabla = 'quitado:vat_book_entry';
  update public.journal_line l set tax_rate_id = null, tax_base = null, vat_book = null, vat_deductible = null from public.conta_respaldo_d5szpu_iva_cuentas b where b.tabla = 'journal_line' and l.id = b.fila;
  update public.journal_line l set withholding_rate_id = null, withholding_base = null, withholding_model = null from public.conta_respaldo_d5szpu_iva_cuentas b where b.tabla = 'retencion:journal_line' and l.id = b.fila;
  update public.supplier_invoice i set withholding_rate_id = null, withholding_amount = null, withholding_base = null from public.conta_respaldo_d5szpu_iva_cuentas b where b.tabla = 'retencion:supplier_invoice' and i.id = b.fila;
  -- La cadena se vuelve a encadenar entera desde el primero: después han podido entrar asientos nuevos.
  for e in select j.company_id c, min(j.chain_seq) s from public.journal_entry j join public.conta_respaldo_d5szpu_iva_cuentas b on b.tabla = 'journal_entry' and j.id = b.fila group by 1 loop
    select hash into v_prev from public.journal_entry where company_id = e.c and chain_seq < e.s order by chain_seq desc limit 1;
    v_ids := '{}'; v_prevs := '{}'; v_hashes := '{}';
    for r in select id, public.journal_entry_canonico(id) canonico from public.journal_entry where company_id = e.c and chain_seq >= e.s order by chain_seq loop
      v_ids := array_append(v_ids, r.id); v_prevs := array_append(v_prevs, v_prev); v_prev := public.journal_huella(v_prev, r.canonico); v_hashes := array_append(v_hashes, v_prev);
    end loop;
    update public.journal_entry j set prev_hash = h.p, hash = h.h from unnest(v_ids, v_prevs, v_hashes) h(id, p, h) where j.id = h.id;
    if public._conta_cadena_rota(e.c) <> 0 then raise exception 'ALT11: una cadena no cuadra al volver.'; end if;
  end loop;
  if exists (select 1 from public.conta_respaldo_d5szpu_iva_cuentas b join public.journal_entry j on j.id = b.fila where b.tabla = 'journal_entry' and j.hash is distinct from b.antes->>'hash') then
    raise exception 'ALT11: alguna huella no vuelve a ser la de antes.'; end if;
end $$;
alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;
drop table if exists public.conta_respaldo_d5szpu_iva_cuentas;

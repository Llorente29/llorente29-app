-- supabase/vuelta-atras/20261223T1230_i2azfe_siete_de_cegid.down.sql
--
-- Vuelta atrás de la 20261223T1230 (QBO · las 7 facturas que solo estaban en la facturación de Cegid): fuera las 7, con sus líneas, su
-- asiento, su línea del libro, su aviso en la historia y el enlace a su cobro (el asiento del cobro no se toca); fuera los dos enlaces de
-- cuenta; las series hacia ERP10, como estaban; y la cadena de huellas, vuelta a encadenar desde el primer asiento que se quita. Después, fuera
-- el respaldo. El número de esos asientos queda libre: si después se validó otro, queda el hueco en la serie, y se avisa.
-- PARA, sin tocar nada, si alguna ya ha salido a ERP10 (se corrige allí y aquí con su rectificativa), o si tiene después otro cobro, un envío,
-- un aviso o una rectificativa, o si ya hay otra factura emitida después (su huella guarda la de la última de estas).

set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
alter table public.customer_invoice_line disable trigger trg_customer_invoice_line_inalterable;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_f uuid[]; v_a uuid[]; v_n int; v_seq bigint; v_num int; v_prev text; v_hueco int; r record;
begin
  if to_regclass('public.conta_respaldo_i2azfe_siete') is null then raise notice 'QBO · las 7 de Cegid · vuelta atrás: no hay respaldo: nada que deshacer.'; return; end if;
  select array_agg(fila::uuid) into v_f from public.conta_respaldo_i2azfe_siete where tabla = 'añadido:customer_invoice';
  select array_agg(fila::uuid) into v_a from public.conta_respaldo_i2azfe_siete where tabla = 'añadido:journal_entry';
  if v_f is null then raise notice 'QBO · las 7 de Cegid · vuelta atrás: el respaldo está vacío: nada que deshacer.'; return; end if;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));

  select (select count(*) from public.conta_erp10_envio x where x.entry_id = any (v_a))
       + (select count(*) from public.conta_erp10_salida_partida x where x.entry_id = any (v_a)) into v_n;
  if v_n > 0 then raise exception 'QBO · las 7 de Cegid · vuelta atrás: alguna ya ha salido a ERP10 (%). No se deshace: se corrige con su rectificativa.', v_n; end if;
  select (select count(*) from public.customer_invoice_payment c where c.invoice_id = any (v_f) and c.id::text not in (select fila from public.conta_respaldo_i2azfe_siete where tabla = 'añadido:customer_invoice_payment'))
       + (select count(*) from public.conta_gc_cobro_factura c where c.invoice_id = any (v_f))
       + (select count(*) from public.conta_cobro_remesa_linea c where c.invoice_id = any (v_f))
       + (select count(*) from public.conta_recordatorio c where c.invoice_id = any (v_f))
       + (select count(*) from public.conta_enlace_pago c where c.invoice_id = any (v_f))
       + (select count(*) from public.conta_factura_envio c where c.invoice_id = any (v_f))
       + (select count(*) from public.conta_recibo c where c.invoice_id = any (v_f))
       + (select count(*) from public.customer_invoice c where c.corrects_id = any (v_f)) into v_n;
  if v_n = 0 and exists (select 1 from public.customer_invoice i where i.company_id = v_e and i.id <> all (v_f) and i.prev_hash in (select hash from public.customer_invoice where id = any (v_f))) then
    raise exception 'QBO · las 7 de Cegid · vuelta atrás: ya hay una factura emitida después, encadenada a la última de estas. No se deshace: se corrigen con su rectificativa.';
  end if;
  if v_n > 0 then raise exception 'QBO · las 7 de Cegid · vuelta atrás: ya tienen % cobros, recibos, avisos o rectificativas posteriores. No se deshace.', v_n; end if;

  select min(chain_seq), max(number) into v_seq, v_num from public.journal_entry where id = any (v_a);
  select count(*) into v_hueco from public.journal_entry j
   where j.company_id = v_e and j.series = 1 and j.id <> all (v_a) and j.number > v_num and j.fiscal_year_id = (select fiscal_year_id from public.journal_entry where id = v_a[1]);

  delete from public.customer_invoice_payment p using public.conta_respaldo_i2azfe_siete x where x.tabla = 'añadido:customer_invoice_payment' and p.id = x.fila::uuid;
  delete from public.customer_invoice_event h where h.invoice_id = any (v_f)
     or (h.invoice_id = 'fd50b138-455a-4b34-ae79-e039d503fe4a' and h.kind = 'corregida' and h.detail->>'rectificativa' = any (v_f::text[]));
  delete from public.verifactu_operacion where invoice_id = any (v_f);
  delete from public.customer_invoice_line where invoice_id = any (v_f);
  delete from public.customer_invoice where id = any (v_f);
  delete from public.vat_book_entry where entry_id = any (v_a);
  delete from public.journal_entry_document where entry_id = any (v_a);
  delete from public.journal_line where entry_id = any (v_a);
  delete from public.journal_entry where id = any (v_a);
  delete from public.company_account_link k using public.conta_respaldo_i2azfe_siete x where x.tabla = 'añadido:company_account_link' and k.id = x.fila::uuid;
  update public.conta_erp10_salida_empresa z set series_erp10 = x.antes->'series_erp10' from public.conta_respaldo_i2azfe_siete x where x.tabla = 'conta_erp10_salida_empresa' and z.company_id = x.fila::uuid;

  -- La cadena, sin ellos: los de después se vuelven a encadenar, con los eslabones seguidos.
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq is not null and chain_seq < v_seq order by chain_seq desc limit 1;
  for r in select e.id from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq order by e.chain_seq loop
    update public.journal_entry set chain_seq = v_seq, prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
    v_seq := v_seq + 1;
  end loop;
  if public._conta_cadena_rota(v_e) <> 0 then raise exception 'QBO · las 7 de Cegid · vuelta atrás: la cadena de huellas no cuadra. No se deshace.'; end if;
  if v_hueco > 0 then raise warning 'QBO · las 7 de Cegid · vuelta atrás: hay % asientos de la serie 1 posteriores: queda el hueco de sus números.', v_hueco; end if;
  raise notice 'QBO · las 7 de Cegid · vuelta atrás: fuera las 7, y lo demás como estaba.';
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
alter table public.customer_invoice_line enable trigger trg_customer_invoice_line_inalterable;
alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;

drop table if exists public.conta_respaldo_i2azfe_siete;

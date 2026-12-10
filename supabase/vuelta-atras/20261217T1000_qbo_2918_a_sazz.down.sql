-- supabase/vuelta-atras/20261217T1000_qbo_2918_a_sazz.down.sql
--
-- Vuelta atrás de la 20261217T1000 (QBO · la 2918 al cliente 894): todo como estaba, desde su respaldo
-- (conta_respaldo_2918_sazz): la factura con su cliente y su PDF de antes (el documento de su asiento, el de antes; fuera
-- el que haya puesto un PDF rehecho), su libro de IVA, sus tres asientos y sus apuntes, la cadena desde el primero con la
-- huella y la anterior que tenía cada asiento (también los 10 de la A21b, que vuelven a no cuadrar como antes), lo de
-- Sumied que cuelga de la factura, GoCardless y las cuotas; fuera lo que añadió (el «Cliente cambiado», las decisiones, el
-- código 894 en su ficha y su apunte, y los «Modificar» de los tres asientos) y, después, la tabla de respaldo.
-- Los asientos validados en la empresa después de la tanda (detrás en la cadena) se vuelven a encadenar detrás de las
-- huellas de antes, con la función de siempre. La huella de las facturas no la tocó la tanda: nada que deshacer ahí.

set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_e    constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_inv  constant uuid := '4f406236-2dbd-4e91-89e4-667e614166a2';
  v_ent  constant uuid := '6a400d06-4c93-4686-bd68-fe4ea545ed29';
  v_lote uuid; v_max bigint; v_prev text; f record; r record;
begin
  if to_regclass('public.conta_respaldo_2918_sazz') is null then
    raise notice 'QBO 2918 · vuelta atrás: no hay respaldo: no hay nada que deshacer.'; return;
  end if;
  select lote into v_lote from public.conta_respaldo_2918_sazz where tabla = 'customer_invoice';
  if v_lote is null then raise notice 'QBO 2918 · vuelta atrás: el respaldo está vacío: no hay nada que deshacer.'; return; end if;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));
  select max((antes->>'chain_seq')::bigint) into v_max from public.conta_respaldo_2918_sazz where tabla = 'journal_entry';

  -- Lo añadido, fuera.
  delete from public.customer_invoice_event where invoice_id = v_inv and kind = 'cliente_cambiado' and detail->>'lote' = v_lote::text;
  delete from public.conta_asiento_modificado m using public.conta_respaldo_2918_sazz x
   where x.tabla = 'añadido:conta_asiento_modificado' and m.id::text = x.fila;
  delete from public.conta_gestoria_decision d using public.conta_respaldo_2918_sazz x
   where x.tabla = 'añadido:conta_gestoria_decision' and d.id::text = x.fila;
  delete from public.conta_cegid_atado a using public.conta_respaldo_2918_sazz x
   where x.tabla = 'añadido:conta_cegid_atado' and a.id::text = x.fila;

  -- La factura, su documento y su libro de IVA.
  update public.customer_invoice i set party_id = (x.antes->>'party_id')::uuid, customer = x.antes->'customer',
         pdf_path = x.antes->>'pdf_path', pdf_sha256 = x.antes->>'pdf_sha256', pdf_bytes = (x.antes->>'pdf_bytes')::int, updated_at = now()
    from public.conta_respaldo_2918_sazz x where x.tabla = 'customer_invoice' and i.id::text = x.fila;
  delete from public.journal_entry_document where entry_id = v_ent and kind = 'factura_expedida';
  insert into public.journal_entry_document
  select (jsonb_populate_record(null::public.journal_entry_document, x.antes)).* from public.conta_respaldo_2918_sazz x where x.tabla = 'journal_entry_document';
  for f in select * from public.conta_respaldo_2918_sazz where tabla = 'vat_book_entry' loop
    update public.vat_book_entry v set party_id = (f.antes->>'party_id')::uuid, counterpart_name = f.antes->>'counterpart_name',
           counterpart_tax_id = f.antes->>'counterpart_tax_id', counterpart_country = f.antes->>'counterpart_country',
           updated_at = (f.antes->>'updated_at')::timestamptz, updated_by_name = f.antes->>'updated_by_name'
     where v.id::text = f.fila;
  end loop;

  -- Los apuntes y los asientos: su cabecera y, desde el primero, la huella y la anterior que tenía cada uno.
  for f in select * from public.conta_respaldo_2918_sazz where tabla = 'journal_line' loop
    update public.journal_line l set company_account_id = (f.antes->>'company_account_id')::uuid, party_id = (f.antes->>'party_id')::uuid,
           concept = f.antes->>'concept'
     where l.id::text = f.fila;
  end loop;
  update public.journal_entry e set party_id = (x.antes->>'party_id')::uuid, concept = x.antes->>'concept', updated_at = (x.antes->>'updated_at')::timestamptz
    from public.conta_respaldo_2918_sazz x where x.tabla = 'journal_entry' and (x.antes->>'de_la_tanda')::boolean and e.id::text = x.fila;
  update public.journal_entry e set prev_hash = x.antes->>'prev_hash', hash = x.antes->>'hash'
    from public.conta_respaldo_2918_sazz x where x.tabla = 'journal_entry' and e.id::text = x.fila;
  if exists (select 1 from public.journal_entry e join public.conta_respaldo_2918_sazz x on x.tabla = 'journal_entry' and x.fila = e.id::text
              where e.hash is distinct from x.antes->>'hash' or e.prev_hash is distinct from x.antes->>'prev_hash'
                 or e.chain_seq is distinct from (x.antes->>'chain_seq')::bigint) then
    raise exception 'QBO 2918 · vuelta atrás: la cadena de asientos no ha quedado como antes. No se deshace.';
  end if;
  -- Los validados después de la tanda, detrás en la cadena: otra vez encadenados detrás de las huellas de antes.
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq = v_max;
  for r in select e.id from public.journal_entry e where e.company_id = v_e and e.chain_seq > v_max order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev where id = r.id;
    update public.journal_entry set hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
  -- Los tres asientos, con su contenido de antes, dan su huella de antes.
  if exists (select 1 from public.journal_entry e join public.conta_respaldo_2918_sazz x on x.tabla = 'journal_entry' and x.fila = e.id::text
              where (x.antes->>'de_la_tanda')::boolean and e.hash is distinct from public.journal_huella(e.prev_hash, public.journal_entry_canonico(e.id))) then
    raise exception 'QBO 2918 · vuelta atrás: los tres asientos no dan su huella de antes. No se deshace.';
  end if;

  -- Lo de Sumied que cuelga de la factura.
  for f in select * from public.conta_respaldo_2918_sazz where tabla = 'conta_gc_asiento' loop
    update public.conta_gc_asiento a set cuenta = f.antes->>'cuenta', nombre = f.antes->>'nombre', concepto = f.antes->>'concepto'
     where a.company_id = v_e and a.gc_id = f.fila;
  end loop;
  update public.conta_factura_sumied_emitida m set cliente = (x.antes->>'cliente')::int
    from public.conta_respaldo_2918_sazz x where x.tabla = 'conta_factura_sumied_emitida' and m.invoice_id::text = x.fila;

  -- GoCardless.
  for f in select * from public.conta_respaldo_2918_sazz where tabla = 'conta_gc_enlace' loop
    delete from public.conta_gc_enlace where company_id = v_e and gc_cliente_id = f.fila;
    if f.antes is not null then
      insert into public.conta_gc_enlace select (jsonb_populate_record(null::public.conta_gc_enlace, f.antes)).*;
    end if;
  end loop;
  update public.conta_gc_cliente g set party_id = (x.antes->>'party_id')::uuid, casado_por = x.antes->>'casado_por'
    from public.conta_respaldo_2918_sazz x where x.tabla = 'conta_gc_cliente' and g.company_id = v_e and g.gc_id = x.fila;
  for f in select * from public.conta_respaldo_2918_sazz where tabla = 'conta_cobro_cliente' loop
    delete from public.conta_cobro_cliente where company_id = v_e and party_id::text = f.fila;
    if f.antes is not null then
      insert into public.conta_cobro_cliente select (jsonb_populate_record(null::public.conta_cobro_cliente, f.antes)).*;
    end if;
  end loop;
  update public.conta_mandato cm set party_id = (x.antes->>'party_id')::uuid
    from public.conta_respaldo_2918_sazz x where x.tabla = 'conta_mandato' and cm.id::text = x.fila;

  -- Las cuotas.
  update public.conta_linea l set party_id = (x.antes->>'party_id')::uuid, updated_at = (x.antes->>'updated_at')::timestamptz,
         updated_by_name = x.antes->>'updated_by_name'
    from public.conta_respaldo_2918_sazz x where x.tabla = 'conta_linea' and l.id::text = x.fila;
  update public.conta_tarifa t set party_id = (x.antes->>'party_id')::uuid
    from public.conta_respaldo_2918_sazz x where x.tabla = 'conta_tarifa' and t.id::text = x.fila;
  update public.conta_gc_importacion i set party_id = (x.antes->>'party_id')::uuid
    from public.conta_respaldo_2918_sazz x where x.tabla = 'conta_gc_importacion' and i.company_id = v_e and i.suscripcion_gc_id = x.fila;

  raise notice 'QBO 2918 · vuelta atrás: la 2918, sus tres asientos, la cadena, GoCardless y las cuotas, como estaban.';
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;

drop table if exists public.conta_respaldo_2918_sazz;

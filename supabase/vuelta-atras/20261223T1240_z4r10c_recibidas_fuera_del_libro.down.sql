-- supabase/vuelta-atras/20261223T1240_z4r10c_recibidas_fuera_del_libro.down.sql
--
-- Vuelta atrás de la 20261223T1240 (QBO · las 91 compras que no estaban como en ERP10): todo como estaba, desde su respaldo
-- (conta_respaldo_z4r10c_recibidas): fuera las líneas del libro y las facturas que añadió; los apuntes, sin su marca de IVA; las facturas que
-- enlazó, en el asiento y con el proveedor de antes (lo pendiente y el estado no los tocó: se quedan como estén); y la cadena, vuelta a
-- encadenar desde el primer asiento que cambió, con la función de siempre. Después, fuera la tabla de respaldo.
-- PARA, sin tocar nada, si una de las facturas que añadió tiene después un pago, está en una remesa, casada con el banco o rectificada: se
-- perdería; o si Sumied ya ha presentado el 303 de uno de esos trimestres.

-- Los candados de lo que trae solo de ERP10 (ESP6), en su orden y antes de cerrar las tablas: que no entre un asiento a medias.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
select pg_advisory_xact_lock(hashtextextended('journal_entry_numero:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_seq bigint; v_prev text; v_n int; r record;
begin
  if to_regclass('public.conta_respaldo_z4r10c_recibidas') is null then
    raise notice 'QBO recibidas · vuelta atrás: no hay respaldo: no hay nada que deshacer.'; return;
  end if;
  select min((antes->>'chain_seq')::bigint) into v_seq from public.conta_respaldo_z4r10c_recibidas where tabla = 'journal_entry';
  if v_seq is null then raise notice 'QBO recibidas · vuelta atrás: el respaldo está vacío: no hay nada que deshacer.'; return; end if;

  if exists (select 1 from (select distinct date_trunc('quarter', j.entry_date)::date d from public.conta_respaldo_z4r10c_recibidas x
                              join public.vat_book_entry v on v.id = x.fila::uuid join public.journal_entry j on j.id = v.entry_id where x.tabla = 'añadido:vat_book_entry') q
              where public.conta_iva_presentado(v_e, q.d) is not null) then
    raise exception 'QBO recibidas · vuelta atrás: Sumied ya ha presentado el 303 de uno de esos trimestres. No se deshace.';
  end if;

  -- Lo que se perdería.
  create temp table _z4_vuelta on commit drop as
  select x.fila::uuid as id from public.conta_respaldo_z4r10c_recibidas x where x.tabla = 'añadido:supplier_invoice';
  select (select count(*) from public.supplier_invoice_payment c join _z4_vuelta v on v.id = c.invoice_id)
       + (select count(*) from public.conta_pago_remesa_linea c join _z4_vuelta v on v.id = c.invoice_id)
       + (select count(*) from public.bank_match_item c join _z4_vuelta v on v.id = c.supplier_invoice_id)
       + (select count(*) from public.supplier_invoice c join _z4_vuelta v on v.id = c.corrects_invoice_id) into v_n;
  if v_n > 0 then
    raise exception 'QBO recibidas · vuelta atrás: las facturas que añadió esta tanda ya tienen % pagos, remesas, apuntes del banco o rectificativas. No se deshace.', v_n;
  end if;

  -- Lo añadido, fuera (con la factura van sus tramos).
  delete from public.vat_book_entry v using public.conta_respaldo_z4r10c_recibidas x where x.tabla = 'añadido:vat_book_entry' and v.id = x.fila::uuid;
  delete from public.supplier_invoice i using _z4_vuelta v where i.id = v.id;

  -- Los apuntes y las facturas, como estaban.
  update public.journal_line l set tax_rate_id = (x.antes->>'tax_rate_id')::uuid, tax_base = (x.antes->>'tax_base')::numeric, vat_book = x.antes->>'vat_book', vat_deductible = x.antes->>'vat_deductible'
    from public.conta_respaldo_z4r10c_recibidas x where x.tabla = 'journal_line' and l.id = x.fila::uuid;
  update public.supplier_invoice i set journal_entry_id = (x.antes->>'journal_entry_id')::uuid, supplier_id = (x.antes->>'supplier_id')::uuid, import_mark = x.antes->>'import_mark',
         updated_at = (x.antes->>'updated_at')::timestamptz
    from public.conta_respaldo_z4r10c_recibidas x where x.tabla = 'supplier_invoice' and i.id = x.fila::uuid;

  -- La cadena, desde el primero que cambió hasta el último.
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq is not null and chain_seq < v_seq order by chain_seq desc limit 1;
  for r in select e.id from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
  select count(*) into v_n from public.conta_respaldo_z4r10c_recibidas x join public.journal_entry e on e.id = x.fila::uuid
   where x.tabla = 'journal_entry' and e.hash is distinct from x.antes->>'hash';
  if v_n > 0 then raise warning 'QBO recibidas · vuelta atrás: % huellas no son las de antes: después de la tanda se ha cambiado algún otro asiento. La cadena cuadra.', v_n; end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO recibidas · vuelta atrás: la cadena de huellas no cuadra. No se deshace.';
  end if;
  raise notice 'QBO recibidas · vuelta atrás: los apuntes, el libro, las facturas y la cadena, como estaban.';
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;

drop table if exists public.conta_respaldo_z4r10c_recibidas;

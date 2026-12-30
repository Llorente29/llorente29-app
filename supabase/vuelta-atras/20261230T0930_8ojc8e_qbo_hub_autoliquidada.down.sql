-- supabase/vuelta-atras/20261230T0930_8ojc8e_qbo_hub_autoliquidada.down.sql
--
-- Vuelta atrás de la 20261230T0930 (QBO · el asiento 2/26, autoliquidado): el asiento, el libro, la factura y su envío, como estaban, desde su respaldo
-- (conta_respaldo_8ojc8e_hub); y la cadena, vuelta a encadenar desde él. Después, fuera la tabla de respaldo.
-- PARA, sin tocar nada, si la factura ya está en ERP10 (o se ha pedido su alta) o si Sumied ya ha presentado el 303 del 4T.

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
lock table public.journal_entry, public.journal_line in share row exclusive mode;
select pg_advisory_xact_lock(hashtextextended('journal_entry_numero:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_e  constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_as constant uuid := '709c6ad6-3d2a-437f-842d-dac38f1dbad3';
  v_seq bigint; v_prev text; v_n int; r record;
begin
  if to_regclass('public.conta_respaldo_8ojc8e_hub') is null then raise notice 'QBO 2/26 · vuelta atrás: no hay respaldo: nada que deshacer.'; return; end if;
  if not exists (select 1 from public.conta_respaldo_8ojc8e_hub) then raise notice 'QBO 2/26 · vuelta atrás: el respaldo está vacío: nada que deshacer.'; return; end if;
  if public.conta_iva_presentado(v_e, date '2026-10-01') is not null then
    raise exception 'QBO 2/26 · vuelta atrás: Sumied ya ha presentado el 303 del 4T de 2026. No se deshace.';
  end if;
  if exists (select 1 from public.conta_erp10_envio where entry_id = v_as and (estado <> 'no_pudo' or erp10_documento is not null or alta_pedida_en is not null)) then
    raise exception 'QBO 2/26 · vuelta atrás: la factura ya ha salido a ERP10. No se deshace.';
  end if;

  delete from public.vat_book_entry where entry_id = v_as;
  delete from public.journal_line where entry_id = v_as and position in (2, 3);
  update public.journal_line l set position = (x.antes->>'position')::int from public.conta_respaldo_8ojc8e_hub x where x.tabla = 'journal_line' and l.id = x.fila::uuid;
  update public.supplier_invoice i set vat_operation = x.antes->>'vat_operation' from public.conta_respaldo_8ojc8e_hub x where x.tabla = 'supplier_invoice' and i.id = x.fila::uuid;
  update public.conta_erp10_envio v set clase = x.antes->>'clase', motivo = x.antes->>'motivo' from public.conta_respaldo_8ojc8e_hub x where x.tabla = 'conta_erp10_envio' and v.id = x.fila::uuid;

  select chain_seq into v_seq from public.journal_entry where id = v_as;
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq is not null and chain_seq < v_seq order by chain_seq desc limit 1;
  for r in select e.id from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
  select count(*) into v_n from public.conta_respaldo_8ojc8e_hub x join public.journal_entry e on e.id = x.fila::uuid
   where x.tabla = 'journal_entry' and e.hash is distinct from x.antes->>'hash';
  if v_n > 0 then raise warning 'QBO 2/26 · vuelta atrás: % huellas no son las de antes: después de la tanda se ha cambiado algún otro asiento. La cadena cuadra.', v_n; end if;
  if public._conta_cadena_rota(v_e) <> 0 then raise exception 'QBO 2/26 · vuelta atrás: la cadena de huellas no cuadra. No se deshace.'; end if;
  raise notice 'QBO 2/26 · vuelta atrás: el asiento, el libro, la factura y su envío, como estaban.';
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;

drop table if exists public.conta_respaldo_8ojc8e_hub;

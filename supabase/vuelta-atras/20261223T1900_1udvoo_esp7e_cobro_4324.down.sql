-- supabase/vuelta-atras/20261223T1900_1udvoo_esp7e_cobro_4324.down.sql
-- ESP7e · El cobro 3/4324 vuelve a la 43000290, de su copia, y a la lista de lo que hay que consultar.
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; c_cobro constant uuid := '9aef36d6-3b97-4c6a-9260-30c8bd6d6b6d'; h record;
begin
  select id, antes into h from public.conta_erp10_cambio_hecho where company_id = v_e and clave = '2026|3|4324' and pedido_por = 'Claude (corregido en ERP10 por Julio, 23/12)';
  if h.id is null then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_traer:' || v_e::text, 0));
  lock table public.journal_entry, public.journal_line, public.customer_invoice in share row exclusive mode;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));
  set constraints public.trg_journal_entry_valida_con_pdf immediate;
  alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
  alter table public.journal_line disable trigger trg_journal_line_inalterable;
  update public.journal_entry set party_id = (h.antes->'asiento'->>'party_id')::uuid where id = c_cobro;
  update public.journal_line l set company_account_id = (x->>'company_account_id')::uuid, party_id = (x->>'party_id')::uuid
    from jsonb_array_elements(h.antes->'lineas') x where l.id = (x->>'id')::uuid and l.entry_id = c_cobro;
  perform public._conta_erp10_cambio_encadenar(v_e, (select chain_seq from public.journal_entry where id = c_cobro));
  alter table public.journal_line enable trigger trg_journal_line_inalterable;
  alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
  set constraints public.trg_journal_entry_valida_con_pdf deferred;
  delete from public.conta_erp10_cambio_hecho where id = h.id;
  update public.conta_erp10_cambio set estado = 'consultar', motivo = 'Se hizo en Sumied y salió de aquí a ERP10: hay que decidir cuál de los dos está bien.', igualado_en = null, pedido_por = null
   where company_id = v_e and clave = '2026|3|4324';
end $$;

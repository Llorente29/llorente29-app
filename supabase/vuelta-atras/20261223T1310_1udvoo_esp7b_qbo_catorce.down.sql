-- supabase/vuelta-atras/20261223T1310_1udvoo_esp7b_qbo_catorce.down.sql
-- ESP7b · QBO vuelve a «solo mirar», lo pedido y sin hacer se olvida, y los 3 asientos nacidos en Sumied vuelven a estar como estaban (de su copia).
-- Lo que la función ya haya igualado de los 11 se queda como en ERP10: su copia sigue en conta_erp10_cambio_hecho.
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; h record; v_desde bigint; v_n int := 0;
begin
  if not exists (select 1 from public.conta_erp10_traida_sola where company_id = v_e) then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('conta_traer:' || v_e::text, 0));
  lock table public.journal_entry, public.journal_line, public.customer_invoice in share row exclusive mode;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));
  update public.conta_erp10_traida_sola set igualar_cambios = false, cambiado_en = now(), cambiado_por_nombre = 'Vuelta atrás ESP7b' where company_id = v_e;
  update public.conta_erp10_cambio set pedido_en = null, pedido_por = null where company_id = v_e and estado in ('visto', 'consultar') and pedido_en is not null;
  set constraints public.trg_journal_entry_valida_con_pdf immediate;
  alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
  alter table public.journal_line disable trigger trg_journal_line_inalterable;
  for h in select c.clave, c.antes, (c.antes->'asiento'->>'id')::uuid as id from public.conta_erp10_cambio_hecho c where c.company_id = v_e and c.clave in ('2026|2|412', '2026|3|4324', '2026|3|4358') loop
    update public.journal_entry set entry_date = (h.antes->'asiento'->>'entry_date')::date, party_id = (h.antes->'asiento'->>'party_id')::uuid where id = h.id;
    delete from public.journal_line l where l.entry_id = h.id and not exists (select 1 from jsonb_array_elements(h.antes->'lineas') x where (x->>'id')::uuid = l.id);
    update public.journal_line l set company_account_id = (x->>'company_account_id')::uuid, party_id = (x->>'party_id')::uuid, debit = (x->>'debit')::numeric, credit = (x->>'credit')::numeric
      from jsonb_array_elements(h.antes->'lineas') x where l.id = (x->>'id')::uuid;
    v_n := v_n + 1;
  end loop;
  if v_n > 0 then
    select min(j.chain_seq) into v_desde from public.journal_entry j where j.id in (select (c.antes->'asiento'->>'id')::uuid from public.conta_erp10_cambio_hecho c where c.company_id = v_e and c.clave in ('2026|2|412', '2026|3|4324', '2026|3|4358'));
    perform public._conta_erp10_cambio_encadenar(v_e, v_desde);
  end if;
  alter table public.journal_line enable trigger trg_journal_line_inalterable;
  alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
  set constraints public.trg_journal_entry_valida_con_pdf deferred;
  delete from public.conta_erp10_cambio_hecho where company_id = v_e and clave in ('2026|2|412', '2026|3|4324', '2026|3|4358');
  update public.conta_erp10_cambio set estado = 'consultar', motivo = 'Se hizo en Sumied y salió de aquí a ERP10: hay que decidir cuál de los dos está bien.', igualado_en = null where company_id = v_e and clave in ('2026|2|412', '2026|3|4324', '2026|3|4358');
end $$;

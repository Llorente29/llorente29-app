-- supabase/vuelta-atras/20261225T1720_sbek8j_traspasos_cuenta_corriente.down.sql
-- Vuelta atrás de la 20261225T1720: suelta los dos movimientos, que vuelven a «por aclarar», y quita sus asientos del diario con su copia en
-- conta_asiento_borrado. Son los pasos de Bancos › Deshacer (bank_deshacer), que sin una persona delante no puede: su copia pide quién lo hace.
-- El que ya no se puede quitar (salió a ERP10, o hay asientos detrás) se deja como está y se dice: se deshace a mano en Bancos.
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_quien constant text := 'Vuelta atrás de la 20261225T1720'; r record; v_porque text;
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e::text, 0));
  for r in select b.id, b.account_id, b.movement_id, b.journal_entry_id from public.bank_match b join public.journal_entry j on j.id = b.journal_entry_id
            where b.movement_id in ('29a62d92-0e46-49f2-b323-fc41f9ecb444', '74b631d1-d588-4383-8dcb-789ebcd3ac71') and b.company_id = v_e
              and b.status = 'vivo' and b.by_who = 'folvy' and b.entry_created
            order by j.number desc loop
    v_porque := public._bank_asiento_razon_contra(r.journal_entry_id);
    if v_porque is not null then
      raise notice 'Traspasos 05/11: uno se queda como está (%). Se deshace a mano en Bancos.', v_porque;
      continue;
    end if;
    delete from public.conta_justificante_revision where movement_id = r.movement_id and company_id = v_e;
    update public.bank_match set status = 'deshecho', undone_at = now(), undone_by_name = v_quien, undo_reason = v_quien where id = r.id;
    update public.bank_movement set status = 'por_aclarar', confidence = 'duda', reason = 'No hay factura: ¿la subes o es un pago sin factura?', updated_at = now() where id = r.movement_id;
    insert into public.conta_asiento_borrado (lote, account_id, company_id, que, entry_id, asiento, lineas, iva, documentos, enlaces, numero_antes, cadena_antes, motivo, quien)
    select gen_random_uuid(), e.account_id, e.company_id, 'asiento', e.id, to_jsonb(e),
           (select coalesce(jsonb_agg(to_jsonb(l) order by l.position), '[]') from public.journal_line l where l.entry_id = e.id),
           '[]'::jsonb, '[]'::jsonb, '{}'::jsonb, e.number, jsonb_build_object('chain_seq', e.chain_seq, 'prev_hash', e.prev_hash, 'hash', e.hash), v_quien, v_quien
      from public.journal_entry e where e.id = r.journal_entry_id;
    perform set_config('folvy.asiento_quitar', r.journal_entry_id::text, true);
    delete from public.journal_entry where id = r.journal_entry_id;
    perform set_config('folvy.asiento_quitar', '', true);
    perform public._bank_log(r.account_id, v_e, r.movement_id, r.id, null, 'deshecho', 'folvy', v_quien, jsonb_build_object('asiento', r.journal_entry_id));
  end loop;
end $$;

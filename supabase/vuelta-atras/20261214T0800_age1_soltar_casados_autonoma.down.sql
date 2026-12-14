-- supabase/vuelta-atras/20261214T0800_age1_soltar_casados_autonoma.down.sql
--
-- Vuelta atrás de la 0800 (AGE1): los 5 casados de la autónoma, vivos otra vez con su asiento; sus movimientos como
-- estaban (casados, con su confianza, su porqué y su propuesta); y cada payout apuntando a su casado. Todo desde el
-- respaldo public.conta_age1_antes, que después se quita. Los 5 asientos no los tocó la 0800: no hay nada que devolver.
-- Lo que «Lo que ha hecho Folvy» apuntó al soltar (bank_activity_log) se queda: es historia, y deja dicho que se soltaron
-- y se volvieron a poner.
-- Si un movimiento ya se ha vuelto a casar con otra cosa (vivo), PARA: no se ponen dos casados vivos al mismo movimiento.
-- Sin el respaldo (staging, o si no se aplicó), no hace nada.
-- sin prueba con datos: los datos son de la autónoma y solo están en producción; la prueba con datos es el ensayo de
-- producción, que aplica la tanda y la deshace con esto dentro de su transacción y compara las cuentas «como antes». En
-- staging la llama supabase/staging/sql/20261214_age1_soltar_casados_prueba.sql, sin datos.
do $$
declare x record; v_n int;
begin
  if to_regclass('public.conta_age1_antes') is null then return; end if;
  if exists (select 1 from public.bank_match bm join public.conta_age1_antes a on a.movement_id = bm.movement_id
              where bm.status = 'vivo' and bm.id <> a.match_id) then
    raise exception 'AGE1 · vuelta atrás de la 0800: algún movimiento ya está casado con otra cosa: no se devuelve nada.';
  end if;
  for x in select * from public.conta_age1_antes loop
    update public.bank_match set status = 'vivo', journal_entry_id = (x.casado ->> 'journal_entry_id')::uuid,
           undone_at = null, undone_by = null, undone_by_name = null, undo_reason = null
     where id = x.match_id;
    update public.bank_movement set status = x.mov_status, confidence = x.mov_confidence, reason = x.mov_reason, proposal = x.mov_proposal, updated_at = now()
     where id = x.movement_id;
    update public.conta_gc_payout set match_id = x.match_id
     where company_id = (x.casado ->> 'company_id')::uuid and gc_id = x.payout_gc_id;
  end loop;
  select count(*) into v_n from public.bank_match bm join public.conta_age1_antes a on a.match_id = bm.id
   where bm.status = 'vivo' and bm.journal_entry_id = (a.casado ->> 'journal_entry_id')::uuid;
  if v_n <> (select count(*) from public.conta_age1_antes) then raise exception 'AGE1 · vuelta atrás de la 0800: no han vuelto todos los casados (%).', v_n; end if;
  drop table public.conta_age1_antes;
  raise notice 'AGE1 · vuelta atrás de la 0800: los % casados, como estaban.', v_n;
end $$;

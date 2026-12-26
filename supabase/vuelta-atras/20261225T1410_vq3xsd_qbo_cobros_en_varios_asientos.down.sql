-- supabase/vuelta-atras/20261225T1410_vq3xsd_qbo_cobros_en_varios_asientos.down.sql
-- Vuelta atrás: los 12 cobros, sin conciliar y como estaban. Los asientos no se tocan (tampoco los tocó la 1410). Si alguien ha deshecho uno en Bancos después, ese se deja como esté.
do $$
declare r record;
begin
  for r in select k.movement_id, k.antes, k.asientos from public.conta_respaldo_vq3xsd_banco k loop
    if (select count(*) from public.bank_match m where m.movement_id = r.movement_id and m.status = 'vivo' and m.kind = 'asiento' and m.journal_entry_id = any(r.asientos)) = cardinality(r.asientos) then
      delete from public.bank_match where movement_id = r.movement_id and status = 'vivo';
      update public.bank_movement set status = r.antes->>'status', confidence = r.antes->>'confidence', reason = r.antes->>'reason', proposal = nullif(r.antes->'proposal', 'null'::jsonb), updated_at = now()
       where id = r.movement_id;
    end if;
  end loop;
end $$;
drop table if exists public.conta_respaldo_vq3xsd_banco;

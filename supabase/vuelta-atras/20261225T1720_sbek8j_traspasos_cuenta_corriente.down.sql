-- supabase/vuelta-atras/20261225T1720_sbek8j_traspasos_cuenta_corriente.down.sql
-- Vuelta atrás de la 20261225T1720: los deshace como lo haría una persona en Bancos (bank_deshacer), que quita el asiento o, si ya está en ERP10, lo anula con
-- otro. Los dos movimientos vuelven a «por aclarar».
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; r record;
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  for r in select b.id, b.movement_id from public.bank_match b join public.journal_entry j on j.id = b.journal_entry_id
            where b.movement_id in ('29a62d92-0e46-49f2-b323-fc41f9ecb444', '74b631d1-d588-4383-8dcb-789ebcd3ac71') and b.company_id = v_e and b.status = 'vivo' and b.by_who = 'folvy'
            order by j.number desc loop
    delete from public.conta_justificante_revision where movement_id = r.movement_id and company_id = v_e and quien = 'Claude (decidido por Julio, 25/12)';
    perform public.bank_deshacer(r.id, 'Vuelta atrás de la tanda del 25/12');
    update public.bank_movement set status = 'por_aclarar', updated_at = now() where id = r.movement_id;
  end loop;
end $$;

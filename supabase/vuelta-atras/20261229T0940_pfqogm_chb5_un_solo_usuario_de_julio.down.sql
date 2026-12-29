-- Vuelta atrás de 20261229T0940_pfqogm_chb5_un_solo_usuario_de_julio: el usuario viejo vuelve a estar activo en ese despacho y deja de estar unido.
-- No hay nada más que devolver: la unión no movió ninguna tarea, ficha, cliente ni conversación (era una guarda).
do $$
declare v_cuenta uuid; v_viejo uuid;
begin
  select x.account_id, x.user_id into v_cuenta, v_viejo from public.conta_crm_usuario_unido x where x.recuento ->> 'tanda' = '20261229T0940_pfqogm_chb5_un_solo_usuario_de_julio';
  if v_viejo is null then raise notice 'CHB5: nada que devolver.'; return; end if;
  update public.user_profiles set active = true where account_id = v_cuenta and user_id = v_viejo;
  delete from public.conta_crm_usuario_unido where account_id = v_cuenta and user_id = v_viejo;
end $$;

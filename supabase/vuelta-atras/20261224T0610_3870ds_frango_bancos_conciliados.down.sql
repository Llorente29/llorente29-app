-- supabase/vuelta-atras/20261224T0610_3870ds_frango_bancos_conciliados.down.sql
--
-- VUELTA ATRÁS de la 20261224T0610 (3870ds): quita de Bancos lo que esa tanda cargó en Frango (cuentas, extractos, movimientos y casados). El diario no se toca:
-- ningún asiento nació de ahí. Si después de la tanda alguien ha cargado otro extracto o ha casado algo creando un asiento, PARA y no quita nada.
do $$
declare v_e constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
begin
  if not exists (select 1 from public.treasury_account where company_id = v_e) then raise notice 'Frango · Bancos: no hay nada que quitar.'; return; end if;
  if (select count(*) from public.bank_movement where company_id = v_e) <> 1752 or (select count(*) from public.bank_statement where company_id = v_e) <> 24
     or exists (select 1 from public.bank_match where company_id = v_e and entry_created) then
    raise exception 'Frango · Bancos: hay algo más que lo cargado por la 0610. No se quita nada.';
  end if;
  delete from public.bank_activity_log where company_id = v_e;
  delete from public.bank_match_item i using public.bank_match k where k.id = i.match_id and k.company_id = v_e;
  delete from public.bank_match where company_id = v_e;
  delete from public.bank_movement where company_id = v_e;
  delete from public.bank_statement where company_id = v_e;
  delete from public.bank_rule where company_id = v_e and seed = 'partida';
  delete from public.company_account_link where company_id = v_e and entity = 'bank_account';
  delete from public.treasury_account where company_id = v_e;
end $$;

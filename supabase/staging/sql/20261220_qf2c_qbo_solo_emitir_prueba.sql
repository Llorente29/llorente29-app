-- supabase/staging/sql/20261220_qf2c_qbo_solo_emitir_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de la 0015 (qf2c_qbo_solo_emitir), que el ensayo pone delante. Todo en ROLLBACK.
--   1 · La puerta (conta_qbo_solo_como) no deja entrar sin la clave de servicio. 2 · Con la llave de emitir apagada, no hace nada.
--   3 · Con la llave encendida y sin quién firma, tampoco. 4 · No envía con la llave de enviar apagada.
--   5 · El despertar de QF2b sigue igual, y el del remate (conta_qbo_solo_rematar_despertar) no actúa fuera de 10:00–12:00 ni sin la llave.
--   6 · Con quién firma (un administrador de la cuenta, si la base lo tiene): al pedir quita un cargo devuelto, uno con el estado vacío y
--       uno que no está en conta_gc_cobro (F15), y no pide nada. 7 · No envía una factura que no emitió la vuelta.
-- sin usuario: la puerta es solo del servicio (auth.role() = service_role, por request.jwt.claims); se prueba con y sin esa clave.
begin;
do $$
declare v_c uuid; v_err text; v_adm uuid; v_r jsonb;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA QF2c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_qbo_solo_como(uuid, text, jsonb)') is null then raise exception 'PRUEBA QF2c · 0: falta la 0015 delante.'; end if;
  select id into v_c from public.company limit 1;
  insert into public.conta_qbo_solo (company_id, account_id) select id, account_id from public.company where id = v_c on conflict (company_id) do nothing;

  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  begin perform public.conta_qbo_solo_como(v_c, 'pedir', '{"mes":"2027-01","facturas":[]}'); v_err := null;
  exception when others then v_err := sqlerrm; end;
  if v_err is null or v_err not like 'Solo la vuelta del servidor%' then raise exception 'PRUEBA QF2c · 1: sin servicio no debe entrar (%).', v_err; end if;

  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  begin perform public.conta_qbo_solo_como(v_c, 'pedir', '{"mes":"2027-01","facturas":[]}'); v_err := null;
  exception when others then v_err := sqlerrm; end;
  if v_err is null or v_err not like 'La llave de emitir%apagada%' then raise exception 'PRUEBA QF2c · 2: con la llave apagada no debe hacer nada (%).', v_err; end if;

  update public.conta_qbo_solo set emitir = true where company_id = v_c;
  begin perform public.conta_qbo_solo_como(v_c, 'pedir', '{"mes":"2027-01","facturas":[]}'); v_err := null;
  exception when others then v_err := sqlerrm; end;
  if v_err is null or v_err not like 'Falta quién firma%' then raise exception 'PRUEBA QF2c · 3: sin quién firma no debe hacer nada (%).', v_err; end if;

  begin perform public.conta_qbo_solo_como(v_c, 'envio_empezar', '{"factura":"00000000-0000-0000-0000-000000000009"}'); v_err := null;
  exception when others then v_err := sqlerrm; end;
  if v_err is null or v_err not like 'La llave de enviar%apagada%' then raise exception 'PRUEBA QF2c · 4: con la llave de enviar apagada no debe enviar (%).', v_err; end if;

  if (public.conta_qbo_solo_despertar(timestamptz '2026-12-23 10:00+01')->>'hace')::boolean then raise exception 'PRUEBA QF2c · 5: el despertar de QF2b solo a las 9:00.'; end if;
  if (public.conta_qbo_solo_rematar_despertar(timestamptz '2026-12-23 13:00+01')->>'hace')::boolean then raise exception 'PRUEBA QF2c · 5: el remate a las 13:00 no actúa.'; end if;
  if (public.conta_qbo_solo_rematar_despertar(timestamptz '2026-12-23 10:00+01')->>'hace')::boolean then raise exception 'PRUEBA QF2c · 5: sin la llave (ni la empresa de QBO) el remate no actúa.'; end if;

  select up.user_id into v_adm from public.user_profiles up join public.company c on c.account_id = up.account_id
   where c.id = v_c and up.active and up.role = 'admin' and up.user_id is not null limit 1;
  if v_adm is null then
    raise notice 'PRUEBA QF2c · 6 y 7: sin un administrador en la cuenta de prueba, no se prueban con datos (sí en el ensayo contra la base).';
  else
    update public.conta_qbo_solo set actuar_como = v_adm where company_id = v_c;
    insert into public.conta_gc_cobro (company_id, account_id, gc_id, estado) select v_c, account_id, 'PMPRUEBAQF2CDEV', 'charged_back' from public.company where id = v_c;
    insert into public.conta_gc_cobro (company_id, account_id, gc_id, estado) select v_c, account_id, 'PMPRUEBAQF2CNUL', null from public.company where id = v_c;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    v_r := public.conta_qbo_solo_como(v_c, 'pedir', jsonb_build_object('mes', '2027-01', 'fuera', '[]'::jsonb, 'facturas', jsonb_build_array(
      jsonb_build_object('cliente', 1, 'total_cent', 100, 'cobros', jsonb_build_array('PMPRUEBAQF2CDEV')),
      jsonb_build_object('cliente', 2, 'total_cent', 100, 'cobros', jsonb_build_array('PMPRUEBAQF2CNUL')),
      jsonb_build_object('cliente', 3, 'total_cent', 100, 'cobros', jsonb_build_array('PMPRUEBAQF2CNOESTA')))));
    if (v_r->>'pedido')::boolean or jsonb_array_length(v_r->'quitadas') <> 3 then raise exception 'PRUEBA QF2c · 6: debía quitar los tres cargos y no pedir nada (%).', v_r; end if;
    update public.conta_qbo_solo set enviar = true where company_id = v_c;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    begin perform public.conta_qbo_solo_como(v_c, 'envio_empezar', '{"factura":"00000000-0000-0000-0000-000000000009"}'); v_err := null;
    exception when others then v_err := sqlerrm; end;
    if v_err is null or v_err not like 'Esa factura no la emitió la vuelta sola%' then raise exception 'PRUEBA QF2c · 7: no debe enviar lo que no emitió (%).', v_err; end if;
  end if;
end $$;
select 'PRUEBA QF2c: todo en verde' as resultado;
rollback;

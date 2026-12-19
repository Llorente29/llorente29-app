-- supabase/staging/sql/20261220_qf2c_qbo_solo_emitir_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de la 0015 (qf2c_qbo_solo_emitir), que el ensayo pone delante. Todo en ROLLBACK.
--   1 · La puerta (conta_qbo_solo_como) no deja entrar sin la clave de servicio. 2 · Con la llave de emitir apagada, no hace nada.
--   3 · Con la llave encendida y sin quién firma, tampoco. 4 · No envía con la llave de enviar apagada.
--   5 · El despertar sigue sin actuar fuera de las 9:00 y las 10:00 de Madrid, y sin la empresa de QBO (staging).
-- sin usuario: la puerta es solo del servicio (auth.role() = service_role, por request.jwt.claims); se prueba con y sin esa clave.
begin;
do $$
declare v_c uuid; v_err text;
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

  if (public.conta_qbo_solo_despertar(timestamptz '2026-12-23 11:00+01')->>'hace')::boolean then raise exception 'PRUEBA QF2c · 5: a las 11:00 no actúa.'; end if;
  if (public.conta_qbo_solo_despertar(timestamptz '2026-12-23 10:00+01')->>'hace')::boolean then raise exception 'PRUEBA QF2c · 5: sin la empresa de QBO no debe actuar.'; end if;
end $$;
select 'PRUEBA QF2c: todo en verde' as resultado;
rollback;

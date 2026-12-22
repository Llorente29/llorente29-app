-- supabase/staging/sql/20261222_ian6_acciones_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de IAN6 (20261222T1330_ian6_acciones), en una transacción con ROLLBACK y con datos inventados.
-- Cuenta A de la semilla C01 (administradora a1) y la B (b1).
--   1 · Confirmar una tarea la crea con lo corregido, colgada de su cliente y con su fecha. 2 · Dos veces, solo una. 3 · Una nota se apunta.
--   4 · Descartar no crea nada. 5 · Sin título no se hace y sigue pendiente. 6 · Otra persona no la hace, y a mano no se escribe.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA IAN6: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_agente_accion_hacer(uuid,integer,jsonb)') is null then raise exception 'PRUEBA IAN6 · 0: falta la 1330 delante.'; end if;
end $$;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; ua constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; c constant uuid := '1a060000-0000-4000-8000-000000000001';
begin
  insert into public.party (id, account_id, name, source) values (c, a, 'Sociedad Inventada IAN6 SL', 'manual');
  insert into public.party_role (party_id, account_id, role) values (c, a, 'customer') on conflict do nothing;
  update public.user_active_account set account_id = a where user_id = ua;
  insert into public.conta_crm_agente_pregunta (id, account_id, user_id, charla_id, agente, pregunta, respuesta, estado, acciones)
  values ('1a060000-0000-4000-8000-0000000000f1', a, ua, gen_random_uuid(), 'tramites', 'x', 'y', 'bien', jsonb_build_array(
    jsonb_build_object('tipo', 'tarea', 'estado', 'pendiente', 'cliente_id', c, 'cliente', 'Sociedad Inventada IAN6 SL', 'titulo', 'Pedir papeles', 'responsable_id', ua, 'vence', '2027-01-15'),
    jsonb_build_object('tipo', 'nota', 'estado', 'pendiente', 'cliente_id', c, 'cliente', 'Sociedad Inventada IAN6 SL', 'texto', 'Nota inventada'),
    jsonb_build_object('tipo', 'tarea', 'estado', 'pendiente', 'titulo', 'Tarea sin cliente IAN6', 'responsable_id', ua)));
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare q constant uuid := '1a060000-0000-4000-8000-0000000000f1'; c constant uuid := '1a060000-0000-4000-8000-000000000001'; j jsonb; n int;
begin
  begin perform public.conta_crm_agente_accion_hacer(q, 0, '{"titulo": "  "}'); raise exception 'PRUEBA IAN6 · 5: ¡una tarea sin título!'; exception when invalid_parameter_value then null; end;
  j := public.conta_crm_agente_accion_hacer(q, 0, '{"titulo": "Pedir las escrituras IAN6", "vence": "2027-01-20"}');
  select count(*) into n from public.conta_crm_tarea t where t.id = (j ->> 'ref')::uuid and t.party_id = c and t.titulo = 'Pedir las escrituras IAN6' and t.responsable_id = auth.uid()
     and (t.vence_at at time zone 'Europe/Madrid')::date = date '2027-01-20';
  if n <> 1 or j ->> 'estado' <> 'hecha' then raise exception 'PRUEBA IAN6 · 1: la tarea no sale bien: %', j; end if;
  begin perform public.conta_crm_agente_accion_hacer(q, 0); raise exception 'PRUEBA IAN6 · 2: ¡se hace dos veces!'; exception when object_not_in_prerequisite_state then null; end;
  if (select count(*) from public.conta_crm_tarea t where t.party_id = c) <> 1 then raise exception 'PRUEBA IAN6 · 2: hay más de una tarea.'; end if;
  j := public.conta_crm_agente_accion_hacer(q, 1);
  if not exists (select 1 from public.conta_crm_cliente_nota x where x.id = (j ->> 'ref')::uuid and x.party_id = c and x.texto = 'Nota inventada' and x.autor_id = auth.uid()) then raise exception 'PRUEBA IAN6 · 3: la nota no sale: %', j; end if;
  perform public.conta_crm_agente_accion_apuntar(q, 2, 'descartada');
  begin perform public.conta_crm_agente_accion_hacer(q, 2); raise exception 'PRUEBA IAN6 · 4: ¡hace una descartada!'; exception when object_not_in_prerequisite_state then null; end;
  if exists (select 1 from public.conta_crm_tarea t where t.titulo = 'Tarea sin cliente IAN6') then raise exception 'PRUEBA IAN6 · 4: ¡la descartada se ha creado!'; end if;
  begin update public.conta_crm_agente_pregunta set acciones = '[]' where id = q; raise exception 'PRUEBA IAN6 · 6: ¡se escribe a mano!'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$ begin
  begin perform public.conta_crm_agente_accion_apuntar('1a060000-0000-4000-8000-0000000000f1', 1, 'descartada'); raise exception 'PRUEBA IAN6 · 6: ¡la toca otra persona!'; exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_agente_accion_hacer('1a060000-0000-4000-8000-0000000000f1', 1); raise exception 'PRUEBA IAN6 · 6: ¡la hace otra persona!'; exception when no_data_found then null; end;
end $$;
reset role;
do $$ begin raise notice 'PRUEBA IAN6 EN VERDE'; end $$;
rollback;

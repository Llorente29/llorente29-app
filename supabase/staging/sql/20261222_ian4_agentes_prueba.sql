-- supabase/staging/sql/20261222_ian4_agentes_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de IAN4 (20261222T0800_ian4_agentes): las listas de los agentes, el gasto y el rastro. En
-- una transacción con ROLLBACK y con datos inventados. Cuenta A de la semilla C01 (administradora a1) y la B (b1).
--   1 · Cada lista contesta, con su cliente y quien lo lleva. 2 · Apagado no contesta; encendido, sí; al llegar al tope, para.
--   3 · Una pregunta terminada se recuerda en su charla y suma su coste. 4 · B no lee nada de A, y nadie escribe el gasto a mano.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA IAN4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_agente_lista(uuid,text,date,date)') is null then raise exception 'PRUEBA IAN4 · 0: falta la 0800 delante.'; end if;
end $$;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; ua constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; c constant uuid := '1a040000-0000-4000-8000-000000000001';
        e uuid := (select id from public.company where account_id = a order by id limit 1); o uuid; em uuid; p1 uuid; r uuid; s uuid;
begin
  insert into public.party (id, account_id, name, source) values (c, a, 'Sociedad Inventada IAN4 SL', 'manual');
  insert into public.party_role (party_id, account_id, role) values (c, a, 'customer') on conflict do nothing;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, origen, estado) values (a, c, 'general', ua, 'sumied', 'vigente');
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'ian4', 'Trámite', 'Trámites') returning id into o;
  insert into public.conta_crm_embudo (account_id, objeto_id, clave, nombre, orden) values (a, o, 'ian4', 'Constitución IAN4', 1) returning id into em;
  insert into public.conta_crm_paso (account_id, embudo_id, clave, nombre, orden) values (a, em, 'notaria', 'Notaría', 1) returning id into p1;
  insert into public.conta_crm_registro (account_id, objeto_id, embudo_id, paso_id, titulo, party_id) values (a, o, em, p1, 'Trámite inventado IAN4', c) returning id into r;
  insert into public.conta_crm_tarea (account_id, registro_id, titulo, responsable_id, vence_at) values (a, r, 'Tarea inventada IAN4', ua, now() - interval '3 days');
  insert into public.conta_crm_cliente_modelo (account_id, party_id, form_code, cadence, valid_from, origen, creado_por_nombre) values (a, c, '303', 'quarterly', date '2026-01-01', 'manual', 'Prueba');
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, previsto_cent, mandado_cent, cobrado_cent, devuelto_cent) values (a, e, c, to_char(public.conta_hoy(), 'YYYY-MM'), 'cobrado', 12345, 12345, 12345, 0);
  update public.user_active_account set account_id = a where user_id = ua;
  delete from public.conta_crm_agente_ajuste where account_id = a;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c constant text := '1a040000-0000-4000-8000-000000000001'; l text; j jsonb; f jsonb;
begin
  foreach l in array array['clientes', 'tareas', 'tramites', 'obligaciones'] loop
    j := public.conta_crm_agente_lista(a, l);
    select x into f from jsonb_array_elements(j -> 'filas') x where x ->> 'cliente_id' = c limit 1;
    if f is null or f ->> 'cliente' <> 'Sociedad Inventada IAN4 SL' or f ->> 'lo_llevan' is null then raise exception 'PRUEBA IAN4 · 1: % no trae al cliente con quien lo lleva: %', l, left(j::text, 400); end if;
    if l = 'tareas' and not (f ->> 'vencida')::boolean then raise exception 'PRUEBA IAN4 · 1: la tarea no sale vencida: %', f; end if;
  end loop;
  perform public.conta_crm_agente_lista(a, 'servicios'); perform public.conta_crm_agente_lista(a, 'servicios', '2026-01-01', '2026-12-31');
  perform public.conta_crm_agente_lista(a, 'tareas', '2026-01-01', '2026-12-31'); perform public.conta_crm_agente_lista(a, 'tramites', '2026-01-01', null);
  perform public.conta_crm_agente_lista(a, 'obligaciones', null, '2027-04-30'); perform public.conta_cobro_agente_lista(a, 'facturas');
  j := public.conta_cobro_agente_lista(a, 'recibos');
  if not exists (select 1 from jsonb_array_elements(j -> 'filas') x where x ->> 'cliente_id' = c and (x ->> 'cobrado')::numeric = 123.45 and x ->> 'responsable' is not null) then raise exception 'PRUEBA IAN4 · 1: el recibo no sale bien: %', left(j::text, 400); end if;
  begin perform public.conta_crm_agente_lista(a, 'nominas_de_todos'); raise exception 'PRUEBA IAN4 · 1: ¡contesta una lista que no existe!'; exception when invalid_parameter_value then null; end;
  if (public.conta_crm_agente_estado(a) ->> 'activo')::boolean then raise exception 'PRUEBA IAN4 · 2: ¡nace encendido!'; end if;
  begin perform public.conta_crm_agente_empezar(auth.uid(), a, 'cobros', gen_random_uuid(), 'x'); raise exception 'PRUEBA IAN4 · 4: ¡una persona empieza sin pasar por el servidor!'; exception when insufficient_privilege then null; end;
  begin insert into public.conta_crm_agente_pregunta (account_id, user_id, charla_id, agente, pregunta) values (a, auth.uid(), gen_random_uuid(), 'cobros', 'x'); raise exception 'PRUEBA IAN4 · 4: ¡se escribe a mano!'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; ua constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; ch constant uuid := '1a040000-0000-4000-8000-0000000000c1'; j jsonb;
begin
  begin perform public.conta_crm_agente_empezar(ua, a, 'cobros', ch, 'Hola'); raise exception 'PRUEBA IAN4 · 2: ¡contesta apagado!'; exception when insufficient_privilege then null; end;
  insert into public.conta_crm_agente_ajuste (account_id, activo, tope_usd) values (a, true, 1);
  j := public.conta_crm_agente_empezar(ua, a, 'cobros', ch, '¿Quién debe?');
  perform public.conta_crm_agente_terminar((j ->> 'id')::uuid, jsonb_build_object('bien', true, 'respuesta', 'Nadie.', 'modelo', 'inventado', 'entrada', 10, 'salida', 5, 'cache', 0, 'coste', 0.4));
  if j ->> 'clave' <> 'ANTHROPIC_API_KEY' or j ->> 'modelo_preguntas' <> 'claude-haiku-5-5' then raise exception 'PRUEBA IAN4 · 2: no dice con qué contesta: %', j; end if;
  -- Terminada no se cambia.
  perform public.conta_crm_agente_terminar((j ->> 'id')::uuid, jsonb_build_object('bien', true, 'respuesta', 'Otra', 'coste', 0));
  j := public.conta_crm_agente_empezar(ua, a, 'cobros', ch, '¿Seguro?');
  if j -> 'historia' <> '[{"pregunta": "¿Quién debe?", "respuesta": "Nadie."}]'::jsonb then raise exception 'PRUEBA IAN4 · 3: no recuerda la charla: %', j; end if;
  if public.conta_crm_agente_gasto(a) <> 0.9 then raise exception 'PRUEBA IAN4 · 3: el gasto no cuadra: %', public.conta_crm_agente_gasto(a); end if;
  perform public.conta_crm_agente_terminar((j ->> 'id')::uuid, jsonb_build_object('bien', false, 'coste', 0.7));
  begin perform public.conta_crm_agente_empezar(ua, a, 'cobros', ch, 'Otra más'); raise exception 'PRUEBA IAN4 · 2: ¡pasa del tope!'; exception when sqlstate '54000' then null; end;
  begin perform public.conta_crm_agente_empezar('c01b0000-0000-4000-8000-0000000000b1', a, 'cobros', ch, 'Hola'); raise exception 'PRUEBA IAN4 · 4: ¡B pregunta en A!'; exception when insufficient_privilege then null; end;
end $$;
set local role authenticated;
do $$ begin if (select count(*) from public.conta_crm_agente_pregunta) <> 2 then raise exception 'PRUEBA IAN4 · 3: la persona no lee las suyas'; end if; end $$;
reset role;
select set_config('folvy.cuenta_activa', '', true);
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare b uuid := public._cuenta_activa(); begin
  if exists (select 1 from public.conta_crm_agente_pregunta) then raise exception 'PRUEBA IAN4 · 4: ¡B lee las preguntas de A!'; end if;
  begin perform public.conta_crm_agente_lista('c01a0000-0000-4000-8000-00000000000a', 'clientes'); raise exception 'PRUEBA IAN4 · 4: ¡B lee la lista de A!'; exception when insufficient_privilege then null; end;
  begin perform public.conta_cobro_agente_lista('c01a0000-0000-4000-8000-00000000000a', 'recibos'); raise exception 'PRUEBA IAN4 · 4: ¡B lee los recibos de A!'; exception when insufficient_privilege then null; end;
  if public.conta_crm_agente_lista(b, 'clientes')::text like '%IAN4%' or public.conta_crm_agente_lista(b, 'tareas')::text like '%IAN4%' or public.conta_cobro_agente_lista(b, 'recibos')::text like '%1a040000%' then raise exception 'PRUEBA IAN4 · 4: ¡sale algo de A en B!'; end if;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.conta_crm_agente_lista(uuid,text,date,date)', 'execute') or has_table_privilege('anon', 'public.conta_crm_agente_pregunta', 'select') then raise exception 'PRUEBA IAN4 · 4: ¡sin sesión se puede!'; end if;
  raise notice 'PRUEBA IAN4 EN VERDE';
end $$;
rollback;

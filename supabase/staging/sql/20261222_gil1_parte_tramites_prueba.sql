-- supabase/staging/sql/20261222_gil1_parte_tramites_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de GIL1 (20261222T1600_gil1_parte_tramites), en una transacción con ROLLBACK y con datos inventados.
-- Cuenta A de la semilla C01 (administradora a1) y la B (b1).
--   1 · Una tarea sin nadie, de un cliente con quien lo lleve, sale para esa persona; la de un cliente sin nadie, no. 2 · Con su responsable
--   fuera, sale lo que vence en su ausencia y no lo de después. 3 · De los papeles, solo la última petición y si ya toca. 4 · Un trámite sale
--   parado solo si pasa del límite de su paso, y con su tarea abierta ya no. 5 · Otra cuenta no lo lee, y sin sesión no se puede llamar.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA GIL1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_agente_tramites_base(uuid)') is null then raise exception 'PRUEBA GIL1 · 0: falta la 1600 delante.'; end if;
end $$;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; ua constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; hoy date := (now() at time zone 'Europe/Madrid')::date;
        p1 constant uuid := '61100000-0000-4000-8000-000000000001'; p2 constant uuid := '61100000-0000-4000-8000-000000000002'; o uuid; e uuid; k uuid;
begin
  insert into public.party (id, account_id, name, source) values (p1, a, 'Inventada GIL1 con responsable', 'manual'), (p2, a, 'Inventada GIL1 sin responsable', 'manual');
  insert into public.party_role (party_id, account_id, role) values (p1, a, 'customer'), (p2, a, 'customer') on conflict do nothing;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, user_id, area, estado, origen) values (a, p1, ua, 'general', 'vigente', 'sumied');
  insert into public.conta_crm_tarea (id, account_id, titulo, party_id, responsable_id, vence_at) values
    ('61100000-0000-4000-8000-0000000000a1', a, 'GIL1 sin nadie', p1, null, null), ('61100000-0000-4000-8000-0000000000a2', a, 'GIL1 sin nadie ni responsable', p2, null, null),
    ('61100000-0000-4000-8000-0000000000a3', a, 'GIL1 vence con su responsable fuera', p1, ua, (hoy + 1 + time '18:00') at time zone 'Europe/Madrid'),
    ('61100000-0000-4000-8000-0000000000a4', a, 'GIL1 vence a la vuelta', p1, ua, (hoy + 9 + time '18:00') at time zone 'Europe/Madrid');
  insert into public.conta_crm_ausencia (account_id, user_id, tipo, desde, hasta) values (a, ua, 'vacaciones', hoy, hoy + 3);
  insert into public.conta_crm_documento_peticion (id, account_id, party_id, requeridos, para, recordar_el, creada_at) values
    ('61100000-0000-4000-8000-0000000000d1', a, p1, array[gen_random_uuid()], 'x@ejemplo.test', hoy - 5, now() - interval '9 days'),
    ('61100000-0000-4000-8000-0000000000d2', a, p1, array[gen_random_uuid()], 'x@ejemplo.test', hoy + 5, now()),
    ('61100000-0000-4000-8000-0000000000d3', a, p2, array[gen_random_uuid()], 'y@ejemplo.test', hoy, now() - interval '9 days');
  select x.id into o from public.conta_crm_objeto x where x.account_id = a order by x.creado_at limit 1;
  insert into public.conta_crm_embudo (account_id, objeto_id, clave, nombre) values (a, o, 'gil1', 'GIL1') returning id into e;
  insert into public.conta_crm_paso (account_id, embudo_id, clave, nombre, orden, dias_max) values (a, e, 'gil1_a', 'Esperando', 1, 10) returning id into k;
  insert into public.conta_crm_registro (id, account_id, objeto_id, embudo_id, paso_id, titulo, party_id) values
    ('61100000-0000-4000-8000-0000000000c1', a, o, e, k, 'GIL1 parado', p1), ('61100000-0000-4000-8000-0000000000c2', a, o, e, k, 'GIL1 en plazo', p1);
  update public.conta_crm_registro set paso_desde = now() - interval '12 days' where id = '61100000-0000-4000-8000-0000000000c1';
  update public.user_active_account set account_id = a where user_id = ua;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb := public.conta_crm_agente_tramites_base(a);
        ids constant text := '$[*].id';
begin
  if not jsonb_path_query_array(j -> 'sin_repartir', ids::jsonpath) @> '["61100000-0000-4000-8000-0000000000a1"]' or j ->> 'sin_repartir' like '%0000000000a2%' or not j -> 'sin_repartir' @> jsonb_build_array(jsonb_build_object('para', auth.uid())) then
    raise exception 'PRUEBA GIL1 · 1: el reparto no sale bien: %', j -> 'sin_repartir'; end if;
  if j ->> 'ausentes' not like '%0000000000a3%' or j ->> 'ausentes' like '%0000000000a4%' then raise exception 'PRUEBA GIL1 · 2: lo de los ausentes no sale bien: %', j -> 'ausentes'; end if;
  if j ->> 'papeles' not like '%0000000000d3%' or j ->> 'papeles' like '%0000000000d1%' or j ->> 'papeles' like '%0000000000d2%' then raise exception 'PRUEBA GIL1 · 3: los papeles no salen bien: %', j -> 'papeles'; end if;
  if j ->> 'parados' not like '%0000000000c1%' or j ->> 'parados' like '%0000000000c2%' then raise exception 'PRUEBA GIL1 · 4: los parados no salen bien: %', j -> 'parados'; end if;
  perform public.conta_crm_tarea_crear(a, '{"titulo": "Trámites · Mover GIL1", "registro_id": "61100000-0000-4000-8000-0000000000c1"}');
  if public.conta_crm_agente_tramites_base(a) ->> 'parados' like '%0000000000c1%' then raise exception 'PRUEBA GIL1 · 4: ¡vuelve a salir con su tarea abierta!'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$ begin
  begin perform public.conta_crm_agente_tramites_base('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA GIL1 · 5: ¡lo lee otra cuenta!'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.conta_crm_agente_tramites_base(uuid)', 'execute') then raise exception 'PRUEBA GIL1 · 5: ¡se puede llamar sin sesión!'; end if;
  raise notice 'PRUEBA GIL1 EN VERDE';
end $$;
rollback;

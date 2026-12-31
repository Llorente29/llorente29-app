-- supabase/staging/sql/20261222_jus1_parte_fiscal_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de JUS1 (20261222T1700_jus1_parte_fiscal), en una transacción con ROLLBACK y con datos inventados.
-- Cuenta A de la semilla C01 (administradora a1) y la B (b1).
--   1 · Un modelo que vence en 30 días sale con su plazo y con quien lleva lo fiscal. 2 · La tarea de Justo lo cubre a él y no a los demás, y
--   al presentarse deja de salir. 3 · Un cliente sin modelos se dice. 4 · Una notificación sale con el plazo encima, y con su tarea ya no.
--   5 · Otra cuenta no lo lee, y sin sesión no se puede llamar.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA JUS1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_agente_fiscal_base(uuid)') is null then raise exception 'PRUEBA JUS1 · 0: falta la 1700 delante.'; end if;
end $$;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; ua constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; hoy date := (now() at time zone 'Europe/Madrid')::date;
        p1 constant uuid := '71000000-0000-4000-8000-000000000001'; p2 constant uuid := '71000000-0000-4000-8000-000000000002'; y int := extract(year from hoy)::int;
begin
  insert into public.party (id, account_id, name, source) values (p1, a, 'Inventada JUS1 con modelos', 'manual'), (p2, a, 'Inventada JUS1 sin modelos', 'manual');
  insert into public.party_role (party_id, account_id, role) values (p1, a, 'customer'), (p2, a, 'customer') on conflict do nothing;
  -- DIR1 (31/12): el agente mira el Directorio, que calcula el motor cada 10 minutos. Aquí se pone a mano.
  insert into public.conta_crm_cliente_estado (party_id, account_id, estado, porque) values (p1, a, 'activo', 'Prueba JUS1'), (p2, a, 'activo', 'Prueba JUS1') on conflict (party_id) do nothing;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, user_id, area, estado, origen) values (a, p1, ua, 'fiscal', 'vigente', 'sumied');
  insert into public.conta_crm_cliente_modelo (account_id, party_id, form_code, cadence, valid_from, origen, creado_por_nombre) values (a, p1, '303', 'quarterly', make_date(y, 1, 1), 'manual', 'Prueba JUS1');
  -- Dos plazos puestos a mano, para que la prueba valga cualquier día del año.
  delete from public.conta_crm_plazo_aeat where form_code = '303' and cadence = 'quarterly' and fiscal_year = y and period in ('1T', '2T');
  insert into public.conta_crm_plazo_aeat (form_code, cadence, fiscal_year, period, due_on, source_url, consulted_on, quote)
  values ('303', 'quarterly', y, '1T', hoy + 5, 'https://sede.agenciatributaria.gob.es/prueba-inventada', hoy, 'Prueba JUS1'), ('303', 'quarterly', y, '2T', hoy + 40, 'https://sede.agenciatributaria.gob.es/prueba-inventada', hoy, 'Prueba JUS1');
  insert into public.conta_cyn_notificacion (id, account_id, party_id, organismo, asunto, puesta_at, abrir_hasta) values
    ('71000000-0000-4000-8000-0000000000b1', a, p1, 'Organismo inventado', 'JUS1 con el plazo encima', now(), now() + interval '3 days'),
    ('71000000-0000-4000-8000-0000000000b2', a, p1, 'Organismo inventado', 'JUS1 con tiempo', now(), now() + interval '20 days');
  update public.user_active_account set account_id = a where user_id = ua;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; ua constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; p1 constant uuid := '71000000-0000-4000-8000-000000000001';
        y text := extract(year from now() at time zone 'Europe/Madrid')::text; j jsonb := public.conta_crm_agente_fiscal_base(a); f jsonb; m jsonb;
begin
  select x into f from jsonb_array_elements(j -> 'modelos') x where x ->> 'party_id' = p1::text;
  select x into m from jsonb_array_elements(f -> 'modelos') x where x ->> 'clave' = '303 1T ' || y;
  if m is null or f ->> 'para' <> ua::text or m ->> 'confirmado' <> 'true' or m ->> 'tarea' is not null or f::text like '%303 2T ' || y || '%' then raise exception 'PRUEBA JUS1 · 1: los modelos no salen bien: %', f; end if;
  if j ->> 'sin_modelos' not like '%Inventada JUS1 sin modelos%' or j ->> 'sin_modelos' like '%Inventada JUS1 con modelos%' then raise exception 'PRUEBA JUS1 · 3: los clientes sin modelos no salen bien.'; end if;
  if j ->> 'notificaciones' not like '%0000000000b1%' or j ->> 'notificaciones' like '%0000000000b2%' then raise exception 'PRUEBA JUS1 · 4: las notificaciones no salen bien: %', j -> 'notificaciones'; end if;
  perform public.conta_crm_cliente_tarea(a, p1, jsonb_build_object('titulo', 'Fiscal · Presentar 111 1T ' || y || ', 303 1T ' || y));
  perform public.conta_crm_cliente_tarea(a, p1, jsonb_build_object('titulo', 'Fiscal · Notificación de Organismo inventado: JUS1 con el plazo encima'));
  j := public.conta_crm_agente_fiscal_base(a);
  select x -> 'tarea' into m from jsonb_array_elements(j -> 'modelos') c, jsonb_array_elements(c -> 'modelos') x where c ->> 'party_id' = p1::text and x ->> 'clave' = '303 1T ' || y;
  if m ->> 'abierta' is distinct from 'true' then raise exception 'PRUEBA JUS1 · 2: la tarea no lo cubre: %', m; end if;
  if j ->> 'notificaciones' like '%0000000000b1%' then raise exception 'PRUEBA JUS1 · 4: ¡vuelve a salir con su tarea abierta!'; end if;
  perform public.conta_crm_obligacion_marcar(a, p1, '303', y::int, '1T', 'presentada', null, (now() at time zone 'Europe/Madrid')::date);
  if public.conta_crm_agente_fiscal_base(a) ->> 'modelos' like '%303 1T ' || y || '%' and exists (
     select 1 from jsonb_array_elements(public.conta_crm_agente_fiscal_base(a) -> 'modelos') c where c ->> 'party_id' = p1::text and c::text like '%303 1T ' || y || '%') then
    raise exception 'PRUEBA JUS1 · 2: ¡presentado y sigue saliendo!'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$ begin
  begin perform public.conta_crm_agente_fiscal_base('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA JUS1 · 5: ¡lo lee otra cuenta!'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.conta_crm_agente_fiscal_base(uuid)', 'execute') then raise exception 'PRUEBA JUS1 · 5: ¡se puede llamar sin sesión!'; end if;
  raise notice 'PRUEBA JUS1 EN VERDE';
end $$;
rollback;

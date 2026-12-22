-- supabase/staging/sql/20261222_alm1_parte_clientes_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de ALM1 (20261222T1800_alm1_parte_clientes), en una transacción con ROLLBACK y con datos inventados.
-- Cuenta A de la semilla C01 (administradora a1) y la B (b1).
--   1 · Una ficha incompleta dice qué le falta y a qué correo pedirlo; con su tarea abierta ya no sale. 2 · Una propuesta sale para aceptar, y
--   quien no tiene ni responsable ni propuesta, aparte. 3 · Callado es quien lleva más de 90 días sin contacto, no quien habló ayer ni quien no
--   tiene ninguno apuntado. 4 · Las repetidas abiertas. 5 · Otra cuenta no lo lee, y sin sesión no se puede llamar.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA ALM1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_agente_clientes_base(uuid)') is null then raise exception 'PRUEBA ALM1 · 0: falta la 1800 delante.'; end if;
end $$;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; ua constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; o uuid; e uuid; k uuid;
        p1 constant uuid := 'a1000000-0000-4000-8000-000000000001'; p2 constant uuid := 'a1000000-0000-4000-8000-000000000002'; p3 constant uuid := 'a1000000-0000-4000-8000-000000000003';
begin
  insert into public.party (id, account_id, name, source) values (p1, a, 'Inventada ALM1 callada', 'manual'), (p2, a, 'Inventada ALM1 de ayer', 'manual'), (p3, a, 'Inventada ALM1 sola', 'manual');
  insert into public.conta_crm_cliente_estado (party_id, account_id, estado, estimado, revisar, porque, solo_renta, fuentes)
  select x, a, 'activo', false, false, 'Prueba ALM1', false, 0 from unnest(array[p1, p2, p3]) x on conflict (party_id) do update set estado = 'activo', solo_renta = false;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, user_id, area, estado, origen) values (a, p1, ua, 'general', 'vigente', 'sumied'), (a, p2, ua, 'general', 'propuesta', 'sumied');
  select x.id into o from public.conta_crm_objeto x where x.account_id = a order by x.creado_at limit 1;
  insert into public.conta_crm_embudo (account_id, objeto_id, clave, nombre) values (a, o, 'alm1', 'ALM1') returning id into e;
  insert into public.conta_crm_paso (account_id, embudo_id, clave, nombre, orden) values (a, e, 'alm1_a', 'Uno', 1) returning id into k;
  insert into public.conta_crm_registro (id, account_id, objeto_id, embudo_id, paso_id, titulo, party_id) values
    ('a1000000-0000-4000-8000-0000000000c1', a, o, e, k, 'ALM1 una', p1), ('a1000000-0000-4000-8000-0000000000c2', a, o, e, k, 'ALM1 dos', p2);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, registro_id, ultima_salida_at) values
    (a, 'correo', 'alm1-una@ejemplo.test', 'a1000000-0000-4000-8000-0000000000c1', now() - interval '120 days'), (a, 'correo', 'alm1-dos@ejemplo.test', 'a1000000-0000-4000-8000-0000000000c2', now() - interval '1 day');
  insert into public.conta_crm_duplicado (account_id, clase, a_fuente, b_fuente, a_party, b_party, motivo) values (a, 'confirmar', 'alm1-a', 'alm1-b', p1, p2, 'Prueba ALM1');
  update public.user_active_account set account_id = a where user_id = ua;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p1 constant uuid := 'a1000000-0000-4000-8000-000000000001'; j jsonb := public.conta_crm_agente_clientes_base(a); f jsonb;
begin
  select x into f from jsonb_array_elements(j -> 'incompletas') x where x ->> 'party_id' = p1::text;
  if f -> 'faltan' <> '["nif", "telefono", "direccion"]' or f ->> 'correo' <> 'alm1-una@ejemplo.test' or f ->> 'registro_id' not like '%c1' then raise exception 'PRUEBA ALM1 · 1: la ficha incompleta no sale bien: %', f; end if;
  if j ->> 'incompletas' not like '%Inventada ALM1 sola%' then raise exception 'PRUEBA ALM1 · 1: falta la que no tiene correo.'; end if;
  if j ->> 'propuestas' not like '%Inventada ALM1 de ayer%' or j ->> 'sin_responsable' not like '%Inventada ALM1 sola%' or j ->> 'sin_responsable' like '%ALM1 de ayer%' or j ->> 'sin_responsable' like '%ALM1 callada%' then
    raise exception 'PRUEBA ALM1 · 2: los responsables no salen bien: % %', j -> 'propuestas', j -> 'sin_responsable'; end if;
  if j ->> 'callados' not like '%ALM1 callada%' or j ->> 'callados' like '%ALM1 de ayer%' or j ->> 'callados' like '%ALM1 sola%' then raise exception 'PRUEBA ALM1 · 3: los callados no salen bien: %', j -> 'callados'; end if;
  if j ->> 'duplicados' not like '%ALM1 callada%' then raise exception 'PRUEBA ALM1 · 4: la repetida no sale.'; end if;
  perform public.conta_crm_cliente_tarea(a, p1, '{"titulo": "Clientes · Completar la ficha: NIF"}');
  perform public.conta_crm_cliente_tarea(a, p1, '{"titulo": "Clientes · Hablar con Inventada"}');
  j := public.conta_crm_agente_clientes_base(a);
  if j ->> 'incompletas' like '%ALM1 callada%' or j ->> 'callados' like '%ALM1 callada%' then raise exception 'PRUEBA ALM1 · 1 y 3: ¡vuelve a salir con su tarea abierta!'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$ begin
  begin perform public.conta_crm_agente_clientes_base('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA ALM1 · 5: ¡lo lee otra cuenta!'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.conta_crm_agente_clientes_base(uuid)', 'execute') then raise exception 'PRUEBA ALM1 · 5: ¡se puede llamar sin sesión!'; end if;
  raise notice 'PRUEBA ALM1 EN VERDE';
end $$;
rollback;

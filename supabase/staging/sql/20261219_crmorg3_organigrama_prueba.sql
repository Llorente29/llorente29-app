-- supabase/staging/sql/20261219_crmorg3_organigrama_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRMORG3 (20261219T1930_crmorg3_organigrama), que va detrás de los
-- PR 1 y 2 del organigrama. Todo en una transacción con ROLLBACK. Nombra lo que añade:
-- public._conta_crm_jefe_de_area(uuid, text), public.conta_crm_organigrama(uuid), public.conta_crm_organigrama_persona(uuid, uuid),
-- public.conta_crm_persona_area_guardar(uuid, uuid, text, jsonb), public.conta_crm_departamento_area(uuid, uuid, text).
--
-- Cuenta A de la semilla C01 (administradora a1, empleadas a6 y a7) y la B (b1). Datos inventados.
--   1 · El administrador pone el área de un equipo y a la gente en el área, con papel y capacidad (el apoyo, sin capacidad).
--   2 · El organigrama cuenta vigentes y aceptados a la espera de cada persona en cada área, y las colas.
--   3 · El jefe del equipo de Fiscal (a7) cambia la capacidad de su gente, pero no pone ni quita a nadie ni toca otra área.
--   4 · La ficha: los nombres de los clientes, al jefe sí; a quien no es jefe (a6), no.
--   5 · Seguridad: anon no llama a nada; la ayuda no es pública; otra cuenta no se cuela.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRMORG3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_organigrama(uuid)') is null then raise exception 'PRUEBA CRMORG3 · 0: falta la 1930 delante.'; end if;
end $$;

create temporary table og3 (k text primary key, ref uuid) on commit drop;
grant all on og3 to authenticated, anon, service_role;

-- El equipo de Fiscal (jefa: Elena, a7), un cliente vigente de Elena y otro aceptado a la espera de Luis (sin usuario).
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p1 uuid; p2 uuid; pe7 uuid; pe9 uuid; pe6 uuid; d uuid;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Org Cuatro SL', public.party_nif('B00000030'), 'manual') returning id into p1;
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Org Cinco SL', public.party_nif('B00000031'), 'manual') returning id into p2;
  insert into public.conta_crm_persona (account_id, nombre, user_id) values (a, 'Elena Ejemplo', 'c01a0000-0000-4000-8000-0000000000a7') returning id into pe7;
  insert into public.conta_crm_persona (account_id, nombre, user_id) values (a, 'Sara Ejemplo', 'c01a0000-0000-4000-8000-0000000000a6') returning id into pe6;
  insert into public.conta_crm_persona (account_id, nombre) values (a, 'Luis Ejemplo') returning id into pe9;
  insert into public.conta_crm_departamento (account_id, nombre, responsable_id) values (a, 'Fiscal de prueba', pe7) returning id into d;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, persona_id, estado, origen)
    values (a, p1, 'fiscal', 'c01a0000-0000-4000-8000-0000000000a7', pe7, 'vigente', 'sumied');
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, persona_id, estado, origen, aceptada_at)
    values (a, p2, 'fiscal', pe9, 'propuesta', 'sumied', now());
  -- Una tarea en la cola de Fiscal y otra apartada para Luis.
  insert into public.conta_crm_tarea (account_id, titulo, area) values (a, 'Tarea de prueba en cola', 'fiscal');
  insert into public.conta_crm_tarea (account_id, titulo, area, para_persona_id) values (a, 'Tarea de prueba apartada', 'fiscal', pe9);
  -- Del cliente de Elena: una suya, que vence dentro de 10 semanas, y otra de la administradora (no es de Elena).
  insert into public.conta_crm_tarea (account_id, titulo, party_id, responsable_id, vence_at)
    values (a, 'Tarea de prueba de Elena', p1, 'c01a0000-0000-4000-8000-0000000000a7', now() + interval '70 days');
  insert into public.conta_crm_tarea (account_id, titulo, party_id, responsable_id)
    values (a, 'Tarea de prueba de otra persona', p1, 'c01a0000-0000-4000-8000-0000000000a1');
  insert into og3 values ('p1', p1), ('p2', p2), ('pe7', pe7), ('pe6', pe6), ('pe9', pe9), ('d', d);
end $$;

-- ── 1 · El administrador monta Fiscal ────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb;
begin
  j := public.conta_crm_departamento_area(a, (select ref from og3 where k = 'd'), 'fiscal');
  if j ->> 'despues' is distinct from 'fiscal' then raise exception 'PRUEBA CRMORG3 · 1a: área del equipo. Sale %', j; end if;
  begin perform public.conta_crm_departamento_area(a, (select ref from og3 where k = 'd'), 'marketing');
    raise exception 'PRUEBA CRMORG3 · 1b: un área inventada no vale';
  exception when sqlstate '22023' then null; end;
  j := public.conta_crm_persona_area_guardar(a, (select ref from og3 where k = 'pe7'), 'fiscal', '{"papel":"miembro","capacidad":100}');
  j := public.conta_crm_persona_area_guardar(a, (select ref from og3 where k = 'pe9'), 'fiscal', '{"papel":"miembro","capacidad":"120"}');
  if (j -> 'despues' ->> 'capacidad')::int is distinct from 120 then raise exception 'PRUEBA CRMORG3 · 1c: capacidad. Sale %', j; end if;
  j := public.conta_crm_persona_area_guardar(a, (select ref from og3 where k = 'pe9'), 'renta', '{"papel":"apoyo","capacidad":50}');
  if j -> 'despues' ->> 'capacidad' is not null then raise exception 'PRUEBA CRMORG3 · 1d: el apoyo no lleva capacidad. Sale %', j; end if;
  begin perform public.conta_crm_persona_area_guardar(a, (select ref from og3 where k = 'pe9'), 'fiscal', '{"capacidad":0}');
    raise exception 'PRUEBA CRMORG3 · 1e: capacidad cero no vale';
  exception when sqlstate '22023' then null; end;
end $$;

-- ── 2 · El organigrama ───────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb; e jsonb; l jsonb; c jsonb;
begin
  j := public.conta_crm_organigrama(a);
  if not (j -> 'puedo' ->> 'admin')::boolean then raise exception 'PRUEBA CRMORG3 · 2a: a1 es administradora'; end if;
  select x -> 'areas' -> 0 into e from jsonb_array_elements(j -> 'personas') x where (x ->> 'id')::uuid = (select ref from og3 where k = 'pe7');
  if e ->> 'area' <> 'fiscal' or (e ->> 'vigentes')::int <> 1 or (e ->> 'capacidad')::int <> 100 then raise exception 'PRUEBA CRMORG3 · 2b: Elena. Sale %', e; end if;
  select x into l from jsonb_array_elements(j -> 'personas') x where (x ->> 'id')::uuid = (select ref from og3 where k = 'pe9');
  select y into e from jsonb_array_elements(l -> 'areas') y where y ->> 'area' = 'fiscal';
  if (e ->> 'a_la_espera')::int <> 1 or (e ->> 'vigentes')::int <> 0 or (l ->> 'con_usuario')::boolean or (l ->> 'apartadas')::int <> 1 then
    raise exception 'PRUEBA CRMORG3 · 2c: Luis, a la espera y sin usuario. Sale %', l;
  end if;
  select x into c from jsonb_array_elements(j -> 'colas') x where x ->> 'area' = 'fiscal';
  if (c ->> 'tareas')::int < 2 then raise exception 'PRUEBA CRMORG3 · 2d: la cola de Fiscal. Sale %', c; end if;
  if not exists (select 1 from jsonb_array_elements(j -> 'equipos') x where x ->> 'area' = 'fiscal' and (x ->> 'responsable_id')::uuid = (select ref from og3 where k = 'pe7')) then
    raise exception 'PRUEBA CRMORG3 · 2e: el equipo de Fiscal con su jefa';
  end if;
end $$;

-- ── 3 · La jefa de Fiscal (a7) ───────────────────────────────────────────────────────────────────────────────────
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb;
begin
  if public._conta_crm_admin_de(a) then raise exception 'PRUEBA CRMORG3 · 3·: a7 no debería ser administradora en la semilla'; end if;
  j := public.conta_crm_organigrama(a);
  if j -> 'puedo' -> 'jefe_de' <> '["fiscal"]'::jsonb then raise exception 'PRUEBA CRMORG3 · 3a: jefa de Fiscal. Sale %', j -> 'puedo'; end if;
  j := public.conta_crm_persona_area_guardar(a, (select ref from og3 where k = 'pe9'), 'fiscal', '{"capacidad":130}');
  if (j -> 'despues' ->> 'capacidad')::int <> 130 or (j -> 'antes' ->> 'capacidad')::int <> 120 then raise exception 'PRUEBA CRMORG3 · 3b: Sale %', j; end if;
  begin perform public.conta_crm_persona_area_guardar(a, (select ref from og3 where k = 'pe9'), 'fiscal', '{"quitar":true}');
    raise exception 'PRUEBA CRMORG3 · 3c: la jefa no quita a nadie';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_persona_area_guardar(a, (select ref from og3 where k = 'pe6'), 'fiscal', '{"papel":"miembro"}');
    raise exception 'PRUEBA CRMORG3 · 3d: la jefa no pone a nadie';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_persona_area_guardar(a, (select ref from og3 where k = 'pe9'), 'renta', '{"papel":"miembro"}');
    raise exception 'PRUEBA CRMORG3 · 3e: la jefa de Fiscal no toca Renta';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_departamento_area(a, (select ref from og3 where k = 'd'), null);
    raise exception 'PRUEBA CRMORG3 · 3f: el área del equipo la pone el administrador';
  exception when insufficient_privilege then null; end;
  j := public.conta_crm_organigrama_persona(a, (select ref from og3 where k = 'pe9'));
  if not (j ->> 've_nombres')::boolean or jsonb_array_length(j -> 'clientes') <> 1 or jsonb_array_length(j -> 'semanas') <> 8 or j ->> 'despues' is null then
    raise exception 'PRUEBA CRMORG3 · 3g: la ficha de Luis, para su jefa. Sale %', j;
  end if;
  -- Las tareas de cada cliente son las de esa persona: la de Elena en su cliente cuenta 1; la de otro, no.
  j := public.conta_crm_organigrama_persona(a, (select ref from og3 where k = 'pe7'));
  if (j -> 'clientes' -> 0 ->> 'tareas')::int <> 1 or (j ->> 'despues')::int <> 1 then
    raise exception 'PRUEBA CRMORG3 · 3h: las tareas de Elena (1 en su cliente, 1 después de 8 semanas). Sale %', j;
  end if;
end $$;

-- ── 4 · Quien no es jefe (a6) ────────────────────────────────────────────────────────────────────────────────────
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb;
begin
  j := public.conta_crm_organigrama(a);
  if jsonb_array_length(j -> 'personas') < 3 then raise exception 'PRUEBA CRMORG3 · 4a: todos ven el organigrama entero'; end if;
  j := public.conta_crm_organigrama_persona(a, (select ref from og3 where k = 'pe9'));
  if (j ->> 've_nombres')::boolean or jsonb_array_length(j -> 'clientes') <> 0 then raise exception 'PRUEBA CRMORG3 · 4b: sin nombres. Sale %', j; end if;
  begin perform public.conta_crm_persona_area_guardar(a, (select ref from og3 where k = 'pe9'), 'fiscal', '{"capacidad":10}');
    raise exception 'PRUEBA CRMORG3 · 4c: quien no es jefe no cambia capacidades';
  exception when insufficient_privilege then null; end;
end $$;

-- ── 5 · Seguridad ────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  begin perform public._conta_crm_jefe_de_area(a, 'fiscal');
    raise exception 'PRUEBA CRMORG3 · 5a: la ayuda no se llama desde fuera';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  begin perform public.conta_crm_organigrama(a);
    raise exception 'PRUEBA CRMORG3 · 5b: la B no ve el organigrama de la A';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_organigrama_persona(a, (select ref from og3 where k = 'pe9'));
    raise exception 'PRUEBA CRMORG3 · 5c: la B no ve la ficha de la A';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  begin perform public.conta_crm_organigrama(a); raise exception 'PRUEBA CRMORG3 · 5d: anon';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_organigrama_persona(a, a); raise exception 'PRUEBA CRMORG3 · 5e: anon';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_persona_area_guardar(a, a, 'fiscal', '{}'); raise exception 'PRUEBA CRMORG3 · 5f: anon';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_departamento_area(a, a, null); raise exception 'PRUEBA CRMORG3 · 5g: anon';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select 'PRUEBA CRMORG3 · organigrama: todo en verde' as resultado;
rollback;

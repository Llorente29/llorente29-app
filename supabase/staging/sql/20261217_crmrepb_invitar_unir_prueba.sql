-- supabase/staging/sql/20261217_crmrepb_invitar_unir_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de CRMREP B (20261217T2330_crmrepb_invitar_unir y
-- 20261217T2335_crmrepb_unidos_en_caliente), que el ensayo pone delante en la misma sesión, después de la tanda
-- crm-reparto-responsables (2230 y 2235). Todo en una transacción con ROLLBACK. Nombra lo que añade:
-- public._conta_crm_unido_final(uuid, uuid), public._conta_crm_reparto_puede(uuid), public._conta_crm_nombre_norma(text),
-- public.conta_crm_reparto_personas(uuid), public.conta_crm_reparto_tras_invitar(uuid, uuid, text, text),
-- public.conta_crm_reparto_casar(uuid, text, uuid), public.conta_crm_reparto_unir_usuarios(uuid, uuid, uuid), la tabla
-- public.conta_crm_usuario_unido, y las que cambia en caliente: public.conta_crm_canal_personas(uuid) y
-- public._conta_crm_bitrix_usuario_de(uuid, text, text).
--
-- Cuenta A de la semilla C01 (administradora a1, encargada a6, empleada a7) y la B (b1). Datos inventados.
--   1 · Lo que enseña la pantalla: solo los usuarios de Bitrix24 ACTIVOS sin usuario; la empleada a7 no lo ve.
--   2 · Tras invitar: persona con su usuario de Bitrix24 y rol «empleado»; un rol que cambia ajustes no vale.
--   3 · «Es este usuario de Sumied»: la ficha copiada pasa a ese usuario, con la frase y su recuento.
--   4 · Duplicados: dos «Mario» con el mismo nombre normalizado salen juntos; «Unir en…» pasa tareas abiertas, fichas,
--       clientes, propuestas, conversaciones y el usuario de Bitrix24, con recuento; el unido deja de salir en la Bandeja
--       y la copia de Bitrix24 casa con el bueno.
--   5 · Otra cuenta: la B no ve ni toca nada de la A; un usuario de la B no se une ni se invita en la A; lo de la B no
--       se mueve.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRMREPB: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_reparto_unir_usuarios(uuid,uuid,uuid)') is null then raise exception 'PRUEBA CRMREPB · 0: falta la 2330 delante.'; end if;
end $$;

create or replace function pg_temp.como(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', case when p_user is null then '' else json_build_object('sub', p_user, 'role', 'authenticated')::text end, true)
$$;

-- Usuarios inventados en la A: uno recién invitado (a9) y dos «Mario» duplicados (j1, j2). Y uno en la B (bj).
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b';
begin
  insert into auth.users (id, email) values
    ('c01a0000-0000-4000-8000-0000000000a9', 'invitado.inventado@ejemplo.test'),
    ('c01a0000-0000-4000-8000-00000000a0f1', 'mario.uno.inventado@ejemplo.test'),
    ('c01a0000-0000-4000-8000-00000000a0f2', 'mario.dos.inventado@ejemplo.test'),
    ('c01b0000-0000-4000-8000-00000000b0f1', 'mario.sur.inventado@ejemplo.test');
  insert into public.user_profiles (user_id, account_id, role, active, display_name) values
    ('c01a0000-0000-4000-8000-0000000000a9', a, 'worker', true, 'Invitado Inventado'),
    ('c01a0000-0000-4000-8000-00000000a0f1', a, 'worker', true, 'Mario Inventado Ejemplo'),
    ('c01a0000-0000-4000-8000-00000000a0f2', a, 'worker', true, 'mario  inventado ejemplo'),
    ('c01b0000-0000-4000-8000-00000000b0f1', b, 'worker', true, 'Mario Inventado Ejemplo');
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, correo, activo, tipo) values
    (a, '9101', 'Invitado Inventado Bitrix', 'invitado.inventado@ejemplo.test', true, 'employee'),
    (a, '9102', 'Casar Inventado Bitrix', 'casar.inventado@bitrix.test', true, 'employee'),
    (a, '9103', 'Mario Inventado Bitrix', 'mario.bitrix@bitrix.test', true, 'employee'),
    (a, '9104', 'Inactivo Inventado Bitrix', 'inactivo.inventado@bitrix.test', false, 'employee'),
    (b, '9101', 'Usuario de la B', 'otro.b@bitrix.test', true, 'employee');
end $$;

-- ── 1 · Lo que enseña la pantalla ─────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; ids text[];
begin
  perform pg_temp.como('c01a0000-0000-4000-8000-0000000000a1');
  r := public.conta_crm_reparto_personas(a);
  if (r ->> 'puede')::boolean is not true then raise exception 'PRUEBA CRMREPB · 1a: la administradora puede. Sale %', r ->> 'puede'; end if;
  select array_agg(x ->> 'bitrix_id' order by x ->> 'bitrix_id') into ids from jsonb_array_elements(r -> 'bitrix_sin_usuario') x;
  if not (ids @> array['9101', '9102', '9103']) or '9104' = any (ids) then
    raise exception 'PRUEBA CRMREPB · 1b: solo los activos sin usuario (9101-9103, nunca el inactivo 9104). Sale %', ids;
  end if;
  if (select count(*) from jsonb_array_elements(r -> 'usuarios') x where x ->> 'user_id' = 'c01b0000-0000-4000-8000-00000000b0f1') > 0 then
    raise exception 'PRUEBA CRMREPB · 1c: un usuario de la B no sale en la A';
  end if;
  perform pg_temp.como('c01a0000-0000-4000-8000-0000000000a7');
  begin
    perform public.conta_crm_reparto_personas(a);
    raise exception 'PRUEBA CRMREPB · 1d: la empleada a7 no lo ve';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.como(null);
end $$;

-- ── 2 · Tras invitar ──────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; a9 constant uuid := 'c01a0000-0000-4000-8000-0000000000a9'; r jsonb;
begin
  perform pg_temp.como('c01a0000-0000-4000-8000-0000000000a1');
  begin
    perform public.conta_crm_reparto_tras_invitar(a, a9, '9101', 'administrador');
    raise exception 'PRUEBA CRMREPB · 2a: un rol que cambia ajustes no vale';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.conta_crm_reparto_tras_invitar(a, a9, '9104', 'empleado');
    raise exception 'PRUEBA CRMREPB · 2b: un usuario de Bitrix24 inactivo no se invita';
  exception when invalid_parameter_value then null;
  end;
  r := public.conta_crm_reparto_tras_invitar(a, a9, '9101', 'empleado');
  if not exists (select 1 from public.conta_crm_persona where account_id = a and user_id = a9 and bitrix_id = '9101') then
    raise exception 'PRUEBA CRMREPB · 2c: la persona queda con su usuario y su Bitrix24. Sale %', r;
  end if;
  if (select rol from public.conta_crm_rol where account_id = a and user_id = a9) is distinct from 'empleado' then
    raise exception 'PRUEBA CRMREPB · 2d: con el rol del CRM elegido';
  end if;
  r := public.conta_crm_reparto_recalcular(a);
  if (select user_id from public.conta_crm_bitrix_usuario where account_id = a and bitrix_id = '9101') is distinct from a9 then
    raise exception 'PRUEBA CRMREPB · 2e: al recalcular, el 9101 casa con el invitado';
  end if;
  perform pg_temp.como(null);
end $$;

-- ── 3 · «Es este usuario de Sumied» ───────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  o uuid; g uuid; r jsonb;
begin
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'crmrepb_prueba', 'Ficha B', 'Fichas B') returning id into o;
  insert into public.conta_crm_bitrix_crudo (account_id, tipo, bitrix_id, n, huella)
    values (a, 'company', '7101', '{"titulo": "Empresa inventada B", "responsable": "9102"}', 'hb1');
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, externo_crm, externo_id)
    values (a, o, 'Empresa inventada B', 'bitrix24', 'company:7101') returning id into g;
  perform pg_temp.como('c01a0000-0000-4000-8000-0000000000a1');
  r := public.conta_crm_reparto_casar(a, '9102', a6);
  if r ->> 'frase' not like 'Unido. 1 ficha y % ahora con responsable.' then raise exception 'PRUEBA CRMREPB · 3a: la frase con su recuento. Sale %', r ->> 'frase'; end if;
  if (select responsable_id from public.conta_crm_registro where id = g) is distinct from a6 then raise exception 'PRUEBA CRMREPB · 3b: la ficha pasa a a6'; end if;
  begin
    perform public.conta_crm_reparto_casar(a, '9101', a6);
    raise exception 'PRUEBA CRMREPB · 3c: un usuario de Bitrix24 ya unido a otro no se vuelve a unir';
  exception when unique_violation then null;
  end;
  perform pg_temp.como(null);
end $$;

-- ── 4 · Duplicados y «Unir en…» ───────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  j1 constant uuid := 'c01a0000-0000-4000-8000-00000000a0f1'; j2 constant uuid := 'c01a0000-0000-4000-8000-00000000a0f2';
  p uuid; c uuid; t uuid; t2 uuid; r jsonb; n int;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Unir SL', public.party_nif('B00000032'), 'manual') returning id into p;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen) values (a, p, 'fiscal', j2, 'vigente', 'sumied');
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen) values (a, p, 'laboral', j2, 'propuesta', 'sumied');
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id) values (a, 'Tarea inventada abierta', j2) returning id into t;
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id, hecha_at) values (a, 'Tarea inventada hecha', j2, now()) returning id into t2;
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, nombre, estado, responsable)
    values (a, 'correo', 'unir.uno@ejemplo.test', 'Unir Uno', 'sin_contestar', j2) returning id into c;
  insert into public.conta_crm_persona (account_id, nombre, user_id, bitrix_id) values (a, 'Mario Inventado', j2, '9103');
  perform pg_temp.como('c01a0000-0000-4000-8000-0000000000a1');
  r := public.conta_crm_reparto_personas(a);
  if not exists (select 1 from jsonb_array_elements(r -> 'duplicados') g where g @> to_jsonb(array[j1, j2]::text[])) then
    raise exception 'PRUEBA CRMREPB · 4a: los dos «Mario» salen como posibles duplicados. Sale %', r -> 'duplicados';
  end if;
  r := public.conta_crm_reparto_unir_usuarios(a, j2, j1);
  if (r ->> 'tareas')::int <> 1 or (r ->> 'clientes')::int <> 1 or (r ->> 'propuestas')::int <> 1 or (r ->> 'conversaciones')::int <> 1 or (r ->> 'bitrix')::int < 1 then
    raise exception 'PRUEBA CRMREPB · 4b: el recuento (1 tarea abierta, 1 cliente, 1 propuesta, 1 conversación y Bitrix24). Sale %', r;
  end if;
  if r ->> 'frase' not like 'Unido en Mario Inventado Ejemplo. Pasan 1 tarea abierta,%' then raise exception 'PRUEBA CRMREPB · 4c: la frase. Sale %', r ->> 'frase'; end if;
  if (select responsable_id from public.conta_crm_tarea where id = t) is distinct from j1 then raise exception 'PRUEBA CRMREPB · 4d: la abierta pasa'; end if;
  if (select responsable_id from public.conta_crm_tarea where id = t2) is distinct from j2 then raise exception 'PRUEBA CRMREPB · 4e: la hecha no se toca'; end if;
  if (select responsable from public.conta_crm_canal_conversacion where id = c) is distinct from j1 then raise exception 'PRUEBA CRMREPB · 4f: la conversación pasa'; end if;
  if (select bitrix_id from public.conta_crm_persona where account_id = a and user_id = j1) is distinct from '9103' then raise exception 'PRUEBA CRMREPB · 4g: el Bitrix24 pasa'; end if;
  if exists (select 1 from public.conta_crm_canal_personas(a) x where x.user_id = j2) then raise exception 'PRUEBA CRMREPB · 4h: la Bandeja ya no ofrece al unido'; end if;
  if not exists (select 1 from public.conta_crm_canal_personas(a) x where x.user_id = j1) then raise exception 'PRUEBA CRMREPB · 4i: la Bandeja ofrece al bueno'; end if;
  if public._conta_crm_bitrix_usuario_de(a, '9999', 'mario.dos.inventado@ejemplo.test') is distinct from j1 then
    raise exception 'PRUEBA CRMREPB · 4j: lo que casaba con el unido (por correo) casa con el bueno';
  end if;
  r := public.conta_crm_reparto_recalcular(a);
  if (select user_id from public.conta_crm_bitrix_usuario where account_id = a and bitrix_id = '9103') is distinct from j1 then
    raise exception 'PRUEBA CRMREPB · 4k: recalcular no devuelve el 9103 al unido';
  end if;
  begin
    perform public.conta_crm_reparto_unir_usuarios(a, j2, j1);
    raise exception 'PRUEBA CRMREPB · 4l: no se une dos veces';
  exception when unique_violation then null;
  end;
  if exists (select 1 from auth.users where id = j2) is false or not exists (select 1 from public.user_profiles where user_id = j2 and account_id = a and active) then
    raise exception 'PRUEBA CRMREPB · 4m: no se toca auth ni user_profiles';
  end if;
  perform pg_temp.como(null);
end $$;

-- ── 5 · Otra cuenta ───────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b constant uuid := 'c01b0000-0000-4000-8000-00000000000b';
  bj constant uuid := 'c01b0000-0000-4000-8000-00000000b0f1'; a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7'; tb uuid;
begin
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id) values (b, 'Tarea inventada de la B', bj) returning id into tb;
  -- La administradora de la B, contra la A.
  perform pg_temp.como('c01b0000-0000-4000-8000-0000000000b1');
  begin perform public.conta_crm_reparto_personas(a); raise exception 'PRUEBA CRMREPB · 5a: la B no ve la A';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_reparto_unir_usuarios(a, a7, a6); raise exception 'PRUEBA CRMREPB · 5b: la B no une en la A';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_reparto_casar(a, '9101', a6); raise exception 'PRUEBA CRMREPB · 5c: la B no casa en la A';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_reparto_tras_invitar(a, a7, '9101', 'empleado'); raise exception 'PRUEBA CRMREPB · 5d: la B no invita en la A';
  exception when insufficient_privilege then null; end;
  -- La administradora de la A, con un usuario de la B.
  perform pg_temp.como('c01a0000-0000-4000-8000-0000000000a1');
  begin perform public.conta_crm_reparto_unir_usuarios(a, bj, a6); raise exception 'PRUEBA CRMREPB · 5e: un usuario de la B no se une en la A';
  exception when invalid_parameter_value then null; end;
  begin perform public.conta_crm_reparto_casar(a, '9104', bj); raise exception 'PRUEBA CRMREPB · 5f: un usuario de la B no se casa en la A';
  exception when invalid_parameter_value then null; end;
  begin perform public.conta_crm_reparto_tras_invitar(a, bj, '9104', 'empleado'); raise exception 'PRUEBA CRMREPB · 5g: un usuario de la B no se invita en la A';
  exception when invalid_parameter_value then null; end;
  perform pg_temp.como(null);
  if (select responsable_id from public.conta_crm_tarea where id = tb) is distinct from bj then raise exception 'PRUEBA CRMREPB · 5h: la tarea de la B no se mueve'; end if;
  if (select user_id from public.conta_crm_bitrix_usuario where account_id = b and bitrix_id = '9101') is not null then
    raise exception 'PRUEBA CRMREPB · 5i: el 9101 de la B no casa con nadie de la A';
  end if;
  if exists (select 1 from public.conta_crm_usuario_unido where account_id = b) then raise exception 'PRUEBA CRMREPB · 5j: nada unido en la B'; end if;
end $$;

-- ── 6 · Como usuario de verdad (rol authenticated) ────────────────────────────────────────────────────────────────
-- La administradora de la A ve su pantalla; nadie llama a las piezas; la de la B no ve la A.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare r jsonb; begin
  r := public.conta_crm_reparto_personas('c01a0000-0000-4000-8000-00000000000a');
  if jsonb_array_length(r -> 'unidos') <> 1 then raise exception 'PRUEBA CRMREPB · 6a: como usuario, ve su unión. Sale %', r -> 'unidos'; end if;
  begin perform public._conta_crm_unido_final('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a6');
    raise exception 'PRUEBA CRMREPB · 6b: una persona no llama a las piezas';
  exception when insufficient_privilege then null; end;
  begin insert into public.conta_crm_usuario_unido (account_id, user_id, unido_a)
    values ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a6', 'c01a0000-0000-4000-8000-0000000000a7');
    raise exception 'PRUEBA CRMREPB · 6c: la tabla solo se escribe con la función';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin perform public.conta_crm_reparto_personas('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA CRMREPB · 6d: la B no ve la A';
  exception when insufficient_privilege then null; end;
  if exists (select 1 from public.conta_crm_usuario_unido where account_id = 'c01a0000-0000-4000-8000-00000000000a') then
    raise exception 'PRUEBA CRMREPB · 6e: la B no lee las uniones de la A';
  end if;
end $$;
reset role;

select 'PRUEBA CRMREPB: todo en verde' as resultado;
rollback;

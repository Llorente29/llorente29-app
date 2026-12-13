-- supabase/staging/sql/20261213_crm17_roles_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM17 (20261213T1035_crm17_roles), que el ensayo pone delante en
-- la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que cambia o añade: public.conta_crm_rol,
-- public.conta_crm_registro, public.conta_crm_tarea, public.conta_crm_inf_ficha, public.conta_crm_inf_respuesta,
-- public._conta_crm_mi_rol, public._conta_crm_puede, public._conta_crm_tarea_permiso, public._conta_crm_admin_de,
-- public.conta_crm_persona_guardar y lo nuevo: public.conta_crm_rol_def, public.conta_crm_roles(uuid),
-- public.conta_crm_rol_guardar(uuid,text,jsonb), public.conta_crm_rol_borrar(uuid,text,text),
-- public._conta_crm_mi_gente(text), public._conta_crm_alcance(text) y public._conta_crm_cambio().
--
-- Una prueba por rol de lo que ve y lo que no, en la base (lista de comprobación del módulo 2). Cuenta A de la semilla
-- C01 (a1 administrador, a6 encargado de la cuenta, a7 trabajador) y la B (b1). Un departamento «Uno» que dirige a6,
-- con «Uno dentro» colgando, donde está a7. Tres fichas (de a1, de a7 y sin dueño) y dos tareas (de a1 y de a7).
--   Técnico (sin rol, como antes): ve lo suyo y lo sin dueño; no cambia lo de otro.
--   Responsable de departamento: ve y cambia lo de su departamento y de lo que cuelga; no lo de fuera.
--   Solo lectura: ve todo, no cambia nada.   Comercial: como Técnico.
--   Rol propio: ve todo, cambia solo lo suyo.   Administrador: no se cambia; nadie se quita «Cambiar ajustes».
--   Quien no administra no monta roles; la otra cuenta no ve nada.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM17: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_rol_guardar(uuid,text,jsonb)') is null then raise exception 'PRUEBA CRM17 · 0: falta la 1035 delante.'; end if;
end $$;

create temporary table crm17 (k text primary key, ref uuid) on commit drop;
grant all on crm17 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
        a1 constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
        a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7';
        v_obj uuid; v_p6 uuid; v_p7 uuid; v_uno uuid; v_dentro uuid; v uuid;
begin
  delete from public.conta_crm_rol where account_id = a;
  delete from public.conta_crm_rol_def where account_id = a;
  insert into public.conta_crm_persona (account_id, user_id) values (a, a6) on conflict do nothing;
  insert into public.conta_crm_persona (account_id, user_id) values (a, a7) on conflict do nothing;
  select id into v_p6 from public.conta_crm_persona where account_id = a and user_id = a6;
  select id into v_p7 from public.conta_crm_persona where account_id = a and user_id = a7;
  insert into public.conta_crm_departamento (account_id, nombre, responsable_id) values (a, 'Uno CRM17', v_p6) returning id into v_uno;
  insert into public.conta_crm_departamento (account_id, nombre, padre_id) values (a, 'Uno dentro CRM17', v_uno) returning id into v_dentro;
  update public.conta_crm_persona set departamento_id = v_dentro, baja_at = null where id = v_p7;
  update public.conta_crm_persona set departamento_id = null, baja_at = null where id = v_p6;

  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'crm17_prueba', 'Prueba', 'Pruebas') returning id into v_obj;
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, responsable_id) values (a, v_obj, 'Ficha de a1', a1) returning id into v;
  insert into crm17 values ('r1', v);
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, responsable_id) values (a, v_obj, 'Ficha de a7', a7) returning id into v;
  insert into crm17 values ('r7', v);
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, responsable_id) values (a, v_obj, 'Ficha sin dueño', null) returning id into v;
  insert into crm17 values ('r0', v);
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id, creada_por) values (a, 'Tarea de a1', a1, a1) returning id into v;
  insert into crm17 values ('t1', v);
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id, creada_por) values (a, 'Tarea de a7', a7, a1) returning id into v;
  insert into crm17 values ('t7', v);
end $$;

-- Lo que ve quien llama, en una cifra: qué fichas (1 = de a1, 7 = de a7, 0 = sin dueño) y si puede cambiarlas.
create or replace function pg_temp.veo() returns text language sql as $$
  select coalesce(string_agg(k, ',' order by k), '') from crm17 c
   where c.k like 'r%' and exists (select 1 from public.conta_crm_registro r where r.id = c.ref)
$$;
create or replace function pg_temp.cambio(p text) returns boolean language plpgsql as $$
declare n int;
begin
  update public.conta_crm_registro set titulo = titulo where id = (select ref from crm17 where k = p);
  get diagnostics n = row_count; return n = 1;
end $$;
create or replace function pg_temp.veo_tareas() returns text language sql as $$
  select coalesce(string_agg(k, ',' order by k), '') from crm17 c
   where c.k like 't%' and exists (select 1 from public.conta_crm_tarea t where t.id = c.ref)
$$;

set local role authenticated;

-- 1 · Técnico (a7, sin rol): lo suyo y lo sin dueño, como antes.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$ begin
  if public._conta_crm_mi_rol() <> 'empleado' then raise exception 'PRUEBA CRM17 · 1a: el nivel de a7 es %', public._conta_crm_mi_rol(); end if;
  if pg_temp.veo() <> 'r0,r7' then raise exception 'PRUEBA CRM17 · 1b: Técnico ve %', pg_temp.veo(); end if;
  if pg_temp.cambio('r1') then raise exception 'PRUEBA CRM17 · 1c: Técnico cambia una ficha de otro.'; end if;
  if not pg_temp.cambio('r7') then raise exception 'PRUEBA CRM17 · 1d: Técnico no cambia la suya.'; end if;
  if pg_temp.veo_tareas() <> 't7' then raise exception 'PRUEBA CRM17 · 1e: Técnico ve las tareas %', pg_temp.veo_tareas(); end if;
  begin
    perform public.conta_crm_rol_guardar('c01a0000-0000-4000-8000-00000000000a', null, '{"nombre":"Intruso"}');
    raise exception 'PRUEBA CRM17 · 1f: un Técnico ha creado un rol.';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 2 · El administrador pone roles y monta uno propio.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v jsonb; v_n int;
begin
  if pg_temp.veo() <> 'r0,r1,r7' then raise exception 'PRUEBA CRM17 · 2a: el administrador ve %', pg_temp.veo(); end if;
  select count(*) into v_n from public.conta_crm_roles(a) where de_serie;
  if v_n <> 5 then raise exception 'PRUEBA CRM17 · 2b: % roles de serie.', v_n; end if;
  begin
    perform public.conta_crm_rol_guardar(a, 'administrador', '{"cambiar":"suyo"}');
    raise exception 'PRUEBA CRM17 · 2c: el Administrador se ha cambiado.';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.conta_crm_persona_guardar(a, null, '{"user_id":"c01a0000-0000-4000-8000-0000000000a1","rol":"lectura"}');
    raise exception 'PRUEBA CRM17 · 2d: el administrador se ha quitado «Cambiar ajustes».';
  exception when invalid_parameter_value then null;
  end;
  perform public.conta_crm_persona_guardar(a, null, '{"user_id":"c01a0000-0000-4000-8000-0000000000a6","rol":"encargado"}');
  v := public.conta_crm_rol_guardar(a, null, '{"nombre":"Asesor sénior","como":"empleado","fichas":"todo","cambiar":"suyo"}');
  if v ->> 'clave' <> 'p_asesor_senior' then raise exception 'PRUEBA CRM17 · 2e: la clave del rol propio (%)', v; end if;
  insert into crm17 values ('rol_propio', null);
  begin
    perform public.conta_crm_rol_guardar(a, null, '{"nombre":"asesor SÉNIOR"}');
    raise exception 'PRUEBA CRM17 · 2f: dos roles con el mismo nombre.';
  exception when unique_violation then null;
  end;
  begin
    perform public.conta_crm_rol_guardar(a, 'empleado', '{"fichas":"mucho"}');
    raise exception 'PRUEBA CRM17 · 2g: un alcance que no existe.';
  exception when check_violation then null;
  end;
end $$;

-- 3 · Responsable de departamento (a6): lo de su departamento y lo que cuelga (a7), no lo de fuera (a1).
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
do $$ begin
  if public._conta_crm_mi_rol() <> 'encargado' then raise exception 'PRUEBA CRM17 · 3a: el nivel de a6 es %', public._conta_crm_mi_rol(); end if;
  if pg_temp.veo() <> 'r0,r7' then raise exception 'PRUEBA CRM17 · 3b: el Responsable ve %', pg_temp.veo(); end if;
  if not pg_temp.cambio('r7') then raise exception 'PRUEBA CRM17 · 3c: el Responsable no cambia lo de su departamento.'; end if;
  if pg_temp.cambio('r1') then raise exception 'PRUEBA CRM17 · 3d: el Responsable cambia lo de fuera.'; end if;
  if pg_temp.veo_tareas() <> 't7' then raise exception 'PRUEBA CRM17 · 3e: el Responsable ve las tareas %', pg_temp.veo_tareas(); end if;
  if not public._conta_crm_tarea_permiso((select ref from crm17 where k = 't7'), true) then raise exception 'PRUEBA CRM17 · 3f: _conta_crm_tarea_permiso.'; end if;
  if public._conta_crm_veo('registro', (select ref from crm17 where k = 'r1')) then
    raise exception 'PRUEBA CRM17 · 3g: _conta_crm_veo (y con él _conta_crm_puede) deja ver lo de fuera.';
  end if;
  if not public._conta_crm_veo('registro', (select ref from crm17 where k = 'r7')) then
    raise exception 'PRUEBA CRM17 · 3h: _conta_crm_veo no deja ver lo de su departamento.';
  end if;
end $$;

-- 4 · Solo lectura, Comercial y el rol propio, en a7 (los pone a1).
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select public.conta_crm_persona_guardar('c01a0000-0000-4000-8000-00000000000a', null, '{"user_id":"c01a0000-0000-4000-8000-0000000000a7","rol":"lectura"}');
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$ begin
  if public._conta_crm_mi_rol() <> 'lectura' then raise exception 'PRUEBA CRM17 · 4a: el nivel de Solo lectura es %', public._conta_crm_mi_rol(); end if;
  if pg_temp.veo() <> 'r0,r1,r7' then raise exception 'PRUEBA CRM17 · 4b: Solo lectura ve %', pg_temp.veo(); end if;
  if pg_temp.cambio('r7') then raise exception 'PRUEBA CRM17 · 4c: Solo lectura cambia algo.'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select public.conta_crm_persona_guardar('c01a0000-0000-4000-8000-00000000000a', null, '{"user_id":"c01a0000-0000-4000-8000-0000000000a7","rol":"comercial"}');
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$ begin
  if pg_temp.veo() <> 'r0,r7' or pg_temp.cambio('r1') or not pg_temp.cambio('r7') then raise exception 'PRUEBA CRM17 · 4d: Comercial ve % o cambia lo de otro.', pg_temp.veo(); end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select public.conta_crm_persona_guardar('c01a0000-0000-4000-8000-00000000000a', null, '{"user_id":"c01a0000-0000-4000-8000-0000000000a7","rol":"p_asesor_senior"}');
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$ begin
  if pg_temp.veo() <> 'r0,r1,r7' then raise exception 'PRUEBA CRM17 · 4e: el rol propio ve %', pg_temp.veo(); end if;
  if pg_temp.cambio('r1') then raise exception 'PRUEBA CRM17 · 4f: el rol propio cambia lo de otro.'; end if;
  if not pg_temp.cambio('r7') then raise exception 'PRUEBA CRM17 · 4g: el rol propio no cambia lo suyo.'; end if;
end $$;

-- 5 · Quitar un rol propio con gente pide a qué rol pasa; uno de serie vuelve a sus valores.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v jsonb;
begin
  begin
    perform public.conta_crm_rol_borrar(a, 'p_asesor_senior', null);
    raise exception 'PRUEBA CRM17 · 5a: quitar un rol con gente sin decir adónde pasa.';
  exception when invalid_parameter_value then null;
  end;
  v := public.conta_crm_rol_borrar(a, 'p_asesor_senior', 'empleado');
  if (v ->> 'personas')::int <> 1 or exists (select 1 from public.conta_crm_roles(a) where clave = 'p_asesor_senior') then
    raise exception 'PRUEBA CRM17 · 5b: quitar el rol propio (%)', v;
  end if;
  perform public.conta_crm_rol_guardar(a, 'comercial', '{"importes":false,"nombre":"Ventas"}');
  if (select nombre from public.conta_crm_roles(a) where clave = 'comercial') <> 'Ventas' then raise exception 'PRUEBA CRM17 · 5c: cambiar uno de serie.'; end if;
  perform public.conta_crm_rol_borrar(a, 'comercial', null);
  if (select nombre || importes from public.conta_crm_roles(a) where clave = 'comercial') <> 'Comercialtrue' then raise exception 'PRUEBA CRM17 · 5d: volver a como viene de serie.'; end if;
  -- El rol de cada uno: a7 (pasó a Técnico, puesto) y la suma cuadra con la de conta_crm_roles.
  if (select clave || puesto from public.conta_crm_rol_personas(a) where user_id = 'c01a0000-0000-4000-8000-0000000000a7') <> 'empleadotrue' then
    raise exception 'PRUEBA CRM17 · 5e: conta_crm_rol_personas de a7.';
  end if;
  if (select count(*) from public.conta_crm_rol_personas(a)) <> (select sum(personas) from public.conta_crm_roles(a)) then
    raise exception 'PRUEBA CRM17 · 5f: las personas por rol no cuadran.';
  end if;
end $$;

-- 6 · La otra cuenta no ve nada.
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_n int;
begin
  select count(*) into v_n from public.conta_crm_roles(a);
  if v_n <> 0 then raise exception 'PRUEBA CRM17 · 6a: la otra cuenta ve % roles.', v_n; end if;
  select count(*) into v_n from public.conta_crm_rol_personas(a);
  if v_n <> 0 then raise exception 'PRUEBA CRM17 · 6a2: la otra cuenta ve el rol de % personas.', v_n; end if;
  if pg_temp.veo() <> '' then raise exception 'PRUEBA CRM17 · 6b: la otra cuenta ve fichas %', pg_temp.veo(); end if;
  begin
    perform public.conta_crm_rol_guardar(a, null, '{"nombre":"Intruso"}');
    raise exception 'PRUEBA CRM17 · 6c: la otra cuenta ha creado un rol.';
  exception when insufficient_privilege then null;
  end;
  if has_table_privilege('anon', 'public.conta_crm_rol_def', 'select') then raise exception 'PRUEBA CRM17 · 6d: el anónimo puede leer los roles.'; end if;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;

rollback;

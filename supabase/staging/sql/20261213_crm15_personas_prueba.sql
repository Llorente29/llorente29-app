-- supabase/staging/sql/20261213_crm15_personas_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM15 (20261213T0815_crm15_personas), que el ensayo pone delante
-- en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo nuevo: la tabla public.conta_crm_persona y
-- public._conta_crm_admin_de(uuid), public.conta_crm_puedo_equipo(uuid), public.conta_crm_personas(uuid),
-- public.conta_crm_persona_guardar(uuid,uuid,jsonb), public._conta_crm_lo_suyo(uuid,uuid),
-- public.conta_crm_persona_lo_suyo(uuid,uuid), public.conta_crm_persona_baja(uuid,text,uuid) y
-- public.conta_crm_persona_deshacer_baja(uuid,uuid).
--
-- En la cuenta A de la semilla C01 (a1 administrador, a6 encargado, a7 trabajador) y la B (b1), con dos usuarios de
-- Bitrix24 inventados (T11). Por sus CAMINOS: quien no es administrador no monta el equipo; alta de una persona sin
-- acceso; unión con Bitrix24 por el correo y a mano (lo de Bitrix24 manda); un usuario de Bitrix24 no se une a dos;
-- el rol en el CRM (y nadie se lo quita a sí mismo); la baja pide a quién pasa lo suyo y lo pasa entero (tarea abierta,
-- ficha propia, conversación abierta, cola y cola que encarga), sin tocar lo hecho ni lo copiado de Bitrix24; nadie se
-- da de baja a sí mismo; deshacerla devuelve lo que sigue en manos de quien lo recibió; la otra cuenta no ve nada.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM15: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_persona_baja(uuid,text,uuid)') is null then raise exception 'PRUEBA CRM15 · 0: falta la 0815 delante.'; end if;
end $$;

-- 0 · Lo de partida (como postgres): dos usuarios de Bitrix24, y lo que tiene a7 (y una tarea ya hecha y una ficha
-- copiada de Bitrix24, que no se mueven).
create temporary table crm15 (k text primary key, ref uuid) on commit drop;
grant all on crm15 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7';
        v_obj uuid; v uuid;
begin
  delete from public.conta_crm_rol where account_id = a;
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, correo, activo, tipo, cargo)
  values (a, '9101', 'Bitrix Inventado Uno', 'inventado.uno@ejemplo.invalid', true, 'employee', null),
         (a, '9102', 'Bitrix Inventado Dos', 'inventado.dos@ejemplo.invalid', true, 'employee', 'Cargo de Bitrix')
  on conflict (account_id, bitrix_id) do update set nombre = excluded.nombre, correo = excluded.correo, user_id = null, cargo = excluded.cargo;

  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'crm15_prueba', 'Prueba', 'Pruebas') returning id into v_obj;
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, responsable_id) values (a, v_obj, 'Ficha inventada', a7) returning id into v;
  insert into crm15 values ('ficha', v);
  perform set_config('conta_crm.origen', 'copia_bitrix', true);
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, responsable_id, externo_crm, externo_id)
  values (a, v_obj, 'Ficha copiada inventada', a7, 'bitrix24', 'deal:crm15') returning id into v;
  perform set_config('conta_crm.origen', '', true);
  insert into crm15 values ('copiada', v);
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id) values (a, 'Tarea abierta inventada', a7) returning id into v;
  insert into crm15 values ('tarea', v);
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id, hecha_at) values (a, 'Tarea hecha inventada', a7, now()) returning id into v;
  insert into crm15 values ('hecha', v);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, responsable, estado)
  values (a, 'whatsapp', '+34600000015', a7, 'sin_contestar') returning id into v;
  insert into crm15 values ('conv', v);
  insert into public.conta_crm_canal_cola (account_id, nombre, encargado) values (a, 'Cola inventada', a7) returning id into v;
  insert into crm15 values ('cola', v);
  insert into public.conta_crm_canal_cola_persona (cola_id, user_id, account_id, puede) values (v, a7, a, 'escribir');
end $$;

set local role authenticated;

-- 1 · Quien no es administrador no monta el equipo.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  if public.conta_crm_puedo_equipo(a) then raise exception 'PRUEBA CRM15 · 1a: un trabajador puede montar el equipo.'; end if;
  begin
    perform public.conta_crm_persona_guardar(a, null, '{"nombre":"Intruso Inventado"}');
    raise exception 'PRUEBA CRM15 · 1b: un trabajador ha dado de alta a alguien.';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from public.conta_crm_personas(a)) = 0 then raise exception 'PRUEBA CRM15 · 1c: un trabajador no ve el equipo.'; end if;
end $$;

-- 2 · El administrador: alta sin acceso, unión por correo y a mano, y el rol.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; a1 constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
        a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7'; v jsonb; r record; v_n int;
begin
  if not public.conta_crm_puedo_equipo(a) then raise exception 'PRUEBA CRM15 · 2a: el administrador no puede montar el equipo.'; end if;
  begin
    perform public.conta_crm_persona_guardar(a, null, '{"cargo":"Sin nombre"}');
    raise exception 'PRUEBA CRM15 · 2b: alta sin nombre.';
  exception when invalid_parameter_value then null;
  end;
  v := public.conta_crm_persona_guardar(a, null, '{"nombre":"Persona Inventada Nueva","correo":"Inventado.Uno@ejemplo.invalid","movil":"600 000 000","cargo":"Recepción"}');
  if not (v ->> 'nueva')::boolean or v ->> 'clave' not like 'p:%' then raise exception 'PRUEBA CRM15 · 2c: alta (%)', v; end if;
  insert into crm15 values ('nueva', (v ->> 'id')::uuid);
  select * into r from public.conta_crm_personas(a) p where p.persona_id = (v ->> 'id')::uuid;
  if r.con_acceso or r.grupo <> 'equipo' or r.bitrix_id is distinct from '9101' or r.union_bitrix <> 'correo'
     or r.nombre <> 'Bitrix Inventado Uno' or r.cargo <> 'Recepción' or r.movil not like '+34600000000' or not ('nombre' = any (r.de_bitrix)) then
    raise exception 'PRUEBA CRM15 · 2d: la persona nueva sale mal (%)', row_to_json(r);
  end if;
  select count(*) into v_n from public.conta_crm_personas(a) p where p.clave = 'b:9101';
  if v_n <> 0 then raise exception 'PRUEBA CRM15 · 2e: el usuario de Bitrix24 unido sale dos veces.'; end if;

  -- A mano: a7 con 9102 (su persona se crea sola).
  v := public.conta_crm_persona_guardar(a, null, jsonb_build_object('user_id', a7, 'bitrix_id', '9102', 'rol', 'lectura'));
  select * into r from public.conta_crm_personas(a) p where p.user_id = a7;
  if r.clave <> 'u:' || a7 or r.bitrix_id <> '9102' or r.union_bitrix <> 'manual' or r.cargo <> 'Cargo de Bitrix' or r.rol <> 'lectura' or not r.con_acceso then
    raise exception 'PRUEBA CRM15 · 2f: la unión a mano o el rol salen mal (%)', row_to_json(r);
  end if;
  begin
    perform public.conta_crm_persona_guardar(a, (select ref from crm15 where k = 'nueva'), '{"bitrix_id":"9102"}');
    raise exception 'PRUEBA CRM15 · 2g: un usuario de Bitrix24 unido a dos personas.';
  exception when unique_violation then null;
  end;
  begin
    perform public.conta_crm_persona_guardar(a, null, jsonb_build_object('user_id', a1, 'rol', 'empleado'));
    raise exception 'PRUEBA CRM15 · 2h: el administrador se ha quitado a sí mismo el papel.';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.conta_crm_persona_guardar(a, null, '{"nombre":"Otra Inventada","foto_ruta":"c01b0000-0000-4000-8000-00000000000b/equipo/x.jpg"}');
    raise exception 'PRUEBA CRM15 · 2i: una foto de otro despacho.';
  exception when invalid_parameter_value then null;
  end;
end $$;

-- 3 · La baja: pide a quién, lo pasa entero, no toca lo hecho ni lo copiado.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; a1 constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
        a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6'; a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7';
        v jsonb; v_n int;
begin
  v := public.conta_crm_persona_lo_suyo(a, a7);
  if v <> '{"tareas":1,"fichas":1,"conversaciones":1,"colas":1,"encarga":1}'::jsonb then raise exception 'PRUEBA CRM15 · 3a: lo suyo (%)', v; end if;
  begin
    perform public.conta_crm_persona_baja(a, 'u:' || a7, null);
    raise exception 'PRUEBA CRM15 · 3b: baja sin decir a quién pasa lo suyo.';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.conta_crm_persona_baja(a, 'u:' || a1, a6);
    raise exception 'PRUEBA CRM15 · 3c: el administrador se ha dado de baja a sí mismo.';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.conta_crm_persona_baja(a, 'b:9101', a6);
    raise exception 'PRUEBA CRM15 · 3d: baja de una persona que solo está en Bitrix24.';
  exception when invalid_parameter_value then null;
  end;
  v := public.conta_crm_persona_baja(a, 'u:' || a7, a6);
  if (v ->> 'tareas')::int <> 1 or (v ->> 'fichas')::int <> 1 or (v ->> 'conversaciones')::int <> 1 or (v ->> 'colas')::int <> 1 or (v ->> 'encarga')::int <> 1 then
    raise exception 'PRUEBA CRM15 · 3e: la baja (%)', v;
  end if;
  select count(*) into v_n from public.conta_crm_tarea where id = (select ref from crm15 where k = 'tarea') and responsable_id = a6;
  if v_n <> 1 then raise exception 'PRUEBA CRM15 · 3f: la tarea abierta no ha pasado.'; end if;
  select count(*) into v_n from public.conta_crm_tarea where id = (select ref from crm15 where k = 'hecha') and responsable_id = a7;
  if v_n <> 1 then raise exception 'PRUEBA CRM15 · 3g: la tarea hecha se ha movido.'; end if;
  select count(*) into v_n from public.conta_crm_registro where id = (select ref from crm15 where k = 'ficha') and responsable_id = a6;
  if v_n <> 1 then raise exception 'PRUEBA CRM15 · 3h: la ficha no ha pasado.'; end if;
  select count(*) into v_n from public.conta_crm_registro where id = (select ref from crm15 where k = 'copiada') and responsable_id = a7;
  if v_n <> 1 then raise exception 'PRUEBA CRM15 · 3i: la ficha copiada de Bitrix24 se ha movido.'; end if;
  select count(*) into v_n from public.conta_crm_canal_conversacion where id = (select ref from crm15 where k = 'conv') and responsable = a6;
  if v_n <> 1 then raise exception 'PRUEBA CRM15 · 3j: la conversación no ha pasado.'; end if;
  select count(*) into v_n from public.conta_crm_canal_cola_persona where cola_id = (select ref from crm15 where k = 'cola') and user_id = a6;
  if v_n <> 1 then raise exception 'PRUEBA CRM15 · 3k: la cola no ha pasado.'; end if;
  select count(*) into v_n from public.conta_crm_canal_cola where id = (select ref from crm15 where k = 'cola') and encargado = a6;
  if v_n <> 1 then raise exception 'PRUEBA CRM15 · 3l: la cola que encargaba no ha pasado.'; end if;
  select count(*) into v_n from public.conta_crm_personas(a) p where p.user_id = a7 and p.grupo = 'baja' and p.baja_a = a6;
  if v_n <> 1 then raise exception 'PRUEBA CRM15 · 3m: no sale de baja.'; end if;
  begin
    perform public.conta_crm_persona_baja(a, 'u:' || a6, a7);
    raise exception 'PRUEBA CRM15 · 3n: alguien de baja no debería recibir nada.';
  exception when invalid_parameter_value then null;
  end;
end $$;

-- 4 · Deshacer: vuelve lo que sigue en manos de a6; la conversación, que ya cogió otro, se queda.
reset role;
update public.conta_crm_canal_conversacion set responsable = 'c01a0000-0000-4000-8000-0000000000a1' where id = (select ref from crm15 where k = 'conv');
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; a1 constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
        a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6'; a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7';
        v jsonb; v_n int;
begin
  v := public.conta_crm_persona_deshacer_baja(a, (select id from public.conta_crm_persona where account_id = a and user_id = a7));
  if (v ->> 'vuelven')::int <> 4 or (v ->> 'se_quedan')::int <> 1 then raise exception 'PRUEBA CRM15 · 4a: deshacer (%)', v; end if;
  select count(*) into v_n from public.conta_crm_tarea where id = (select ref from crm15 where k = 'tarea') and responsable_id = a7;
  if v_n <> 1 then raise exception 'PRUEBA CRM15 · 4b: la tarea no ha vuelto.'; end if;
  select count(*) into v_n from public.conta_crm_canal_conversacion where id = (select ref from crm15 where k = 'conv') and responsable = a1;
  if v_n <> 1 then raise exception 'PRUEBA CRM15 · 4c: la conversación que cogió otro se ha movido.'; end if;
  select count(*) into v_n from public.conta_crm_canal_cola_persona where cola_id = (select ref from crm15 where k = 'cola');
  if v_n <> 1 or not exists (select 1 from public.conta_crm_canal_cola_persona where cola_id = (select ref from crm15 where k = 'cola') and user_id = a7) then
    raise exception 'PRUEBA CRM15 · 4d: la cola no ha vuelto como estaba.';
  end if;
  select count(*) into v_n from public.conta_crm_personas(a) p where p.user_id = a7 and p.grupo = 'equipo';
  if v_n <> 1 then raise exception 'PRUEBA CRM15 · 4e: sigue de baja.'; end if;
end $$;

-- 5 · La otra cuenta no ve ni toca nada; el anónimo no lee la tabla.
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_n int;
begin
  select count(*) into v_n from public.conta_crm_personas(a);
  if v_n <> 0 then raise exception 'PRUEBA CRM15 · 5a: la otra cuenta ve % personas.', v_n; end if;
  select count(*) into v_n from public.conta_crm_persona where account_id = a;
  if v_n <> 0 then raise exception 'PRUEBA CRM15 · 5b: la otra cuenta lee % filas.', v_n; end if;
  begin
    perform public.conta_crm_persona_guardar(a, null, '{"nombre":"Intruso Inventado"}');
    raise exception 'PRUEBA CRM15 · 5c: la otra cuenta ha dado de alta a alguien.';
  exception when insufficient_privilege then null;
  end;
  if has_table_privilege('anon', 'public.conta_crm_persona', 'select') then raise exception 'PRUEBA CRM15 · 5d: el anónimo puede leer la tabla.'; end if;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;

rollback;

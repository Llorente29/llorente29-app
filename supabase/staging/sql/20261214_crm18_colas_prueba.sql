-- supabase/staging/sql/20261214_crm18_colas_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM18 (20261214T1150_crm18_colas y 20261214T1151_crm18_reparto),
-- que el ensayo pone delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que cambia o añade:
-- public.conta_crm_canal_cola, public.conta_crm_canal_conversacion, public.conta_crm_canal_mensaje,
-- public.conta_crm_registro, public._conta_crm_canal_cola_elegir, public._conta_crm_canal_wa_repartir,
-- public.conta_crm_canal_wa_inteligente_guardar, public.conta_crm_conversacion_pasar,
-- public.conta_crm_conversacion_cambiar, public._conta_crm_veo y lo nuevo: public.conta_crm_colas(uuid),
-- public.conta_crm_cola_guardar(uuid,uuid,jsonb), public.conta_crm_cola_borrar(uuid,uuid),
-- public.conta_crm_cola_pausa(uuid,uuid,boolean), public._conta_crm_cola_repartir(uuid,boolean),
-- public._conta_crm_conv_veo(uuid) y public._conta_crm_conv_visibles().
--
-- Lista de comprobación del módulo 2: «Cola con reparto por turnos probada con 3 personas y una ausente». Cuenta A de
-- la semilla C01 (a1 administrador; a6, a7 y a8 en la cola «Altas», a8 en pausa) y la B (b1).
--   1 · Turnos: cuatro fichas nuevas sin dueño van a a6, a7, a6, a7; a8 (en pausa) no recibe nada.
--   2 · Límite 2 y encargado a1: la quinta va a a1 («nadie puede recibir»). Menos carga: a quien menos lleva.
--   3 · «La coge quien llegue primero»: la ficha queda en la cola sin dueño. Un correo que entra va a la cola de correo.
--   4 · Roles: un Técnico (a7) ve lo suyo, lo sin dueño y lo de sus colas, no lo de otro; no escribe ni cambia lo que
--       no ve. El administrador ve todo. Solo lectura ve todo.
--   5 · Pausa: cada uno la suya; la de otro, solo el administrador. Quitar una cola y deshacerlo.
--   6 · El WhatsApp: guardar sin colas no las toca; con las de la pantalla de antes, no quita la de correo.
--   7 · La otra cuenta no ve nada.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM18: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_cola_guardar(uuid,uuid,jsonb)') is null then raise exception 'PRUEBA CRM18 · 0: falta la 1150 delante.'; end if;
end $$;

create temporary table crm18 (k text primary key, ref uuid) on commit drop;
grant all on crm18 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_obj uuid;
begin
  delete from public.conta_crm_rol where account_id = a;
  delete from public.conta_crm_rol_def where account_id = a;
  delete from public.conta_crm_canal_wa_regla where account_id = a;
  delete from public.conta_crm_canal_cola where account_id = a;
  -- a8 tiene que estar activo en la cuenta A (la semilla lo deja así; se asegura).
  update public.user_profiles set active = true where account_id = a and user_id in
    ('c01a0000-0000-4000-8000-0000000000a6', 'c01a0000-0000-4000-8000-0000000000a7', 'c01a0000-0000-4000-8000-0000000000a8');
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'crm18_prueba', 'Prueba', 'Pruebas') returning id into v_obj;
  insert into crm18 values ('obj', v_obj);
end $$;

-- Una ficha nueva sin dueño (como la crea una entrada); devuelve a quién ha ido: 'a6', 'a1'… o '-' si a nadie.
create or replace function pg_temp.ficha(p_k text) returns text language plpgsql as $$
declare v uuid; v_resp uuid;
begin
  insert into public.conta_crm_registro (account_id, objeto_id, titulo) values ('c01a0000-0000-4000-8000-00000000000a', (select ref from crm18 where k = 'obj'), 'Ficha ' || p_k)
  returning id into v;
  insert into crm18 values (p_k, v);
  select responsable_id into v_resp from public.conta_crm_registro where id = v;
  return coalesce(right(v_resp::text, 2), '-');
end $$;
grant execute on function pg_temp.ficha(text) to authenticated;
create or replace function pg_temp.veo() returns text language sql as $$
  select coalesce(string_agg(k, ',' order by k), '') from crm18 c
   where c.k like 'c_' and exists (select 1 from public.conta_crm_canal_conversacion v where v.id = c.ref)
$$;
create or replace function pg_temp.veo_msj() returns text language sql as $$
  select coalesce(string_agg(distinct c.k, ',' order by c.k), '') from crm18 c join public.conta_crm_canal_mensaje m on m.conversacion_id = c.ref
   where c.k like 'c_'
$$;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);

-- 1 · Turnos con 3 personas y una ausente.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v jsonb; v_cola uuid; v_seq text;
begin
  v := public.conta_crm_cola_guardar(a, null, jsonb_build_object('nombre', 'Altas CRM18', 'canales', '["fichas"]'::jsonb, 'reparto', 'turnos',
         'personas', '[{"user_id":"c01a0000-0000-4000-8000-0000000000a6"},{"user_id":"c01a0000-0000-4000-8000-0000000000a7"},{"user_id":"c01a0000-0000-4000-8000-0000000000a8"}]'::jsonb));
  v_cola := (v ->> 'id')::uuid;
  insert into crm18 values ('cola', v_cola);
  if v ->> 'texto' not like '«Altas CRM18» creada: 3 personas, por turnos.' then raise exception 'PRUEBA CRM18 · 1a: %', v; end if;
  perform public.conta_crm_cola_pausa(v_cola, 'c01a0000-0000-4000-8000-0000000000a8', true);
  -- Lo que enseña la pantalla: a8 «En pausa» y a quién le toca.
  v := public.conta_crm_colas(a);
  if (select g ->> 'por_que_no' from jsonb_array_elements(v -> 'colas' -> 0 -> 'personas') g where g ->> 'user_id' like '%a8') <> 'En pausa' then
    raise exception 'PRUEBA CRM18 · 1b: a8 no sale en pausa (%)', v;
  end if;
  if v -> 'colas' -> 0 -> 'siguiente' ->> 'persona' not like '%a6' then raise exception 'PRUEBA CRM18 · 1c: la siguiente no es a6 (%)', v -> 'colas' -> 0 -> 'siguiente'; end if;
  v_seq := pg_temp.ficha('f1') || pg_temp.ficha('f2') || pg_temp.ficha('f3') || pg_temp.ficha('f4');
  if v_seq <> 'a6a7a6a7' then raise exception 'PRUEBA CRM18 · 1d: el reparto por turnos da %', v_seq; end if;
  if exists (select 1 from public.conta_crm_registro where account_id = a and responsable_id = 'c01a0000-0000-4000-8000-0000000000a8') then
    raise exception 'PRUEBA CRM18 · 1e: a8, en pausa, ha recibido una ficha.';
  end if;
  if (select asignado_motivo from public.conta_crm_registro where id = (select ref from crm18 where k = 'f1')) <> 'Cola Altas CRM18 → por turnos' then
    raise exception 'PRUEBA CRM18 · 1f: el motivo de la ficha (%).', (select asignado_motivo from public.conta_crm_registro where id = (select ref from crm18 where k = 'f1'));
  end if;
end $$;

-- 2 · Límite y encargado; menos carga.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_cola uuid := (select ref from crm18 where k = 'cola'); v text;
begin
  perform public.conta_crm_cola_guardar(a, v_cola, jsonb_build_object('nombre', 'Altas CRM18', 'canales', '["fichas"]'::jsonb, 'reparto', 'turnos',
         'limite', 2, 'encargado', 'c01a0000-0000-4000-8000-0000000000a1'));
  -- Sin «personas» no se toca la gente (ni la pausa de a8).
  if (select pausa_at from public.conta_crm_canal_cola_persona where cola_id = v_cola and user_id = 'c01a0000-0000-4000-8000-0000000000a8') is null then
    raise exception 'PRUEBA CRM18 · 2a: guardar sin personas ha quitado la pausa.';
  end if;
  v := pg_temp.ficha('f5');
  if v <> 'a1' then raise exception 'PRUEBA CRM18 · 2b: con todos al límite la ficha va a % (tenía que ir al encargado).', v; end if;
  perform public.conta_crm_cola_guardar(a, v_cola, jsonb_build_object('nombre', 'Altas CRM18', 'canales', '["fichas"]'::jsonb, 'reparto', 'menos_carga'));
  perform public.conta_crm_cola_pausa(v_cola, 'c01a0000-0000-4000-8000-0000000000a8', false);
  v := pg_temp.ficha('f6');
  if v <> 'a8' then raise exception 'PRUEBA CRM18 · 2c: a quien menos lleva tenía que ser a8 (va a %).', v; end if;
end $$;

-- 3 · «La coge quien llegue primero» y el correo.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_cola uuid := (select ref from crm18 where k = 'cola'); v text; v_conv uuid; c record;
begin
  perform public.conta_crm_cola_guardar(a, v_cola, jsonb_build_object('nombre', 'Altas CRM18', 'canales', '["fichas","correo"]'::jsonb, 'reparto', 'libre'));
  v := pg_temp.ficha('f7');
  if v <> '-' or (select cola_id from public.conta_crm_registro where id = (select ref from crm18 where k = 'f7')) is distinct from v_cola then
    raise exception 'PRUEBA CRM18 · 3a: con «libre» la ficha va a % o sin cola.', v;
  end if;
  perform public.conta_crm_cola_guardar(a, v_cola, jsonb_build_object('nombre', 'Altas CRM18', 'canales', '["fichas","correo"]'::jsonb, 'reparto', 'turnos'));
end $$;

-- El correo entra como lo guarda el servidor (sin el rol de la persona).
reset role;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_cola uuid := (select ref from crm18 where k = 'cola'); v_conv uuid; c record;
begin
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, nombre) values (a, 'correo', 'cliente-crm18@ejemplo.test', 'Cliente CRM18')
  returning id into v_conv;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, estado, momento_at, origen)
  values (a, v_conv, 'entrada', 'correo', 'Quiero darme de alta', 'recibido', now(), 'correo');
  select responsable, cola_id, asignado_motivo into c from public.conta_crm_canal_conversacion where id = v_conv;
  if c.cola_id is distinct from v_cola or c.responsable is null then raise exception 'PRUEBA CRM18 · 3b: el correo no ha ido a la cola (%).', c; end if;
end $$;

-- 4 · Qué conversaciones ve cada rol. c6 de a6 (sin cola), c7 de a7, c0 sin dueño, cq de a1 en «Solo a7» (cola de a7).
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v uuid; v_q uuid;
begin
  v_q := (public.conta_crm_cola_guardar(a, null, '{"nombre":"Solo a7 CRM18","canales":["whatsapp"],"personas":[{"user_id":"c01a0000-0000-4000-8000-0000000000a7","puede":"leer"}]}'::jsonb) ->> 'id')::uuid;
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, responsable) values (a, 'whatsapp', '+34000000006', 'c01a0000-0000-4000-8000-0000000000a6') returning id into v;
  insert into crm18 values ('c6', v);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, responsable) values (a, 'whatsapp', '+34000000007', 'c01a0000-0000-4000-8000-0000000000a7') returning id into v;
  insert into crm18 values ('c7', v);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto) values (a, 'whatsapp', '+34000000000') returning id into v;
  insert into crm18 values ('c0', v);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, responsable, cola_id) values (a, 'whatsapp', '+34000000001', 'c01a0000-0000-4000-8000-0000000000a1', v_q) returning id into v;
  insert into crm18 values ('cq', v);
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, estado, momento_at, origen)
  select a, ref, 'entrada', 'texto', 'Hola', 'recibido', now() - interval '2 days', 'whatsapp' from crm18 where k like 'c_';
end $$;
set local role authenticated;
do $$ begin
  if pg_temp.veo() <> 'c0,c6,c7,cq' then raise exception 'PRUEBA CRM18 · 4a: el administrador ve %', pg_temp.veo(); end if;
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$ begin
  if pg_temp.veo() <> 'c0,c7,cq' then raise exception 'PRUEBA CRM18 · 4b: un Técnico ve %', pg_temp.veo(); end if;
  if pg_temp.veo_msj() <> 'c0,c7,cq' then raise exception 'PRUEBA CRM18 · 4c: un Técnico ve mensajes de %', pg_temp.veo_msj(); end if;
  if public._conta_crm_veo('conversacion', (select ref from crm18 where k = 'c6')) then raise exception 'PRUEBA CRM18 · 4d: _conta_crm_veo deja ver c6.'; end if;
  begin
    perform public.conta_crm_conversacion_cambiar((select ref from crm18 where k = 'c6'), null, 'cerrada');
    raise exception 'PRUEBA CRM18 · 4e: un Técnico ha cerrado la conversación de otro.';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, estado, creado_por, origen)
    values ('c01a0000-0000-4000-8000-00000000000a', (select ref from crm18 where k = 'c6'), 'salida', 'texto', 'Intruso', 'pendiente', 'c01a0000-0000-4000-8000-0000000000a7', 'persona');
    raise exception 'PRUEBA CRM18 · 4f: un Técnico ha escrito en la conversación de otro.';
  exception when insufficient_privilege then null;
  end;
  -- Coger la que no tiene dueño.
  if public.conta_crm_conversacion_cambiar((select ref from crm18 where k = 'c0'), 'c01a0000-0000-4000-8000-0000000000a7', null) ->> 'texto' not like 'Es tuya%' then
    raise exception 'PRUEBA CRM18 · 4g: coger una sin dueño.';
  end if;
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select public.conta_crm_persona_guardar('c01a0000-0000-4000-8000-00000000000a', null, '{"user_id":"c01a0000-0000-4000-8000-0000000000a6","rol":"lectura"}');
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
do $$ begin
  if pg_temp.veo() <> 'c0,c6,c7,cq' then raise exception 'PRUEBA CRM18 · 4h: Solo lectura ve %', pg_temp.veo(); end if;
  if pg_temp.veo_msj() <> 'c0,c6,c7,cq' then raise exception 'PRUEBA CRM18 · 4i: Solo lectura ve mensajes de %', pg_temp.veo_msj(); end if;
end $$;

-- 5 · Pausa y quitar una cola.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$
declare v_cola uuid := (select ref from crm18 where k = 'cola');
begin
  perform public.conta_crm_cola_pausa(v_cola, 'c01a0000-0000-4000-8000-0000000000a7', true);
  begin
    perform public.conta_crm_cola_pausa(v_cola, 'c01a0000-0000-4000-8000-0000000000a6', true);
    raise exception 'PRUEBA CRM18 · 5a: un Técnico ha pausado a otro.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.conta_crm_cola_borrar('c01a0000-0000-4000-8000-00000000000a', v_cola);
    raise exception 'PRUEBA CRM18 · 5b: un Técnico ha quitado una cola.';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_cola uuid := (select ref from crm18 where k = 'cola'); v jsonb; v_nueva uuid;
begin
  v := public.conta_crm_cola_borrar(a, v_cola);
  if exists (select 1 from public.conta_crm_canal_cola where id = v_cola) then raise exception 'PRUEBA CRM18 · 5c: la cola sigue.'; end if;
  v_nueva := (public.conta_crm_cola_guardar(a, null, v -> 'copia') ->> 'id')::uuid;
  if (select count(*) from public.conta_crm_canal_cola_persona where cola_id = v_nueva) <> 3
     or not exists (select 1 from public.conta_crm_canal_conversacion where cola_id = v_nueva) then
    raise exception 'PRUEBA CRM18 · 5d: deshacer no devuelve la gente o las conversaciones (%).', v;
  end if;
  update crm18 set ref = v_nueva where k = 'cola';
end $$;

-- 6 · El WhatsApp no se lleva las colas de todo (y su reparto, que es del servidor, sin el rol de la persona).
reset role;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_cola uuid := (select ref from crm18 where k = 'cola'); v_q uuid; v jsonb;
begin
  select id into v_q from public.conta_crm_canal_cola where account_id = a and nombre = 'Solo a7 CRM18';
  v := public.conta_crm_canal_wa_inteligente_guardar(a, jsonb_build_object('encendido', false, 'reglas', jsonb_build_array(jsonb_build_object('tipo', 'siempre', 'cola', v_q::text))));
  if (select count(*) from public.conta_crm_canal_cola where account_id = a) <> 2 then raise exception 'PRUEBA CRM18 · 6a: guardar el WhatsApp sin colas las ha tocado (%).', v; end if;
  -- La pantalla de antes manda solo las de WhatsApp: no quita «Altas» (recibe correo y fichas).
  perform public.conta_crm_canal_wa_inteligente_guardar(a, jsonb_build_object('encendido', false,
    'colas', jsonb_build_array(jsonb_build_object('id', v_q, 'nombre', 'Solo a7 CRM18', 'personas', '[]'::jsonb)), 'reglas', '[]'::jsonb));
  if not exists (select 1 from public.conta_crm_canal_cola where id = v_cola) then raise exception 'PRUEBA CRM18 · 6b: la pantalla de antes ha quitado la cola de correo y fichas.'; end if;
  -- El reparto del WhatsApp pasa por el nuevo (con «libre», sin dueño y dicho así).
  perform public.conta_crm_cola_guardar(a, v_q, '{"nombre":"Solo a7 CRM18","canales":["whatsapp"],"reparto":"libre"}'::jsonb);
  if public._conta_crm_canal_cola_elegir(v_q) is not null then raise exception 'PRUEBA CRM18 · 6c: una cola «libre» ha dado persona.'; end if;
  begin
    perform public.conta_crm_cola_borrar(a, v_q);
  exception when invalid_parameter_value then raise exception 'PRUEBA CRM18 · 6d: no había reglas y no deja quitarla.';
  end;
end $$;

set local role authenticated;

-- 7 · La otra cuenta no ve nada.
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$ begin
  begin
    perform public.conta_crm_colas('c01a0000-0000-4000-8000-00000000000a');
    raise exception 'PRUEBA CRM18 · 7a: la otra cuenta lee las colas.';
  exception when insufficient_privilege then null;
  end;
  if pg_temp.veo() <> '' then raise exception 'PRUEBA CRM18 · 7b: la otra cuenta ve conversaciones %', pg_temp.veo(); end if;
  if has_table_privilege('anon', 'public.conta_crm_canal_cola', 'select') then raise exception 'PRUEBA CRM18 · 7c: el anónimo lee las colas.'; end if;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;

rollback;

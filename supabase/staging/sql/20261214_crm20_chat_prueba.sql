-- supabase/staging/sql/20261214_crm20_chat_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM20 (20261214T1415_crm20_chat y 20261214T1416_crm20_chat_comun),
-- que el ensayo pone delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que cambia o añade:
-- public._conta_crm_veo, public._conta_crm_cuenta_de, public._conta_crm_comentario_despues, las comprobaciones de
-- objeto de public.conta_crm_comentario, public.conta_crm_lectura, public.conta_crm_archivo y public.conta_crm_aviso, y
-- lo nuevo: public.conta_crm_chat, public.conta_crm_chat_miembro, public.conta_crm_chat_pref,
-- public._conta_crm_dep_rama(uuid), public._conta_crm_chat_gente(uuid), public._conta_crm_mis_chats(),
-- public._conta_crm_chat_veo(uuid), public._conta_crm_chat_nombre(uuid), public._conta_crm_chat_linea(uuid,uuid,text),
-- public.conta_crm_chat_preparar(uuid), public.conta_crm_chats(uuid), public.conta_crm_chat_directo(uuid,uuid),
-- public.conta_crm_chat_crear(uuid,jsonb), public.conta_crm_chat_cambiar(uuid,jsonb), public.conta_crm_chat_salir(uuid),
-- public.conta_crm_chat_pref(uuid,boolean,boolean), public.conta_crm_chat_espacio(uuid) y
-- public.conta_crm_chat_buscar(uuid,text).
--
-- Cuenta A de la semilla C01 (a1 administrador; a6 responsable del departamento «Uno CRM20»; a7 en «Uno dentro», que
-- cuelga de él; a8 fuera) y la B (b1).
--   1 · Departamento: el chat nace solo y es de a6 (responsable) y a7 (de la rama); a8 no lo ve, ni el administrador a1.
--   2 · Directo: uno por pareja; la otra persona recibe aviso; nadie más lo lee, tampoco el administrador. Silenciado,
--       sin aviso; mencionado, aviso aunque esté silenciado.
--   3 · Grupo: lo crea a1 con a7 (línea de sistema), mención a quien no está = sin aviso; a7 no lo cambia; sale; a1
--       añade y quita. Cifras sin leer, búsqueda y espacio.
--   4 · Lo de antes sigue: un comentario en una tarea avisa a su responsable.
--   5 · La otra cuenta no ve nada; el anónimo no lee; nadie escribe en las tablas a mano.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM20: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_chat_crear(uuid,jsonb)') is null then raise exception 'PRUEBA CRM20 · 0: falta la 1415 delante.'; end if;
end $$;

create temporary table crm20 (k text primary key, ref uuid) on commit drop;
grant all on crm20 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
        a1 constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
        a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7'; a8 constant uuid := 'c01a0000-0000-4000-8000-0000000000a8';
        v_p6 uuid; v_p7 uuid; v_p8 uuid; v_uno uuid; v_dentro uuid; v uuid;
begin
  delete from public.conta_crm_rol where account_id = a;
  delete from public.conta_crm_rol_def where account_id = a;
  update public.user_profiles set active = true where account_id = a and user_id in (a1, a6, a7, a8);
  insert into public.conta_crm_persona (account_id, user_id) values (a, a6), (a, a7), (a, a8) on conflict do nothing;
  select id into v_p6 from public.conta_crm_persona where account_id = a and user_id = a6;
  select id into v_p7 from public.conta_crm_persona where account_id = a and user_id = a7;
  select id into v_p8 from public.conta_crm_persona where account_id = a and user_id = a8;
  insert into public.conta_crm_departamento (account_id, nombre, responsable_id) values (a, 'Uno CRM20', v_p6) returning id into v_uno;
  insert into public.conta_crm_departamento (account_id, nombre, padre_id) values (a, 'Uno dentro CRM20', v_uno) returning id into v_dentro;
  update public.conta_crm_persona set departamento_id = v_dentro, baja_at = null where id = v_p7;
  update public.conta_crm_persona set departamento_id = null, baja_at = null where id in (v_p6, v_p8);
  insert into crm20 values ('uno', v_uno), ('dentro', v_dentro);
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id, creada_por) values (a, 'Tarea de a7 CRM20', a7, a1) returning id into v;
  insert into crm20 values ('t7', v);
end $$;

create or replace function pg_temp.como(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000' || p_user, 'role', 'authenticated')::text, true)
$$;
grant execute on function pg_temp.como(text) to authenticated;
create or replace function pg_temp.avisos(p_user text, p_chat uuid) returns int language sql security definer as $$
  select count(*)::int from public.conta_crm_aviso where user_id = ('c01a0000-0000-4000-8000-0000000000' || p_user)::uuid and objeto_id = p_chat
$$;
grant execute on function pg_temp.avisos(text, uuid) to authenticated;
create or replace function pg_temp.ref(p_k text) returns uuid language sql as $$ select ref from crm20 where k = p_k $$;
grant execute on function pg_temp.ref(text) to authenticated;

set local role authenticated;

-- 1 · El chat del departamento nace solo; lo ven su responsable y su rama.
select pg_temp.como('a1');
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v uuid; n int;
begin
  n := public.conta_crm_chat_preparar(a);
  if n < 2 then raise exception 'PRUEBA CRM20 · 1a: preparar creó % chats de departamento (esperaba al menos 2).', n; end if;
  if public.conta_crm_chat_preparar(a) <> 0 then raise exception 'PRUEBA CRM20 · 1b: preparar dos veces duplica.'; end if;
  if exists (select 1 from public.conta_crm_chats(a) c where c.departamento_id = pg_temp.ref('uno')) then
    raise exception 'PRUEBA CRM20 · 1c: el administrador ve el chat de un departamento que no es suyo.';
  end if;
end $$;
select pg_temp.como('a7');
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r record;
begin
  select * into r from public.conta_crm_chats(a) c where c.departamento_id = pg_temp.ref('uno');
  if r.id is null then raise exception 'PRUEBA CRM20 · 1d: a7 (del departamento de dentro) no ve el chat de «Uno».'; end if;
  if r.nombre <> 'Uno CRM20' then raise exception 'PRUEBA CRM20 · 1e: el chat se llama «%».', r.nombre; end if;
  if not ('c01a0000-0000-4000-8000-0000000000a6'::uuid = any (r.gente)) then raise exception 'PRUEBA CRM20 · 1f: el responsable no está en el chat.'; end if;
  insert into crm20 values ('dep', r.id);
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto) values (a, 'chat', r.id, 'Hola departamento');
end $$;
select pg_temp.como('a8');
do $$ begin
  if exists (select 1 from public.conta_crm_comentario where objeto_id = pg_temp.ref('dep')) then raise exception 'PRUEBA CRM20 · 1g: a8 lee el chat de un departamento ajeno.'; end if;
  begin
    insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto) values ('c01a0000-0000-4000-8000-00000000000a', 'chat', pg_temp.ref('dep'), 'Me cuelo');
    raise exception 'PRUEBA CRM20 · 1h: a8 escribe en un chat ajeno.';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 2 · Directo.
select pg_temp.como('a6');
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v uuid; v2 uuid;
begin
  v := public.conta_crm_chat_directo(a, 'c01a0000-0000-4000-8000-0000000000a7');
  v2 := public.conta_crm_chat_directo(a, 'c01a0000-0000-4000-8000-0000000000a7');
  if v <> v2 then raise exception 'PRUEBA CRM20 · 2a: dos directos para la misma pareja.'; end if;
  insert into crm20 values ('dir', v);
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto) values (a, 'chat', v, '¿Me pasas el certificado?');
  if pg_temp.avisos('a7', v) <> 1 then raise exception 'PRUEBA CRM20 · 2b: a7 tiene % avisos del directo (esperaba 1).', pg_temp.avisos('a7', v); end if;
  begin
    perform public.conta_crm_chat_directo(a, 'c01b0000-0000-4000-8000-0000000000b1');
    raise exception 'PRUEBA CRM20 · 2c: directo con alguien de otra cuenta.';
  exception when invalid_parameter_value then null;
  end;
end $$;
select pg_temp.como('a7');
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r record;
begin
  select * into r from public.conta_crm_chats(a) c where c.id = pg_temp.ref('dir');
  if r.sin_leer <> 1 or r.otro_id <> 'c01a0000-0000-4000-8000-0000000000a6' then
    raise exception 'PRUEBA CRM20 · 2d: a7 ve el directo con % sin leer y otro %.', r.sin_leer, r.otro_id;
  end if;
  perform public.conta_crm_marcar_leido('chat', pg_temp.ref('dir'));
  if (select c.sin_leer from public.conta_crm_chats(a) c where c.id = pg_temp.ref('dir')) <> 0 then raise exception 'PRUEBA CRM20 · 2e: marcar leído no baja la cifra.'; end if;
  perform public.conta_crm_chat_pref(pg_temp.ref('dir'), true, true);
end $$;
select pg_temp.como('a6');
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto) values (a, 'chat', pg_temp.ref('dir'), 'Otro');
  if pg_temp.avisos('a7', pg_temp.ref('dir')) <> 1 then raise exception 'PRUEBA CRM20 · 2f: silenciado y aun así le avisa.'; end if;
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto, menciones)
  values (a, 'chat', pg_temp.ref('dir'), '@a7 urgente', array['c01a0000-0000-4000-8000-0000000000a7'::uuid]);
  if pg_temp.avisos('a7', pg_temp.ref('dir')) <> 2 then raise exception 'PRUEBA CRM20 · 2g: mencionado y silenciado, sin aviso.'; end if;
end $$;
select pg_temp.como('a1');
do $$ begin
  if exists (select 1 from public.conta_crm_comentario where objeto_id = pg_temp.ref('dir'))
     or exists (select 1 from public.conta_crm_chat where id = pg_temp.ref('dir')) then
    raise exception 'PRUEBA CRM20 · 2h: el administrador lee un directo de otros.';
  end if;
  if exists (select 1 from public.conta_crm_chat_buscar('c01a0000-0000-4000-8000-00000000000a', 'certificado')) then
    raise exception 'PRUEBA CRM20 · 2i: el buscador del administrador encuentra un directo de otros.';
  end if;
end $$;

-- 3 · Grupo.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v uuid; t text;
begin
  v := public.conta_crm_chat_crear(a, jsonb_build_object('nombre', 'Renta CRM20', 'gente', jsonb_build_array('c01a0000-0000-4000-8000-0000000000a7'),
                                                         'tarea_id', pg_temp.ref('t7')));
  insert into crm20 values ('grupo', v);
  if not exists (select 1 from public.conta_crm_comentario where objeto_id = v and tipo = 'sistema' and texto like '%creó el grupo «Renta CRM20»%') then
    raise exception 'PRUEBA CRM20 · 3a: sin línea de sistema al crear el grupo.';
  end if;
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto, menciones)
  values (a, 'chat', v, 'Mira esto @a8', array['c01a0000-0000-4000-8000-0000000000a8'::uuid]);
  if pg_temp.avisos('a8', v) <> 0 then raise exception 'PRUEBA CRM20 · 3b: avisa a un mencionado que no está en el grupo.'; end if;
  if (select jsonb_array_length(public.conta_crm_chat_espacio(v) -> 'tareas')) <> 1 then
    raise exception 'PRUEBA CRM20 · 3c: el espacio del grupo no trae su tarea: %.', public.conta_crm_chat_espacio(v);
  end if;
end $$;
select pg_temp.como('a7');
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; t text;
begin
  if not exists (select 1 from public.conta_crm_chat_buscar(a, 'mira esto') b where b.chat_id = pg_temp.ref('grupo')) then
    raise exception 'PRUEBA CRM20 · 3d: a7 no encuentra el mensaje del grupo.';
  end if;
  begin
    perform public.conta_crm_chat_cambiar(pg_temp.ref('grupo'), '{"nombre": "Mío"}');
    raise exception 'PRUEBA CRM20 · 3e: a7 cambia un grupo que no administra.';
  exception when insufficient_privilege then null;
  end;
  t := public.conta_crm_chat_salir(pg_temp.ref('grupo'));
  if exists (select 1 from public.conta_crm_chats(a) c where c.id = pg_temp.ref('grupo')) then raise exception 'PRUEBA CRM20 · 3f: tras salir sigue viéndolo.'; end if;
end $$;
select pg_temp.como('a1');
do $$
declare t text;
begin
  t := public.conta_crm_chat_cambiar(pg_temp.ref('grupo'), jsonb_build_object('anadir', jsonb_build_array('c01a0000-0000-4000-8000-0000000000a8'), 'nombre', 'Renta 2026 CRM20'));
  if t not like '%añadió a%' then raise exception 'PRUEBA CRM20 · 3g: cambiar dice «%».', t; end if;
  t := public.conta_crm_chat_cambiar(pg_temp.ref('grupo'), jsonb_build_object('quitar', jsonb_build_array('c01a0000-0000-4000-8000-0000000000a8')));
  if t not like 'Quitó a%' then raise exception 'PRUEBA CRM20 · 3h: quitar dice «%».', t; end if;
  begin
    perform public.conta_crm_chat_crear('c01a0000-0000-4000-8000-00000000000a', '{"nombre": " "}');
    raise exception 'PRUEBA CRM20 · 3i: un grupo sin nombre.';
  exception when invalid_parameter_value then null;
  end;
end $$;

-- 4 · Lo de antes sigue: un comentario en una tarea avisa a su responsable (uno más de los que ya tuviera).
create temporary table crm20_n on commit drop as select pg_temp.avisos('a7', pg_temp.ref('t7')) n;
do $$ begin
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto) values ('c01a0000-0000-4000-8000-00000000000a', 'tarea', pg_temp.ref('t7'), 'Revisa esto');
  if pg_temp.avisos('a7', pg_temp.ref('t7')) <> (select n from crm20_n) + 1 then raise exception 'PRUEBA CRM20 · 4a: el comentario de tarea ya no avisa al responsable.'; end if;
  if public._conta_crm_cuenta_de('tarea', pg_temp.ref('t7')) <> 'c01a0000-0000-4000-8000-00000000000a' then raise exception 'PRUEBA CRM20 · 4b: la cuenta de una tarea.'; end if;
end $$;

-- 5 · La otra cuenta y el anónimo.
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$ begin
  if exists (select 1 from public.conta_crm_chat where account_id = 'c01a0000-0000-4000-8000-00000000000a') then raise exception 'PRUEBA CRM20 · 5a: la otra cuenta ve chats.'; end if;
  begin
    perform public.conta_crm_chat_preparar('c01a0000-0000-4000-8000-00000000000a');
    raise exception 'PRUEBA CRM20 · 5b: la otra cuenta prepara chats ajenos.';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.conta_crm_chat (account_id, tipo, nombre) values ('c01b0000-0000-4000-8000-00000000000b', 'grupo', 'A mano');
    raise exception 'PRUEBA CRM20 · 5c: se escribe un chat a mano.';
  exception when insufficient_privilege then null;
  end;
  if has_table_privilege('anon', 'public.conta_crm_chat', 'select') then raise exception 'PRUEBA CRM20 · 5d: el anónimo lee los chats.'; end if;
  if has_function_privilege('authenticated', 'public._conta_crm_chat_linea(uuid,uuid,text)', 'execute') then raise exception 'PRUEBA CRM20 · 5e: cualquiera escribe líneas de sistema.'; end if;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;

rollback;

-- supabase/staging/sql/20261214_crm22_chat3_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM22 (20261214T1745_crm22_chat3 y 20261214T1746_crm22_chat3_comun),
-- que el ensayo pone delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo que cambia o añade:
-- public.conta_crm_aviso (el disparador conta_crm_aviso_al_movil y public._conta_crm_aviso_al_movil()) y lo nuevo:
-- public.conta_crm_chat_resumen, public.conta_crm_push_ajuste, public.conta_crm_push_suscripcion,
-- public.conta_crm_push_cola, public._conta_crm_chat_resumen_tope(),
-- public.conta_crm_chat_resumen_material(uuid,text,uuid,uuid,timestamptz),
-- public.conta_crm_chat_resumen_guardar(uuid,text,uuid,uuid,jsonb,integer,text,integer,integer),
-- public.conta_crm_chat_resumen_ultimo(uuid,text,uuid,uuid), public.conta_crm_push_clave(),
-- public._conta_crm_push_guardar_claves(text,text), public._conta_crm_push_claves(),
-- public.conta_crm_push_suscribir(uuid,text,text,text,text), public.conta_crm_push_quitar(text),
-- public._conta_crm_push_despertar(), public._conta_crm_push_encolar(uuid,uuid,text,text,text,uuid),
-- public.conta_crm_push_probar(uuid), public.conta_crm_push_reclamar(integer),
-- public.conta_crm_push_resultado(bigint,integer,text,text[],text[]) y public.conta_crm_push_minuto().
--
-- Cuenta A de la semilla C01 (a1 administrador, a6, a7 y a8 sin más) y la B (b1). a1 crea un grupo con a6 y a7.
--   1 · Avisos al móvil: solo a quien tiene un dispositivo encendido (a6 sí, a7 no), con el enlace a su chat.
--   2 · Material del resumen: lo reciente, el hilo y lo pendiente; a8 (fuera del grupo) no lee nada.
--   3 · Guardar y leer el resumen: solo lo ve quien lo pidió. El tope del día para.
--   4 · La cola: se reclama una vez, con sus dispositivos; un dispositivo caducado se quita solo.
--   5 · Nadie escribe a mano en las tablas; lo de la función no lo llama cualquiera; la otra cuenta no ve nada.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM22: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_push_reclamar(integer)') is null then raise exception 'PRUEBA CRM22 · 0: falta la 1745 delante.'; end if;
  if not exists (select 1 from pg_trigger where tgname = 'conta_crm_aviso_al_movil') then raise exception 'PRUEBA CRM22 · 0: falta la 1746 delante.'; end if;
end $$;

create temporary table crm22 (k text primary key, ref uuid) on commit drop;
grant all on crm22 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  update public.user_profiles set active = true where account_id = a
     and user_id in ('c01a0000-0000-4000-8000-0000000000a1', 'c01a0000-0000-4000-8000-0000000000a6',
                     'c01a0000-0000-4000-8000-0000000000a7', 'c01a0000-0000-4000-8000-0000000000a8');
end $$;

create or replace function pg_temp.como(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000' || p_user, 'role', 'authenticated')::text, true)
$$;
grant execute on function pg_temp.como(text) to authenticated;
create or replace function pg_temp.ref(p_k text) returns uuid language sql as $$ select ref from crm22 where k = p_k $$;
grant execute on function pg_temp.ref(text) to authenticated;
create or replace function pg_temp.cola(p_user text) returns int language sql security definer as $$
  select count(*)::int from public.conta_crm_push_cola where user_id = ('c01a0000-0000-4000-8000-0000000000' || p_user)::uuid
$$;
grant execute on function pg_temp.cola(text) to authenticated;
create or replace function pg_temp.url(p_user text) returns text language sql security definer as $$
  select max(url) from public.conta_crm_push_cola where user_id = ('c01a0000-0000-4000-8000-0000000000' || p_user)::uuid
$$;
grant execute on function pg_temp.url(text) to authenticated;
create or replace function pg_temp.reclamar() returns setof jsonb language sql security definer as $$
  select to_jsonb(r) from public.conta_crm_push_reclamar(100) r
$$;
grant execute on function pg_temp.reclamar() to authenticated;
create or replace function pg_temp.resultado(p_id bigint, p_caducado text) returns void language sql security definer as $$
  select public.conta_crm_push_resultado(p_id, 0, 'caducado', array[p_caducado], '{}')
$$;
grant execute on function pg_temp.resultado(bigint, text) to authenticated;
create or replace function pg_temp.llenar_tope() returns void language sql security definer as $$
  insert into public.conta_crm_chat_resumen (account_id, chat_id, modo, pedido_por, resultado)
  select 'c01a0000-0000-4000-8000-00000000000a', (select ref from crm22 where k = 'grupo'), 'semana', 'c01a0000-0000-4000-8000-0000000000a1', '{}'::jsonb
    from generate_series(1, public._conta_crm_chat_resumen_tope())
$$;
grant execute on function pg_temp.llenar_tope() to authenticated;

set local role authenticated;

-- 1 · Avisos al móvil.
select pg_temp.como('a6');
do $$ begin
  if public.conta_crm_push_suscribir('c01a0000-0000-4000-8000-00000000000a', 'https://push.example.invalid/crm22-a6', 'clave-p256dh', 'clave-auth', 'prueba')
     not like 'Avisos encendidos en este dispositivo.%' then raise exception 'PRUEBA CRM22 · 1a: encender los avisos.'; end if;
  if (select count(*) from public.conta_crm_push_suscripcion) <> 1 then raise exception 'PRUEBA CRM22 · 1b: a6 no ve su dispositivo.'; end if;
end $$;
select pg_temp.como('a1');
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v uuid; r uuid;
begin
  v := public.conta_crm_chat_crear(a, jsonb_build_object('nombre', 'Cierre CRM22',
         'gente', jsonb_build_array('c01a0000-0000-4000-8000-0000000000a6', 'c01a0000-0000-4000-8000-0000000000a7')));
  insert into crm22 values ('grupo', v);
  if (select count(*) from public.conta_crm_push_suscripcion) <> 0 then raise exception 'PRUEBA CRM22 · 1c: a1 ve el dispositivo de a6.'; end if;
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto, menciones)
  values (a, 'chat', v, '@a6 @a7 ¿Quién presenta el 303 de diciembre?',
          array['c01a0000-0000-4000-8000-0000000000a6', 'c01a0000-0000-4000-8000-0000000000a7']::uuid[]) returning id into r;
  insert into crm22 values ('raiz', r);
  if pg_temp.cola('a6') <> 1 then raise exception 'PRUEBA CRM22 · 1d: la mención no sale al móvil de a6 (%).', pg_temp.cola('a6'); end if;
  if pg_temp.cola('a7') <> 0 then raise exception 'PRUEBA CRM22 · 1e: sale al móvil de a7, que no lo tiene encendido.'; end if;
  if pg_temp.url('a6') <> '/conta/crm/chat?chat=' || v then raise exception 'PRUEBA CRM22 · 1f: el enlace no lleva al chat (%).', pg_temp.url('a6'); end if;
end $$;

-- 2 · Material del resumen.
select pg_temp.como('a7');
do $$ declare m jsonb; begin
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto, respuesta_a, datos)
  values ('c01a0000-0000-4000-8000-00000000000a', 'chat', pg_temp.ref('grupo'), 'Lo presento yo el viernes', pg_temp.ref('raiz'), '{"en_hilo": true}');
  m := public.conta_crm_chat_resumen_material('c01a0000-0000-4000-8000-00000000000a', 'reciente', pg_temp.ref('grupo'));
  if jsonb_array_length(m -> 'mensajes') <> 2 then raise exception 'PRUEBA CRM22 · 2a: lo reciente no trae los 2 mensajes (%).', m -> 'mensajes'; end if;
  m := public.conta_crm_chat_resumen_material('c01a0000-0000-4000-8000-00000000000a', 'hilo', null, pg_temp.ref('raiz'));
  if jsonb_array_length(m -> 'mensajes') <> 2 or (m ->> 'chat_id')::uuid <> pg_temp.ref('grupo') then raise exception 'PRUEBA CRM22 · 2b: el hilo.'; end if;
  if pg_temp.cola('a6') <> 1 then raise exception 'PRUEBA CRM22 · 2c: una respuesta en un hilo donde a6 no está le llega al móvil.'; end if;
end $$;
select pg_temp.como('a6');
do $$ declare m jsonb; begin
  m := public.conta_crm_chat_resumen_material('c01a0000-0000-4000-8000-00000000000a', 'pendiente');
  if not exists (select 1 from jsonb_array_elements(m -> 'mensajes') x where (x ->> 'me_mencionan')::boolean) then
    raise exception 'PRUEBA CRM22 · 2d: lo pendiente de a6 no trae su mención (%).', m;
  end if;
end $$;
select pg_temp.como('a8');
do $$ begin
  perform public.conta_crm_chat_resumen_material('c01a0000-0000-4000-8000-00000000000a', 'semana', pg_temp.ref('grupo'));
  raise exception 'PRUEBA CRM22 · 2e: a8 resume un grupo donde no está.';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  perform public.conta_crm_chat_resumen_material('c01a0000-0000-4000-8000-00000000000a', 'hilo', null, pg_temp.ref('raiz'));
  raise exception 'PRUEBA CRM22 · 2f: a8 resume un hilo de un grupo donde no está.';
exception when insufficient_privilege then null;
end $$;

-- 3 · Guardar y leer el resumen; el tope.
select pg_temp.como('a7');
do $$ begin
  perform public.conta_crm_chat_resumen_guardar('c01a0000-0000-4000-8000-00000000000a', 'semana', pg_temp.ref('grupo'), null,
    '{"resumen": "Se decide quién presenta el 303.", "pendientes": []}', 2, 'prueba', 10, 5);
  if public.conta_crm_chat_resumen_ultimo('c01a0000-0000-4000-8000-00000000000a', 'semana', pg_temp.ref('grupo')) -> 'resultado' ->> 'resumen'
     <> 'Se decide quién presenta el 303.' then raise exception 'PRUEBA CRM22 · 3a: leer el resumen.'; end if;
end $$;
select pg_temp.como('a6');
do $$ begin
  if public.conta_crm_chat_resumen_ultimo('c01a0000-0000-4000-8000-00000000000a', 'semana', pg_temp.ref('grupo')) is not null
     or exists (select 1 from public.conta_crm_chat_resumen) then raise exception 'PRUEBA CRM22 · 3b: a6 ve el resumen de a7.'; end if;
  perform pg_temp.llenar_tope();
  begin
    perform public.conta_crm_chat_resumen_material('c01a0000-0000-4000-8000-00000000000a', 'semana', pg_temp.ref('grupo'));
    raise exception 'PRUEBA CRM22 · 3c: el tope del día no para.';
  exception when program_limit_exceeded then null;
  end;
end $$;

-- 4 · La cola.
do $$ declare r jsonb; n int := 0; begin
  for r in select * from pg_temp.reclamar() loop
    n := n + 1;
    if jsonb_array_length(r -> 'dispositivos') <> 1 then raise exception 'PRUEBA CRM22 · 4a: sin su dispositivo (%).', r; end if;
    perform pg_temp.resultado((r ->> 'id')::bigint, 'https://push.example.invalid/crm22-a6');
  end loop;
  if n <> 1 then raise exception 'PRUEBA CRM22 · 4b: se reclaman % avisos, y era 1.', n; end if;
  if exists (select 1 from pg_temp.reclamar()) then raise exception 'PRUEBA CRM22 · 4c: se reclama dos veces.'; end if;
  if exists (select 1 from public.conta_crm_push_suscripcion) then raise exception 'PRUEBA CRM22 · 4d: el dispositivo caducado sigue.'; end if;
  begin
    perform public.conta_crm_push_probar('c01a0000-0000-4000-8000-00000000000a');
    raise exception 'PRUEBA CRM22 · 4e: se prueba sin dispositivos.';
  exception when invalid_parameter_value then null;
  end;
end $$;

-- 5 · A mano no; la función no la llama cualquiera; la otra cuenta no.
do $$ begin
  begin
    insert into public.conta_crm_push_suscripcion (user_id, account_id, endpoint, p256dh, auth)
    values ('c01a0000-0000-4000-8000-0000000000a6', 'c01a0000-0000-4000-8000-00000000000a', 'https://x.invalid/y', 'a', 'b');
    raise exception 'PRUEBA CRM22 · 5a: se suscribe a mano.';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.conta_crm_chat_resumen (account_id, modo, pedido_por, resultado)
    values ('c01a0000-0000-4000-8000-00000000000a', 'semana', 'c01a0000-0000-4000-8000-0000000000a6', '{}');
    raise exception 'PRUEBA CRM22 · 5b: se guarda un resumen a mano.';
  exception when insufficient_privilege then null;
  end;
  if has_function_privilege('authenticated', 'public.conta_crm_push_reclamar(integer)', 'execute') then raise exception 'PRUEBA CRM22 · 5c: cualquiera reclama la cola.'; end if;
  if has_function_privilege('authenticated', 'public._conta_crm_push_claves()', 'execute') then raise exception 'PRUEBA CRM22 · 5d: cualquiera lee la clave privada.'; end if;
  if has_function_privilege('authenticated', 'public._conta_crm_push_encolar(uuid,uuid,text,text,text,uuid)', 'execute') then raise exception 'PRUEBA CRM22 · 5e: cualquiera manda avisos al móvil.'; end if;
  if has_function_privilege('authenticated', 'public._conta_crm_push_guardar_claves(text,text)', 'execute') then raise exception 'PRUEBA CRM22 · 5f: cualquiera cambia las claves.'; end if;
  if has_table_privilege('authenticated', 'public.conta_crm_push_cola', 'select') then raise exception 'PRUEBA CRM22 · 5g: se lee la cola del móvil.'; end if;
  if has_table_privilege('anon', 'public.conta_crm_chat_resumen', 'select') then raise exception 'PRUEBA CRM22 · 5h: el anónimo lee los resúmenes.'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$ begin
  perform public.conta_crm_chat_resumen_material('c01a0000-0000-4000-8000-00000000000a', 'pendiente');
  raise exception 'PRUEBA CRM22 · 5i: la otra cuenta lee lo pendiente.';
exception when insufficient_privilege then null;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;

rollback;

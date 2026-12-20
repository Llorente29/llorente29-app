-- supabase/staging/sql/20261220_tauto_respuesta_destino_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la 0205 y la 0206 (20261220T0205_tauto_respuesta_destino y 20261220T0206_tauto_mandar_correo_una_vara): a quién sale una
-- respuesta por correo a una ficha, con una sola vara. Todo en una transacción con ROLLBACK: staging no cambia.
-- Nombra lo nuevo y lo que cambia: public._conta_crm_correo_respuesta(uuid), public._conta_crm_mandar_correo(uuid,text,text),
-- public.conta_crm_respuesta_destino(uuid), public.conta_crm_mensaje_salida(uuid) y
-- public.conta_crm_contestar_correo(uuid,text,uuid).
--
-- Una cuenta y tres personas inventadas (T11: correos @example.org / @despacho.example.com, ids de ejemplo): c1 (administradora)
-- y c2 (empleada), cada una con su Gmail personal conectado, de la cuenta, c3 de otra cuenta. Nada sale: el envío solo deja la fila en la
-- cola, y la transacción se revierte. Por sus CAMINOS:
--   1. Una ficha de c2 (empleada) con DOS conversaciones de correo: A, la del mensaje de origen, de c2; B, más reciente,
--      de otro contacto y de c1, que c2 no ve con su RLS. Lo que dice conta_crm_respuesta_destino (B, su contacto,
--      «Re: …» y en el hilo) es exactamente lo que deja el envío, y conta_crm_mensaje_salida lo repite. A c2 le dice
--      además que no puede escribir en B (la lleva c1), y el envío de c2 lo para el reparto con ese motivo.
--   2. Empate de horas entre A y B: el destino y el envío eligen la misma (por id), y es siempre la misma.
--   3. Sin conversación: el correo de la ficha, sin hilo. Con un correo que no es una dirección: sin destino, y el envío
--      lo dice («no tiene correo»).
--   1c. La carrera: conta_crm_contestar_correo con la conversación confirmada A, cuando ya sale por B, no envía y lo
--      dice; con B, sale por B.
--   4. Permisos: c3 (otra cuenta) no ve el destino, ni lo que mandó c1, ni puede contestar; c2 no ve el «Enviado a» de lo que mandó c1;
--      anon no puede llamar a ninguna, nadie fuera de service_role a la interna.
--   5. El respaldo está guardado, y la vuelta atrás deja _conta_crm_mandar_correo byte a byte como estaba.

begin;
set local statement_timeout = '60s';
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA TAUTO: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_respuesta_destino(uuid)') is null then raise exception 'PRUEBA TAUTO · 0: falta la 0205 delante.'; end if;
  if not exists (select 1 from public.funcion_respaldo where migracion = '20261220T0206_tauto_mandar_correo_una_vara') then
    raise exception 'PRUEBA TAUTO · 0: falta la 0206 delante.';
  end if;
end $$;

insert into public.accounts (id, name, slug) values ('cf000000-0000-4000-8000-00000000ea01', 'Cuenta de prueba TAUTO', 'prueba-tauto'),
                                                    ('cf000000-0000-4000-8000-00000000ea02', 'Otra cuenta de prueba TAUTO', 'prueba-tauto-otra');
insert into auth.users (id, email) values ('cf000000-0000-4000-8000-00000000ec01', 'asesora.tauto@despacho.example.com'),
                                         ('cf000000-0000-4000-8000-00000000ec02', 'otra.tauto@despacho.example.com'),
                                         ('cf000000-0000-4000-8000-00000000ec03', 'ajena.tauto@despacho.example.com');
insert into public.user_profiles (user_id, account_id, role, active) values
  ('cf000000-0000-4000-8000-00000000ec01', 'cf000000-0000-4000-8000-00000000ea01', 'admin', true),
  ('cf000000-0000-4000-8000-00000000ec02', 'cf000000-0000-4000-8000-00000000ea01', 'worker', true),
  ('cf000000-0000-4000-8000-00000000ec03', 'cf000000-0000-4000-8000-00000000ea02', 'admin', true);
create temp table _p (clave text primary key, id uuid) on commit drop;
grant all on _p to authenticated;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.conta_crm_crear_objeto('cf000000-0000-4000-8000-00000000ea01', 'prospecto', 'Prospecto', 'Prospectos');
insert into _p values
  ('ficha', public.conta_crm_crear_registro('cf000000-0000-4000-8000-00000000ea01', 'prospecto',
     '{"titulo": "Cliente Inventado TAUTO", "correo": "ficha.tauto@example.org", "responsable_id": "cf000000-0000-4000-8000-00000000ec02"}', 'prueba')),
  ('sola', public.conta_crm_crear_registro('cf000000-0000-4000-8000-00000000ea01', 'prospecto',
     '{"titulo": "Cliente Sin Conversación TAUTO", "correo": " Sola.Tauto@Example.org "}', 'prueba')),
  ('mala', public.conta_crm_crear_registro('cf000000-0000-4000-8000-00000000ea01', 'prospecto',
     '{"titulo": "Cliente Sin Dirección TAUTO", "correo": "no-es-un-correo"}', 'prueba'));

-- Los Gmail personales de c1 y c2, conectado (sin permiso de verdad: nada sale de la cola).
with x as (insert into public.conta_crm_canal_buzon (account_id, user_id, correo, estado, conectado_at)
values ('cf000000-0000-4000-8000-00000000ea01', 'cf000000-0000-4000-8000-00000000ec02', 'otra.tauto@despacho.example.com', 'conectada', now())
returning id) insert into _p select 'buzon', id from x;
insert into public.conta_crm_canal_buzon (account_id, user_id, correo, estado, conectado_at)
values ('cf000000-0000-4000-8000-00000000ea01', 'cf000000-0000-4000-8000-00000000ec01', 'asesora.tauto@despacho.example.com', 'conectada', now());
-- A: la conversación del mensaje de origen (más vieja), de c2; B: otro contacto de la misma ficha, más reciente, de c1
-- (con el reparto, c2 no la ve con su RLS: es el caso en que la confirmación de antes decía A y salía a B).
with x as (insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, registro_id, responsable, estado, ultima_entrada_at)
values ('cf000000-0000-4000-8000-00000000ea01', 'correo', 'a.tauto@example.org', (select id from _p where clave = 'ficha'),
        'cf000000-0000-4000-8000-00000000ec02', 'sin_contestar', now() - interval '2 days')
returning id) insert into _p select 'conv_a', id from x;
with x as (insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, registro_id, responsable, estado, ultima_entrada_at)
values ('cf000000-0000-4000-8000-00000000ea01', 'correo', 'b.tauto@example.org', (select id from _p where clave = 'ficha'),
        'cf000000-0000-4000-8000-00000000ec01', 'sin_contestar', now() - interval '1 hour')
returning id) insert into _p select 'conv_b', id from x;
insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, tipo, texto, asunto, buzon_id, proveedor_id, estado, momento_at)
values ('cf000000-0000-4000-8000-00000000ea01', (select id from _p where clave = 'conv_a'), 'entrada', 'correo', 'Hola (A)', 'Consulta A',
        (select id from _p where clave = 'buzon'), '<a.tauto@example.org>', 'recibido', now() - interval '2 days'),
       ('cf000000-0000-4000-8000-00000000ea01', (select id from _p where clave = 'conv_b'), 'entrada', 'correo', 'Hola (B)', 'Consulta B',
        (select id from _p where clave = 'buzon'), '<b.tauto@example.org>', 'recibido', now() - interval '1 hour'),
       -- Uno más nuevo en B sin buzón (una nota apuntada a mano): no cuenta para el hilo, como en el envío.
       ('cf000000-0000-4000-8000-00000000ea01', (select id from _p where clave = 'conv_b'), 'entrada', 'correo', 'Apunte', 'Apunte sin buzón',
        null, null, 'recibido', now() - interval '1 minute');

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-00000000ec02', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', '', true);

-- 1 · El destino que se enseña es el del envío, y el «Enviado a» lo repite.
-- 1a · c2 (empleada): ve la ficha y solo su conversación (A), pero el destino es B, y dice que no puede escribir en ella:
--      el envío lo para el disparador de la cola con ese mismo motivo.
do $$
declare d record; n int; ok boolean := false;
begin
  select count(*) into n from public.conta_crm_canal_conversacion where registro_id = (select id from _p where clave = 'ficha');
  if n <> 1 then raise exception 'PRUEBA TAUTO · 1a: con su RLS, c2 debía ver 1 de las 2 conversaciones (la suya) y ve %.', n; end if;
  select * into d from public.conta_crm_respuesta_destino((select id from _p where clave = 'ficha'));
  if d.conversacion_id is distinct from (select id from _p where clave = 'conv_b') or d.contacto <> 'b.tauto@example.org' or d.puedes then
    raise exception 'PRUEBA TAUTO · 1a: el destino de c2 no es B, o dice que puede escribir en ella: %', row_to_json(d);
  end if;
  begin
    perform public.conta_crm_mandar_mensaje((select id from _p where clave = 'ficha'), 'correo', null, 'No debe salir');
  exception when insufficient_privilege then ok := sqlerrm like '%otra persona%'; end;
  if not ok then raise exception 'PRUEBA TAUTO · 1a: el envío de c2 a B no lo paró el reparto, y la confirmación dijo que no podía.'; end if;
  raise notice 'PRUEBA TAUTO · 1a: bien (c2 ve A, el destino es B y no puede escribir en ella).';
end $$;
-- 1b · c1 (administradora, lo ve todo): el destino es B y el envío sale a B, como se enseñó.
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-00000000ec01', 'role', 'authenticated')::text, true);
do $$
declare d record; m record; s record; v_id uuid;
begin
  select * into d from public.conta_crm_respuesta_destino((select id from _p where clave = 'ficha'));
  if d.conversacion_id is distinct from (select id from _p where clave = 'conv_b') or d.contacto <> 'b.tauto@example.org'
     or d.asunto <> 'Re: Consulta B' or d.en_hilo is not true or d.puedes is not true then
    raise exception 'PRUEBA TAUTO · 1b: el destino no es B: %', row_to_json(d);
  end if;
  v_id := public.conta_crm_mandar_mensaje((select id from _p where clave = 'ficha'), 'correo', null, 'Respuesta de prueba');
  reset role;
  select m2.conversacion_id, m2.asunto, m2.en_respuesta_a, m2.buzon_id into m from public.conta_crm_canal_mensaje m2 where m2.id = v_id;
  set local role authenticated;
  if m.conversacion_id is distinct from d.conversacion_id or m.asunto is distinct from d.asunto
     or (m.en_respuesta_a is not null) is distinct from d.en_hilo or m.en_respuesta_a <> '<b.tauto@example.org>' then
    raise exception 'PRUEBA TAUTO · 1b: el envío no salió a lo que se enseñó: % frente a %', row_to_json(m), row_to_json(d);
  end if;
  select * into s from public.conta_crm_mensaje_salida(v_id);
  if s.contacto <> d.contacto or s.asunto <> d.asunto or s.en_hilo is distinct from d.en_hilo then
    raise exception 'PRUEBA TAUTO · 1b: el «Enviado a» no dice lo que salió: %', row_to_json(s);
  end if;
  insert into _p values ('enviado', v_id);
  raise notice 'PRUEBA TAUTO · 1b: bien (a %, «%», en el hilo).', s.contacto, s.asunto;
end $$;

-- 1c · La carrera: contestar diciendo la conversación confirmada. Si ya no es esa (A), no envía y lo dice; si es (B), sale.
do $$
declare ok boolean := false; v_id uuid; v_conv uuid; antes int; despues int;
begin
  reset role; select count(*) into antes from public.conta_crm_canal_mensaje where direccion = 'salida'; set local role authenticated;
  begin
    perform public.conta_crm_contestar_correo((select id from _p where clave = 'ficha'), 'No debe salir', (select id from _p where clave = 'conv_a'));
  exception when others then ok := sqlerrm like '%ha cambiado (ahora sería a b.tauto@example.org)%'; end;
  reset role; select count(*) into despues from public.conta_crm_canal_mensaje where direccion = 'salida'; set local role authenticated;
  if not ok or despues <> antes then raise exception 'PRUEBA TAUTO · 1c: con otra conversación confirmada, envió (%→%) o no lo dijo.', antes, despues; end if;
  v_id := public.conta_crm_contestar_correo((select id from _p where clave = 'ficha'), 'Sale por B', (select id from _p where clave = 'conv_b'));
  reset role; select conversacion_id into v_conv from public.conta_crm_canal_mensaje where id = v_id; set local role authenticated;
  if v_conv is distinct from (select id from _p where clave = 'conv_b') then raise exception 'PRUEBA TAUTO · 1c: no salió por B.'; end if;
  raise notice 'PRUEBA TAUTO · 1c: bien (con A confirmada no sale; con B, sale por B).';
end $$;

-- 2 · Empate de horas: el destino y el envío eligen la misma, siempre.
reset role;
update public.conta_crm_canal_conversacion set ultima_entrada_at = timestamptz '2026-12-01 10:00+01', ultima_salida_at = null
 where id in (select id from _p where clave in ('conv_a', 'conv_b'));
set local role authenticated;
do $$
declare d1 record; d2 record; v_id uuid; v_conv uuid; esperada uuid;
begin
  select greatest(a.id, b.id) into esperada from (select id from _p where clave = 'conv_a') a, (select id from _p where clave = 'conv_b') b;
  select * into d1 from public.conta_crm_respuesta_destino((select id from _p where clave = 'ficha'));
  select * into d2 from public.conta_crm_respuesta_destino((select id from _p where clave = 'ficha'));
  if d1.conversacion_id is distinct from esperada or d2.conversacion_id is distinct from esperada then
    raise exception 'PRUEBA TAUTO · 2: con empate no gana la de id mayor: % y %', d1.conversacion_id, d2.conversacion_id;
  end if;
  v_id := public.conta_crm_mandar_mensaje((select id from _p where clave = 'ficha'), 'correo', null, 'Otra respuesta de prueba');
  reset role;
  select conversacion_id into v_conv from public.conta_crm_canal_mensaje where id = v_id;
  set local role authenticated;
  if v_conv is distinct from esperada then raise exception 'PRUEBA TAUTO · 2: con empate, el envío salió por otra.'; end if;
  raise notice 'PRUEBA TAUTO · 2: bien.';
end $$;

-- 3 · Sin conversación, el correo de la ficha; sin dirección, nada (y el envío lo dice).
do $$
declare d record; ok boolean := false;
begin
  select * into d from public.conta_crm_respuesta_destino((select id from _p where clave = 'sola'));
  if d.conversacion_id is not null or d.contacto <> 'sola.tauto@example.org' or d.asunto <> '(sin asunto)' or d.en_hilo then
    raise exception 'PRUEBA TAUTO · 3: sin conversación, el destino no es el correo de la ficha: %', row_to_json(d);
  end if;
  select * into d from public.conta_crm_respuesta_destino((select id from _p where clave = 'mala'));
  if d.contacto is not null then raise exception 'PRUEBA TAUTO · 3: dio por buena una dirección que no lo es.'; end if;
  begin
    perform public.conta_crm_mandar_mensaje((select id from _p where clave = 'mala'), 'correo', null, 'No debe salir');
  exception when others then ok := sqlerrm like '%no tiene correo%'; end;
  if not ok then raise exception 'PRUEBA TAUTO · 3: el envío a una ficha sin dirección no lo dijo.'; end if;
  raise notice 'PRUEBA TAUTO · 3: bien.';
end $$;

-- 4 · Permisos.
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-00000000ec03', 'role', 'authenticated')::text, true);
do $$
declare ok boolean := false; ok2 boolean := false;
begin
  begin perform * from public.conta_crm_respuesta_destino((select id from _p where clave = 'ficha'));
  exception when insufficient_privilege then ok := true; end;
  begin perform * from public.conta_crm_mensaje_salida((select id from _p where clave = 'enviado'));
  exception when insufficient_privilege then ok2 := true; end;
  begin perform public.conta_crm_contestar_correo((select id from _p where clave = 'ficha'), 'No debe salir', (select id from _p where clave = 'conv_b'));
    ok2 := false;
  exception when insufficient_privilege then null; end;
  if not ok or not ok2 then raise exception 'PRUEBA TAUTO · 4: alguien de otra cuenta ve el destino (%) o lo enviado (%).', not ok, not ok2; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-00000000ec02', 'role', 'authenticated')::text, true);
do $$
declare ok boolean := false;
begin
  begin perform * from public.conta_crm_mensaje_salida((select id from _p where clave = 'enviado'));
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'PRUEBA TAUTO · 4: c2 ve el «Enviado a» de lo que mandó c1.'; end if;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.conta_crm_respuesta_destino(uuid)', 'execute')
     or has_function_privilege('anon', 'public.conta_crm_mensaje_salida(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public._conta_crm_correo_respuesta(uuid)', 'execute')
     or has_function_privilege('anon', 'public._conta_crm_correo_respuesta(uuid)', 'execute')
     or has_function_privilege('anon', 'public.conta_crm_contestar_correo(uuid,text,uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.conta_crm_contestar_correo(uuid,text,uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.conta_crm_respuesta_destino(uuid)', 'execute') then
    raise exception 'PRUEBA TAUTO · 4: los permisos de las funciones nuevas no son los que tocan.';
  end if;
  raise notice 'PRUEBA TAUTO · 4: bien.';
end $$;

-- 5 · El respaldo y la vuelta atrás, byte a byte.
do $$ begin
  if not exists (select 1 from public.funcion_respaldo where firma = 'public._conta_crm_mandar_correo(uuid,text,text)'
                                                         and migracion = '20261220T0206_tauto_mandar_correo_una_vara') then
    raise exception 'PRUEBA TAUTO · 5: no se guardó el respaldo de _conta_crm_mandar_correo.';
  end if;
end $$;
create temp table _antes on commit drop as
  select huella from public.funcion_respaldo where firma = 'public._conta_crm_mandar_correo(uuid,text,text)'
                                               and migracion = '20261220T0206_tauto_mandar_correo_una_vara';
\i supabase/vuelta-atras/20261220T0206_tauto_mandar_correo_una_vara.down.sql
\i supabase/vuelta-atras/20261220T0205_tauto_respuesta_destino.down.sql
do $$ begin
  if md5(pg_get_functiondef('public._conta_crm_mandar_correo(uuid,text,text)'::regprocedure)) <> (select huella from _antes)
     or to_regprocedure('public._conta_crm_correo_respuesta(uuid)') is not null
     or to_regprocedure('public.conta_crm_respuesta_destino(uuid)') is not null
     or to_regprocedure('public.conta_crm_mensaje_salida(uuid)') is not null
     or to_regprocedure('public.conta_crm_contestar_correo(uuid,text,uuid)') is not null then
    raise exception 'PRUEBA TAUTO · 5: la vuelta atrás no lo dejó como estaba.';
  end if;
  raise notice 'PRUEBA TAUTO · 5: bien.';
end $$;

rollback;

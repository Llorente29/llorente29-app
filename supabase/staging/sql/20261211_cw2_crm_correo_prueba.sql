-- supabase/staging/sql/20261211_cw2_crm_correo_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CW2 (20261211T0720_cw2_crm_correo): el Gmail de cada persona en
-- el CRM y el aviso de conversación sin contestar. Todo en una transacción con ROLLBACK: staging no cambia.
-- Nombra lo nuevo y lo que cambia: public.conta_crm_canal_buzon, public.conta_crm_canal_correo_apuntar(uuid,jsonb),
-- public.conta_crm_mandar_mensaje(uuid,text,jsonb,text), public.conta_crm_canal_wa_por_enviar(integer),
-- public.conta_crm_canal_correo_por_enviar(integer), public.conta_crm_canal_correo_resultado, public.conta_crm_canal_avisar
-- y public.conta_crm_canal_repasar().
--
-- Una cuenta y dos personas inventadas (T11: correos @example.org / @despacho.example.com, ids de ejemplo). Por sus CAMINOS:
--   1. Se conecta el Gmail de una persona: «conectada», su permiso en el Vault.
--   2. Entra un correo de un contacto con ficha: conversación «sin contestar», el mensaje y su actividad «correo_entrada»;
--      uno de alguien sin ficha no entra. Leído otra vez (o desde otro buzón): no duplica.
--   3. La persona contesta desde la ficha: a la cola del correo (WhatsApp no lo coge), en el hilo (Re:, In-Reply-To),
--      el envío lo coge una sola vez; enviado → «contestada» y «correo_salida». Su copia en Enviados, al leerse, no duplica.
--   4. El aviso: sin contestar más de 2 h → la tarea «Contestar a …» para el responsable, una sola vez; contestado desde
--      Gmail → «contestada» y la tarea, hecha sola.
--   5. Lo que no se puede: quien no tiene su correo conectado, una ficha sin correo; un permiso retirado deja el buzón
--      «reconectar» y sin secreto; un fallo que se repite vuelve a la cola y uno que no, «fallido».
--   6. La vuelta atrás, con datos dentro: el canal queda como lo dejó la CW1.
--
-- Con usuario: las dos personas inventadas de la cuenta de prueba (auth.users + user_profiles) entran con «set local
-- role authenticated» para lo que hace una persona (contestar desde la ficha); lo demás lo hace el servidor.

begin;
set local statement_timeout = '60s';
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CW2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_canal_correo_apuntar(uuid,jsonb)') is null then raise exception 'PRUEBA CW2 · 0: falta la 0720 delante.'; end if;
  if to_regprocedure('public.conta_crm_crear_registro(uuid,text,jsonb,text)') is null then raise exception 'PRUEBA CW2 · 0: falta el núcleo del CRM (CRM01).'; end if;
end $$;

insert into public.accounts (id, name, slug) values ('cf000000-0000-4000-8000-0000000000b1', 'Cuenta de prueba CW2', 'prueba-cw2');
insert into auth.users (id, email) values ('cf000000-0000-4000-8000-0000000000c1', 'asesora.cw2@despacho.example.com'),
                                         ('cf000000-0000-4000-8000-0000000000c2', 'otra.cw2@despacho.example.com');
insert into public.user_profiles (user_id, account_id, role, active) values
  ('cf000000-0000-4000-8000-0000000000c1', 'cf000000-0000-4000-8000-0000000000b1', 'admin', true),
  ('cf000000-0000-4000-8000-0000000000c2', 'cf000000-0000-4000-8000-0000000000b1', 'admin', true);
create temp table _p (clave text primary key, id uuid) on commit drop;
grant all on _p to authenticated;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.conta_crm_crear_objeto('cf000000-0000-4000-8000-0000000000b1', 'prospecto', 'Prospecto', 'Prospectos');
insert into _p values
  ('uno', public.conta_crm_crear_registro('cf000000-0000-4000-8000-0000000000b1', 'prospecto',
     '{"titulo": "Cliente Uno CW2", "correo": "Uno.CW2@example.org"}', 'prueba')),
  ('sin_correo', public.conta_crm_crear_registro('cf000000-0000-4000-8000-0000000000b1', 'prospecto', '{"titulo": "Sin correo CW2"}', 'prueba'));
update public.conta_crm_registro set responsable_id = 'cf000000-0000-4000-8000-0000000000c1' where id = (select id from _p where clave = 'uno');

-- 1 · Conectar el Gmail de la persona c1.
do $$
declare b uuid; s text;
begin
  insert into public.conta_crm_canal_buzon (account_id, user_id) values ('cf000000-0000-4000-8000-0000000000b1', 'cf000000-0000-4000-8000-0000000000c1')
  returning id into b;
  insert into _p values ('buzon', b);
  perform public.conta_crm_canal_buzon_conectado(b, 'Asesora.CW2@despacho.example.com', 'permiso-de-prueba-inventado');
  s := public.conta_crm_canal_buzon_secreto(b);
  if s is distinct from 'permiso-de-prueba-inventado' then raise exception 'PRUEBA CW2 · 1: el permiso no está en el Vault.'; end if;
  if (select estado || ' ' || correo from public.conta_crm_canal_buzon where id = b) <> 'conectada asesora.cw2@despacho.example.com' then
    raise exception 'PRUEBA CW2 · 1: el buzón no quedó conectado.';
  end if;
  raise notice 'PRUEBA CW2 · 1: bien.';
end $$;

-- 2 · Entra un correo (y otro de alguien sin ficha), dos veces.
do $$
declare r jsonb; c record; n int;
  m constant jsonb := jsonb_build_array(
    jsonb_build_object('id', 'cw2-entra-1@example.org', 'gmail_id', 'g1', 'hilo', 'h1', 'direccion', 'entrada', 'de', 'uno.cw2@example.org',
      'para', jsonb_build_array('asesora.cw2@despacho.example.com'), 'asunto', 'Renta 2026', 'texto', 'Os mando la documentación',
      'ts', (now() - interval '3 hours')::text, 'contactos', jsonb_build_array('uno.cw2@example.org'), 'referencias', '<cw2-entra-1@example.org>'),
    jsonb_build_object('id', 'cw2-nadie@example.org', 'gmail_id', 'g2', 'hilo', 'h2', 'direccion', 'entrada', 'de', 'nadie.cw2@example.org',
      'para', jsonb_build_array('asesora.cw2@despacho.example.com'), 'asunto', 'Publicidad', 'texto', 'x',
      'ts', now()::text, 'contactos', jsonb_build_array('nadie.cw2@example.org')));
begin
  r := public.conta_crm_canal_correo_apuntar((select id from _p where clave = 'buzon'), m);
  if r <> '{"apuntados": 1, "repetidos": 0, "sin_ficha": 1}'::jsonb then raise exception 'PRUEBA CW2 · 2: %', r; end if;
  select * into c from public.conta_crm_canal_conversacion where account_id = 'cf000000-0000-4000-8000-0000000000b1' and canal = 'correo';
  if c.estado <> 'sin_contestar' or c.contacto <> 'uno.cw2@example.org' or c.registro_id <> (select id from _p where clave = 'uno')
     or c.responsable <> 'cf000000-0000-4000-8000-0000000000c1' then
    raise exception 'PRUEBA CW2 · 2: conversación mal: %', row_to_json(c);
  end if;
  if (select count(*) from public.conta_crm_actividad where registro_id = c.registro_id and tipo = 'correo_entrada') <> 1 then
    raise exception 'PRUEBA CW2 · 2: sin la actividad correo_entrada.';
  end if;
  r := public.conta_crm_canal_correo_apuntar((select id from _p where clave = 'buzon'), m);
  select count(*) into n from public.conta_crm_canal_mensaje where proveedor_id = 'cw2-entra-1@example.org';
  if n <> 1 or (r->>'repetidos')::int <> 1 then raise exception 'PRUEBA CW2 · 2: el repetido duplicó (%, %).', n, r; end if;
  if exists (select 1 from public.conta_crm_canal_conversacion where contacto = 'nadie.cw2@example.org') then
    raise exception 'PRUEBA CW2 · 2: entró un correo de alguien sin ficha.';
  end if;
  raise notice 'PRUEBA CW2 · 2: bien.';
end $$;

-- 4a · El aviso (antes de contestar): más de 2 h sin contestar → una tarea para su responsable, una sola vez.
do $$
declare n int; n2 int; t record;
begin
  n := public.conta_crm_canal_avisar();
  n2 := public.conta_crm_canal_avisar();
  if n <> 1 or n2 <> 0 then raise exception 'PRUEBA CW2 · 4a: el aviso creó % y luego % tareas.', n, n2; end if;
  select * into t from public.conta_crm_tarea where registro_id = (select id from _p where clave = 'uno');
  if t.titulo <> 'Contestar a uno.cw2@example.org (correo)' or t.responsable_id <> 'cf000000-0000-4000-8000-0000000000c1' or t.hecha_at is not null then
    raise exception 'PRUEBA CW2 · 4a: tarea mal: %', row_to_json(t);
  end if;
  raise notice 'PRUEBA CW2 · 4a: bien.';
end $$;

-- 3 · Contestar desde la ficha, como la persona c1 (con su papel, como desde la pantalla).
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000000c1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', '', true);
insert into _p values ('respuesta', public.conta_crm_mandar_mensaje((select id from _p where clave = 'uno'), 'correo', null, 'Recibido, gracias.'));
-- 5a · c2 no tiene su correo conectado: no puede mandar, y lo dice.
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000000c2', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', '', true);
do $$
declare ok boolean := false;
begin
  begin perform public.conta_crm_mandar_mensaje((select id from _p where clave = 'uno'), 'correo', null, 'Hola');
  exception when sqlstate 'P0002' then ok := sqlerrm like 'Conecta primero tu correo%'; end;
  if not ok then raise exception 'PRUEBA CW2 · 5a: quien no tiene correo conectado pudo mandar (o con otra frase).'; end if;
  raise notice 'PRUEBA CW2 · 5a: bien.';
end $$;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$
declare v uuid := (select id from _p where clave = 'respuesta'); m record; n int; n2 int; nw int; c record; r jsonb;
begin
  select * into m from public.conta_crm_canal_mensaje where id = v;
  if m.asunto <> 'Re: Renta 2026' or m.en_respuesta_a <> 'cw2-entra-1@example.org' or m.hilo <> 'h1' or m.estado <> 'pendiente'
     or m.creado_por <> 'cf000000-0000-4000-8000-0000000000c1' or m.buzon_id <> (select id from _p where clave = 'buzon') then
    raise exception 'PRUEBA CW2 · 3: mensaje mal: %', row_to_json(m);
  end if;
  select count(*) into nw from public.conta_crm_canal_wa_por_enviar(20) where mensaje_id = v;
  if nw <> 0 then raise exception 'PRUEBA CW2 · 3: WhatsApp cogió un correo.'; end if;
  select count(*) into n from public.conta_crm_canal_correo_por_enviar(20) where mensaje_id = v and desde = 'asesora.cw2@despacho.example.com' and para = 'uno.cw2@example.org';
  select count(*) into n2 from public.conta_crm_canal_correo_por_enviar(20) where mensaje_id = v;
  if n <> 1 or n2 <> 0 then raise exception 'PRUEBA CW2 · 3: el envío lo cogió % y % veces.', n, n2; end if;
  perform public.conta_crm_canal_correo_resultado(v, 'cw2-sale-1@mail.example.com', 'h1', null, null);
  select * into c from public.conta_crm_canal_conversacion where account_id = 'cf000000-0000-4000-8000-0000000000b1' and canal = 'correo';
  if c.estado <> 'contestada' or c.ultima_salida_at is null then raise exception 'PRUEBA CW2 · 3: no quedó contestada.'; end if;
  if (select count(*) from public.conta_crm_actividad where registro_id = c.registro_id and tipo = 'correo_salida') <> 1 then
    raise exception 'PRUEBA CW2 · 3: sin la actividad correo_salida.';
  end if;
  -- Su copia en Enviados, al leer el buzón: la misma clave, no duplica.
  r := public.conta_crm_canal_correo_apuntar((select id from _p where clave = 'buzon'), jsonb_build_array(jsonb_build_object(
    'id', 'cw2-sale-1@mail.example.com', 'gmail_id', 'g3', 'hilo', 'h1', 'direccion', 'salida', 'de', 'asesora.cw2@despacho.example.com',
    'para', jsonb_build_array('uno.cw2@example.org'), 'asunto', 'Re: Renta 2026', 'texto', 'Recibido, gracias.', 'ts', now()::text,
    'contactos', jsonb_build_array('uno.cw2@example.org'))));
  if (r->>'repetidos')::int <> 1 then raise exception 'PRUEBA CW2 · 3: la copia de Enviados duplicó (%).', r; end if;
  -- 4b · Contestada: la tarea del aviso, hecha sola.
  perform public.conta_crm_canal_avisar();
  if (select hecha_at from public.conta_crm_tarea where registro_id = c.registro_id) is null then raise exception 'PRUEBA CW2 · 4b: la tarea no se dio por hecha.'; end if;
  -- Otro correo del cliente, ahora: vuelve a «sin contestar», sin aviso todavía; contestado desde Gmail: «contestada».
  perform public.conta_crm_canal_correo_apuntar((select id from _p where clave = 'buzon'), jsonb_build_array(jsonb_build_object(
    'id', 'cw2-entra-2@example.org', 'direccion', 'entrada', 'de', 'uno.cw2@example.org', 'asunto', 'Re: Renta 2026', 'texto', 'Otra duda',
    'ts', (now() + interval '1 minute')::text, 'contactos', jsonb_build_array('uno.cw2@example.org'))));
  select * into c from public.conta_crm_canal_conversacion where id = c.id;
  if c.estado <> 'sin_contestar' or c.avisada_at is not null then raise exception 'PRUEBA CW2 · 4b: la racha nueva no empezó: %', row_to_json(c); end if;
  perform public.conta_crm_canal_correo_apuntar((select id from _p where clave = 'buzon'), jsonb_build_array(jsonb_build_object(
    'id', 'cw2-sale-2@mail.example.com', 'direccion', 'salida', 'de', 'asesora.cw2@despacho.example.com', 'asunto', 'Re: Renta 2026', 'texto', 'Te contesto',
    'ts', (now() + interval '2 minutes')::text, 'contactos', jsonb_build_array('uno.cw2@example.org'))));
  if (select estado from public.conta_crm_canal_conversacion where id = c.id) <> 'contestada' then raise exception 'PRUEBA CW2 · 4b: contestar desde Gmail no la dejó contestada.'; end if;
  raise notice 'PRUEBA CW2 · 3 y 4b: bien.';
end $$;

-- 5 · Lo que no se puede, y los fallos.
do $$
declare v uuid; ok boolean;
begin
  ok := false;
  begin perform public.conta_crm_mandar_mensaje((select id from _p where clave = 'sin_correo'), 'correo', null, 'Hola');
  exception when sqlstate 'P0002' then ok := sqlerrm like '%no tiene correo%' or sqlerrm like '%no tiene su correo%'; end;
  if not ok then raise exception 'PRUEBA CW2 · 5: una ficha sin correo (o sin responsable conectado) no dio su frase.'; end if;
  -- Un nuevo con asunto propio (desde una automatización): sale del Gmail del responsable, sin hilo.
  v := public.conta_crm_mandar_mensaje((select id from _p where clave = 'uno'), 'correo', '{"asunto": "Tu presupuesto"}', 'Te lo mando.');
  if (select asunto || '|' || coalesce(en_respuesta_a, '-') || '|' || origen from public.conta_crm_canal_mensaje where id = v) <> 'Tu presupuesto|-|automatizacion' then
    raise exception 'PRUEBA CW2 · 5: el correo con asunto propio salió mal.';
  end if;
  perform public.conta_crm_canal_correo_por_enviar(20);
  perform public.conta_crm_canal_correo_resultado(v, null, null, 'Gmail: límite', now() + interval '1 minute');
  if (select estado from public.conta_crm_canal_mensaje where id = v) <> 'pendiente' then raise exception 'PRUEBA CW2 · 5: el que se repite no volvió a la cola.'; end if;
  perform public.conta_crm_canal_correo_resultado(v, null, null, 'Gmail: permiso retirado', null);
  if (select estado || '|' || error from public.conta_crm_canal_mensaje where id = v) <> 'fallido|Gmail: permiso retirado' then raise exception 'PRUEBA CW2 · 5: el fallido sin su porqué.'; end if;
  -- El permiso retirado: el buzón, «reconectar» y sin secreto.
  perform public.conta_crm_canal_buzon_quitar((select id from _p where clave = 'buzon'), 'reconectar', 'Google ya no deja.');
  if public.conta_crm_canal_buzon_secreto((select id from _p where clave = 'buzon')) is not null
     or (select estado from public.conta_crm_canal_buzon where id = (select id from _p where clave = 'buzon')) <> 'reconectar' then
    raise exception 'PRUEBA CW2 · 5: el buzón no quedó para reconectar.';
  end if;
  -- El repaso de cada minuto no falla (despertar sin cron_secret no hace nada).
  perform public.conta_crm_canal_repasar();
  raise notice 'PRUEBA CW2 · 5: bien.';
end $$;

-- 6 · La vuelta atrás, con datos dentro (el buzón ya no está conectado).
\i supabase/vuelta-atras/20261211T0720_cw2_crm_correo.down.sql
do $$ begin
  if to_regclass('public.conta_crm_canal_buzon') is not null or to_regprocedure('public.conta_crm_canal_correo_apuntar(uuid,jsonb)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_crm_canal_mensaje' and column_name = 'asunto')
     or exists (select 1 from vault.secrets where name like 'crm\_correo:%')
     or exists (select 1 from public.conta_crm_canal_conversacion where canal = 'correo') then
    raise exception 'PRUEBA CW2 · 6: la vuelta atrás dejó cosas del CW2.';
  end if;
  if (select prosrc from pg_proc where oid = 'public.conta_crm_mandar_mensaje(uuid,text,jsonb,text)'::regprocedure) like '%correo%' then
    raise exception 'PRUEBA CW2 · 6: conta_crm_mandar_mensaje no volvió a la de la CW1.';
  end if;
  raise notice 'PRUEBA CW2 · 6: bien.';
end $$;

rollback;

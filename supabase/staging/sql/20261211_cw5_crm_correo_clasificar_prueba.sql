-- supabase/staging/sql/20261211_cw5_crm_correo_clasificar_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CW5 (20261211T1705_cw5_crm_correo_clasificar): el correo «Por
-- clasificar». Todo en una transacción con ROLLBACK: staging no cambia.
-- Nombra lo nuevo y lo que cambia: public.conta_crm_canal_buzon, public.conta_crm_canal_conversacion,
-- public.conta_crm_canal_correo_bloqueo, public.conta_crm_canal_correo_apuntar(uuid,jsonb),
-- public.conta_crm_canal_buzon_ajustar(uuid,text), public.conta_crm_canal_clasificar,
-- public.conta_crm_canal_bloqueo_borrar, public._conta_crm_canal_correo_de_serie, public._conta_crm_canal_cliente,
-- public._conta_crm_canal_correo_fuera y public._conta_crm_canal_cw5_limpiar.
--
-- Una cuenta y dos personas inventadas (T11: correos @example.org / .example.com / .example.net, ids de ejemplo):
-- c1 administradora y c2 empleada. Por sus CAMINOS:
--   1. El buzón compartido en «clasificar»: con ficha → a la ficha; desconocido → «Por clasificar» (sin crear nada);
--      cliente que ya existe (facturación) → «Cliente»; organismo, servicio, bloqueado, compañero, aviso automático y
--      subdominio de envíos → fuera; lo que sale a uno de «Por clasificar» se apunta, a uno nuevo no.
--   2. En «prospecto»: un desconocido crea prospecto; un cliente que ya existe NO; un organismo NO.
--   3. Clasificar (c2): crear prospecto (lo hablado pasa a su historial), «es de esta ficha», ignorar remitente (y no
--      vuelve a entrar), ignorar dominio (quita todas las suyas), no deja ignorar gmail entero; quitar un bloqueado.
--   4. La limpieza: prospectos creados por el correo solo → archivados; su conversación pasa a «Cliente», «Por
--      clasificar» o cerrada (organismos; lo nuevo suyo no la reabre); los tocados por una persona no se tocan.
--   5. La vuelta atrás: el correo queda como lo dejó la CW4, y la limpieza deshecha (fichas, conversaciones, avisos y
--      buzón como estaban).

begin;
set local statement_timeout = '60s';
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CW5: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_canal_clasificar(uuid,text,uuid)') is null then raise exception 'PRUEBA CW5 · 0: falta la 1705 delante.'; end if;
end $$;

insert into public.accounts (id, name, slug) values ('cf000000-0000-4000-8000-0000000005b1', 'Cuenta de prueba CW5', 'prueba-cw5');
insert into auth.users (id, email) values ('cf000000-0000-4000-8000-0000000005c1', 'asesora.cw5@despacho.example.com'),
                                         ('cf000000-0000-4000-8000-0000000005c2', 'otra.cw5@despacho.example.com');
insert into public.user_profiles (user_id, account_id, role, active) values
  ('cf000000-0000-4000-8000-0000000005c1', 'cf000000-0000-4000-8000-0000000005b1', 'admin', true),
  ('cf000000-0000-4000-8000-0000000005c2', 'cf000000-0000-4000-8000-0000000005b1', 'worker', true);
create temp table _p (clave text primary key, id uuid) on commit drop;
grant all on _p to authenticated;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.conta_crm_crear_objeto('cf000000-0000-4000-8000-0000000005b1', 'prospecto', 'Prospecto', 'Prospectos');
insert into _p values
  ('uno', public.conta_crm_crear_registro('cf000000-0000-4000-8000-0000000005b1', 'prospecto',
     '{"titulo": "Cliente Uno CW5", "correo": "uno.cw5@example.org"}', 'prueba'));
-- Un cliente que ya existe en la facturación del despacho (con dos correos en el mismo campo).
do $$
declare s uuid; b uuid;
begin
  insert into public.company (account_id, legal_name, tax_id, entity_kind)
  values ('cf000000-0000-4000-8000-0000000005b1', 'Despacho Prueba CW5, S.L.', 'B00000000', 'company') returning id into s;
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo)
  values (s, 'CU-PRUEBA-CW5', 'cf000000-0000-4000-8000-0000000005b1', 'Cliente Existente CW5', 'Facturas.CW5@example.org; otro.cliente.cw5@example.org');
  insert into public.conta_crm_canal_buzon (account_id, user_id, compartido) values ('cf000000-0000-4000-8000-0000000005b1', 'cf000000-0000-4000-8000-0000000005c1', true)
  returning id into b;
  perform public.conta_crm_canal_buzon_conectado(b, 'contacto.cw5@despacho.example.com', 'permiso-compartido-inventado');
  insert into _p values ('buzon', b);
  insert into public.conta_crm_canal_correo_bloqueo (account_id, patron) values ('cf000000-0000-4000-8000-0000000005b1', '@spam.example.net');
end $$;

-- c1 (administradora) pone el compartido en «clasificar».
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000005c1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', '', true);
select public.conta_crm_canal_buzon_ajustar((select id from _p where clave = 'buzon'), 'clasificar');
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- 1 · Lo que entra en «clasificar».
create temp table _m (n int, m jsonb) on commit drop;
insert into _m
select n, jsonb_build_object('id', 'cw5-' || n || '@example.org', 'hilo', 'h' || n, 'direccion', coalesce(dir, 'entrada'), 'de', de, 'nombre', nombre,
         'nuestras', jsonb_build_array('contacto.cw5@despacho.example.com'), 'asunto', 'Asunto ' || n, 'texto', 'Texto ' || n,
         'ts', (now() - make_interval(mins => 30 - n))::text, 'contactos', jsonb_build_array(de))
  from (values
    (1, 'uno.cw5@example.org', 'Uno', null),
    (2, 'nuevo.cw5@example.org', 'Persona Nueva CW5', null),
    (3, 'Facturas.CW5@example.org', 'Facturas', null),
    (4, 'notificaciones@correo.aeat.es', 'AEAT', null),
    (5, 'avisos@news.spam.example.net', 'Spam', null),
    (6, 'ana.cw5@despacho.example.com', 'Ana', null),
    (7, 'workspace-noreply@google.com', 'Google', null),
    (8, 'formacion@email.tienda.example.com', 'Tienda', null),
    (9, 'nuevo.cw5@example.org', 'Persona Nueva CW5', null),
    (10, 'nuevo.cw5@example.org', null, 'salida'),
    (11, 'nunca.cw5@example.org', null, 'salida'),
    (12, 'tgss@seg-social.gob.es', 'TGSS', null)
  ) v(n, de, nombre, dir);
do $$
declare r jsonb; c record;
begin
  r := public.conta_crm_canal_correo_apuntar((select id from _p where clave = 'buzon'), (select jsonb_agg(m order by n) from _m));
  if r <> '{"apuntados": 5, "repetidos": 0, "sin_ficha": 7, "prospectos": 0, "por_clasificar": 2}'::jsonb then raise exception 'PRUEBA CW5 · 1: %', r; end if;
  if (select count(*) from public.conta_crm_registro where account_id = 'cf000000-0000-4000-8000-0000000005b1') <> 1 then
    raise exception 'PRUEBA CW5 · 1: en «clasificar» se creó alguna ficha.';
  end if;
  select * into c from public.conta_crm_canal_conversacion where account_id = 'cf000000-0000-4000-8000-0000000005b1' and contacto = 'nuevo.cw5@example.org';
  if c.registro_id is not null or c.cliente_nombre is not null or c.estado <> 'contestada' or c.nombre <> 'Persona Nueva CW5'
     or (select count(*) from public.conta_crm_canal_mensaje where conversacion_id = c.id) <> 3 then
    raise exception 'PRUEBA CW5 · 1: «Por clasificar» no quedó bien: %', row_to_json(c);
  end if;
  select * into c from public.conta_crm_canal_conversacion where account_id = 'cf000000-0000-4000-8000-0000000005b1' and contacto = 'facturas.cw5@example.org';
  if c.registro_id is not null or c.cliente_nombre is distinct from 'Cliente Existente CW5' then
    raise exception 'PRUEBA CW5 · 1: el cliente que ya existe no salió como cliente: %', row_to_json(c);
  end if;
  if (select registro_id from public.conta_crm_canal_conversacion where contacto = 'uno.cw5@example.org') <> (select id from _p where clave = 'uno') then
    raise exception 'PRUEBA CW5 · 1: el de la ficha no fue a su ficha.';
  end if;
  if exists (select 1 from public.conta_crm_canal_conversacion where account_id = 'cf000000-0000-4000-8000-0000000005b1'
              and contacto not in ('uno.cw5@example.org', 'nuevo.cw5@example.org', 'facturas.cw5@example.org')) then
    raise exception 'PRUEBA CW5 · 1: entró algo que tenía que quedarse fuera: %',
      (select string_agg(contacto, ', ') from public.conta_crm_canal_conversacion where account_id = 'cf000000-0000-4000-8000-0000000005b1');
  end if;
  raise notice 'PRUEBA CW5 · 1: bien.';
end $$;

-- 2 · En «prospecto»: el desconocido crea prospecto; el cliente que ya existe y el organismo, no.
update public.conta_crm_canal_buzon set desconocidos = 'prospecto' where id = (select id from _p where clave = 'buzon');
do $$
declare r jsonb;
begin
  r := public.conta_crm_canal_correo_apuntar((select id from _p where clave = 'buzon'), jsonb_build_array(
    jsonb_build_object('id', 'cw5-p1@example.org', 'direccion', 'entrada', 'de', 'interesado.cw5@example.org', 'nombre', 'Interesado CW5',
      'nuestras', jsonb_build_array('contacto.cw5@despacho.example.com'), 'asunto', 'Info', 'texto', 'x', 'ts', now()::text,
      'contactos', jsonb_build_array('interesado.cw5@example.org')),
    jsonb_build_object('id', 'cw5-p2@example.org', 'direccion', 'entrada', 'de', 'otro.cliente.cw5@example.org', 'nombre', 'Otro',
      'nuestras', jsonb_build_array('contacto.cw5@despacho.example.com'), 'asunto', 'Factura', 'texto', 'x', 'ts', now()::text,
      'contactos', jsonb_build_array('otro.cliente.cw5@example.org')),
    jsonb_build_object('id', 'cw5-p3@example.org', 'direccion', 'entrada', 'de', 'avisos@agenciatributaria.es', 'nombre', 'AEAT',
      'nuestras', jsonb_build_array('contacto.cw5@despacho.example.com'), 'asunto', 'Notificación', 'texto', 'x', 'ts', now()::text,
      'contactos', jsonb_build_array('avisos@agenciatributaria.es'))));
  if r <> '{"apuntados": 2, "repetidos": 0, "sin_ficha": 1, "prospectos": 1, "por_clasificar": 1}'::jsonb then raise exception 'PRUEBA CW5 · 2: %', r; end if;
  if not exists (select 1 from public.conta_crm_registro where correo = 'interesado.cw5@example.org')
     or exists (select 1 from public.conta_crm_registro where correo = 'otro.cliente.cw5@example.org')
     or (select cliente_nombre from public.conta_crm_canal_conversacion where contacto = 'otro.cliente.cw5@example.org') is distinct from 'Cliente Existente CW5' then
    raise exception 'PRUEBA CW5 · 2: en «prospecto», un cliente que ya existe o un desconocido no quedaron bien.';
  end if;
  raise notice 'PRUEBA CW5 · 2: bien.';
end $$;
update public.conta_crm_canal_buzon set desconocidos = 'clasificar' where id = (select id from _p where clave = 'buzon');
-- Más «Por clasificar» para el paso 3.
select public.conta_crm_canal_correo_apuntar((select id from _p where clave = 'buzon'), (select jsonb_agg(jsonb_build_object(
  'id', 'cw5-c' || x.n || '@example.org', 'direccion', 'entrada', 'de', x.de, 'nombre', null,
  'nuestras', jsonb_build_array('contacto.cw5@despacho.example.com'), 'asunto', 'Hola', 'texto', 'x', 'ts', now()::text,
  'contactos', jsonb_build_array(x.de)))
  from (values (1, 'pesado.cw5@example.net'), (2, 'ventas@tienda.example.com'), (3, 'soporte@tienda.example.com'), (4, 'persona.cw5@gmail.example.org')) x(n, de)));

-- 3 · Clasificar, como c2 (empleada).
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000005c2', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', '', true);
do $$
declare r jsonb; v uuid; n int;
begin
  -- Crear prospecto: con su nombre y correo, lo hablado a su historial.
  r := public.conta_crm_canal_clasificar((select id from public.conta_crm_canal_conversacion where contacto = 'nuevo.cw5@example.org'), 'prospecto');
  v := (r->>'registro')::uuid;
  if (select titulo || '|' || correo from public.conta_crm_registro where id = v) <> 'Persona Nueva CW5|nuevo.cw5@example.org'
     or (select registro_id from public.conta_crm_canal_conversacion where contacto = 'nuevo.cw5@example.org') <> v then
    raise exception 'PRUEBA CW5 · 3: «crear prospecto» no dejó la ficha bien: %', r;
  end if;
  insert into _p values ('nuevo', v);
  -- «Es de esta ficha»: el cliente de facturación, a la ficha «Uno».
  r := public.conta_crm_canal_clasificar((select id from public.conta_crm_canal_conversacion where contacto = 'facturas.cw5@example.org'), 'ficha',
                                         (select id from _p where clave = 'uno'));
  if (select registro_id from public.conta_crm_canal_conversacion where contacto = 'facturas.cw5@example.org') <> (select id from _p where clave = 'uno') then
    raise exception 'PRUEBA CW5 · 3: «es de esta ficha» no la pegó.';
  end if;
  -- Ignorar al remitente.
  r := public.conta_crm_canal_clasificar((select id from public.conta_crm_canal_conversacion where contacto = 'pesado.cw5@example.net'), 'ignorar');
  -- Ignorar el dominio: se van las dos de tienda.
  r := public.conta_crm_canal_clasificar((select id from public.conta_crm_canal_conversacion where contacto = 'ventas@tienda.example.com'), 'ignorar_dominio');
  if exists (select 1 from public.conta_crm_canal_conversacion where contacto in ('pesado.cw5@example.net', 'ventas@tienda.example.com', 'soporte@tienda.example.com')) then
    raise exception 'PRUEBA CW5 · 3: ignorar no quitó las conversaciones.';
  end if;
  -- Un correo público entero, no.
  begin
    perform public.conta_crm_canal_clasificar((select id from public.conta_crm_canal_conversacion where contacto = 'persona.cw5@gmail.example.org'), 'ignorar_dominio');
    raise exception 'PRUEBA CW5 · 3: dejó ignorar un dominio de correo público entero.';
  exception when sqlstate '22023' then null;
  end;
  -- Una con ficha ya no se clasifica.
  begin
    perform public.conta_crm_canal_clasificar((select id from public.conta_crm_canal_conversacion where contacto = 'uno.cw5@example.org'), 'ignorar');
    raise exception 'PRUEBA CW5 · 3: dejó clasificar una conversación que ya tiene ficha.';
  exception when sqlstate '22023' then null;
  end;
  select count(*) into n from public.conta_crm_canal_correo_bloqueo;
  if n <> 3 then raise exception 'PRUEBA CW5 · 3: la empleada ve % bloqueados (eran 3).', n; end if;
  raise notice 'PRUEBA CW5 · 3 (c2): bien.';
end $$;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$
declare r jsonb; n int;
begin
  select count(*) into n from public.conta_crm_actividad where registro_id = (select id from _p where clave = 'nuevo') and tipo in ('correo_entrada', 'correo_salida');
  if n <> 3 then raise exception 'PRUEBA CW5 · 3: el prospecto nuevo tiene % correos en su historial (eran 3).', n; end if;
  -- Lo ignorado no vuelve a entrar.
  r := public.conta_crm_canal_correo_apuntar((select id from _p where clave = 'buzon'), jsonb_build_array(
    jsonb_build_object('id', 'cw5-i1@example.org', 'direccion', 'entrada', 'de', 'pesado.cw5@example.net', 'nuestras', jsonb_build_array('contacto.cw5@despacho.example.com'),
      'asunto', 'Otra vez', 'texto', 'x', 'ts', now()::text, 'contactos', jsonb_build_array('pesado.cw5@example.net')),
    jsonb_build_object('id', 'cw5-i2@example.org', 'direccion', 'entrada', 'de', 'nuevo@sub.tienda.example.com', 'nuestras', jsonb_build_array('contacto.cw5@despacho.example.com'),
      'asunto', 'Otra vez', 'texto', 'x', 'ts', now()::text, 'contactos', jsonb_build_array('nuevo@sub.tienda.example.com'))));
  if (r->>'apuntados')::int <> 0 then raise exception 'PRUEBA CW5 · 3: lo ignorado volvió a entrar: %', r; end if;
end $$;
-- Quitar un bloqueado (c2): lo nuevo vuelve a entrar.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000005c2', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', '', true);
select public.conta_crm_canal_bloqueo_borrar((select id from public.conta_crm_canal_correo_bloqueo where patron = 'pesado.cw5@example.net'));
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$
declare r jsonb;
begin
  r := public.conta_crm_canal_correo_apuntar((select id from _p where clave = 'buzon'), jsonb_build_array(
    jsonb_build_object('id', 'cw5-i3@example.org', 'direccion', 'entrada', 'de', 'pesado.cw5@example.net', 'nuestras', jsonb_build_array('contacto.cw5@despacho.example.com'),
      'asunto', 'Y otra', 'texto', 'x', 'ts', now()::text, 'contactos', jsonb_build_array('pesado.cw5@example.net'))));
  if (r->>'por_clasificar')::int <> 1 then raise exception 'PRUEBA CW5 · 3: quitado el bloqueo, no volvió a entrar: %', r; end if;
  raise notice 'PRUEBA CW5 · 3: bien.';
end $$;

-- 4 · La limpieza, con tres prospectos «del correo» como los del 11/12 y uno tocado por una persona.
do $$
declare r jsonb; a uuid; b uuid; c uuid; d uuid; t uuid;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  a := public.conta_crm_crear_registro('cf000000-0000-4000-8000-0000000005b1', 'prospecto', '{"titulo": "Cliente Viejo", "correo": "facturas.cw5@example.org", "origen": "correo"}', 'correo');
  b := public.conta_crm_crear_registro('cf000000-0000-4000-8000-0000000005b1', 'prospecto', '{"titulo": "Desconocido Viejo", "correo": "viejo.cw5@example.org", "origen": "correo"}', 'correo');
  c := public.conta_crm_crear_registro('cf000000-0000-4000-8000-0000000005b1', 'prospecto', '{"titulo": "Hacienda", "correo": "info@correo.aeat.es", "origen": "correo"}', 'correo');
  d := public.conta_crm_crear_registro('cf000000-0000-4000-8000-0000000005b1', 'prospecto', '{"titulo": "Trabajado", "correo": "trabajado.cw5@example.org", "origen": "correo"}', 'correo');
  perform public.conta_crm_registrar_actividad('cf000000-0000-4000-8000-0000000005b1', d, 'nota', '{"texto": "Le llamé"}', 'pantalla');
  -- Sus conversaciones (la de «Cliente Viejo» con otro contacto, para no chocar con la del paso 1).
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, registro_id, estado, ultima_entrada_at)
  values ('cf000000-0000-4000-8000-0000000005b1', 'correo', 'otro.cliente.cw5@example.org.viejo', a, 'sin_contestar', now()),
         ('cf000000-0000-4000-8000-0000000005b1', 'correo', 'viejo.cw5@example.org', b, 'sin_contestar', now()),
         ('cf000000-0000-4000-8000-0000000005b1', 'correo', 'info@correo.aeat.es', c, 'sin_contestar', now()),
         ('cf000000-0000-4000-8000-0000000005b1', 'correo', 'trabajado.cw5@example.org', d, 'sin_contestar', now());
  insert into public.conta_crm_tarea (account_id, registro_id, titulo) values ('cf000000-0000-4000-8000-0000000005b1', b, 'Contestar a Desconocido Viejo (correo)')
  returning id into t;
  -- «interesado» (paso 2) también es del correo y sin tocar: cuenta como uno más.
  r := public._conta_crm_canal_cw5_limpiar(now() + interval '1 second');
  if r <> '{"archivados": 4, "clientes": 1, "por_clasificar": 2, "fuera": 1}'::jsonb then raise exception 'PRUEBA CW5 · 4: %', r; end if;
  if (select count(*) from public.conta_crm_registro where id in (a, b, c) and archivado_at is not null) <> 3
     or (select archivado_at from public.conta_crm_registro where id = d) is not null then
    raise exception 'PRUEBA CW5 · 4: archivó lo que no debía (o no archivó lo que debía).';
  end if;
  if (select coalesce(registro_id::text, 'sin ficha') || '|' || coalesce(cliente_nombre, '-') from public.conta_crm_canal_conversacion
       where contacto = 'otro.cliente.cw5@example.org.viejo') <> 'sin ficha|Cliente Existente CW5' then
    raise exception 'PRUEBA CW5 · 4: el prospecto que era cliente no pasó a «Cliente».';
  end if;
  if (select registro_id from public.conta_crm_canal_conversacion where contacto = 'viejo.cw5@example.org') is not null
     or (select coalesce(registro_id::text, 'sin ficha') || '|' || estado from public.conta_crm_canal_conversacion where contacto = 'info@correo.aeat.es') <> 'sin ficha|cerrada'
     or (select registro_id from public.conta_crm_canal_conversacion where contacto = 'trabajado.cw5@example.org') <> d
     or (select hecha_at from public.conta_crm_tarea where id = t) is null then
    raise exception 'PRUEBA CW5 · 4: las conversaciones o el aviso no quedaron bien.';
  end if;
  insert into _p values ('viejo', b), ('tarea_vieja', t);
  -- Lo nuevo de un organismo cuya conversación quedó cerrada no la reabre.
  r := public.conta_crm_canal_correo_apuntar((select id from _p where clave = 'buzon'), jsonb_build_array(
    jsonb_build_object('id', 'cw5-aeat2@example.org', 'direccion', 'entrada', 'de', 'info@correo.aeat.es', 'nuestras', jsonb_build_array('contacto.cw5@despacho.example.com'),
      'asunto', 'Otra', 'texto', 'x', 'ts', now()::text, 'contactos', jsonb_build_array('info@correo.aeat.es'))));
  if (r->>'apuntados')::int <> 0 or (select estado from public.conta_crm_canal_conversacion where contacto = 'info@correo.aeat.es') <> 'cerrada' then
    raise exception 'PRUEBA CW5 · 4: un organismo reabrió su conversación cerrada: %', r;
  end if;
  raise notice 'PRUEBA CW5 · 4: bien.';
end $$;
-- Un buzón en «prospecto» antes de la tanda: lo apunta y lo pasa a «clasificar» (lo hace la 1705 fuera de la función).
update public.conta_crm_canal_buzon set desconocidos = 'prospecto' where id = (select id from _p where clave = 'buzon');
insert into public.conta_crm_canal_cw5_limpieza (que, id) values ('buzon', (select id from _p where clave = 'buzon'));
update public.conta_crm_canal_buzon set desconocidos = 'clasificar' where id = (select id from _p where clave = 'buzon');

-- 5 · La vuelta atrás.
\i supabase/vuelta-atras/20261211T1705_cw5_crm_correo_clasificar.down.sql
do $$ begin
  if to_regclass('public.conta_crm_canal_correo_bloqueo') is not null
     or to_regprocedure('public.conta_crm_canal_clasificar(uuid,text,uuid)') is not null
     or to_regprocedure('public._conta_crm_canal_cw5_limpiar(timestamptz)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_crm_canal_conversacion' and column_name = 'cliente_nombre')
     or to_regclass('public.conta_crm_canal_cw5_limpieza') is not null
     or exists (select 1 from public.conta_crm_canal_buzon where desconocidos = 'clasificar') then
    raise exception 'PRUEBA CW5 · 5: la vuelta atrás dejó cosas del CW5.';
  end if;
  -- La limpieza, deshecha: la ficha viva otra vez, su conversación con ella y sin contestar, su aviso abierto, el buzón
  -- en «prospecto».
  if (select archivado_at from public.conta_crm_registro where id = (select id from _p where clave = 'viejo')) is not null
     or (select registro_id::text || '|' || estado from public.conta_crm_canal_conversacion where contacto = 'viejo.cw5@example.org')
        <> (select id from _p where clave = 'viejo')::text || '|sin_contestar'
     or (select hecha_at from public.conta_crm_tarea where id = (select id from _p where clave = 'tarea_vieja')) is not null
     or (select desconocidos from public.conta_crm_canal_buzon where id = (select id from _p where clave = 'buzon')) <> 'prospecto' then
    raise exception 'PRUEBA CW5 · 5: la vuelta atrás no deshizo la limpieza.';
  end if;
  if (select prosrc from pg_proc where oid = 'public.conta_crm_canal_correo_apuntar(uuid,jsonb)'::regprocedure) like '%por_clasificar%'
     or (select prosrc from pg_proc where oid = 'public.conta_crm_canal_buzon_ajustar(uuid,text)'::regprocedure) like '%clasificar%' then
    raise exception 'PRUEBA CW5 · 5: las funciones no volvieron a las de la CW4.';
  end if;
  begin
    update public.conta_crm_canal_buzon set desconocidos = 'clasificar' where id = (select id from _p where clave = 'buzon');
    raise exception 'PRUEBA CW5 · 5: el buzón sigue admitiendo «clasificar».';
  exception when check_violation then null;
  end;
  raise notice 'PRUEBA CW5 · 5: bien.';
end $$;

rollback;

-- supabase/staging/sql/20261211_cw4_crm_correo_compartido_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CW4 (20261211T1015_cw4_crm_correo_compartido): el correo del CRM,
-- configurable por despacho. Todo en una transacción con ROLLBACK: staging no cambia.
-- Nombra lo nuevo y lo que cambia: public.conta_crm_canal_buzon, public.conta_crm_canal_correo_regla,
-- public.conta_crm_canal_buzon_conectado(uuid,text,text), public.conta_crm_canal_correo_apuntar(uuid,jsonb),
-- public._conta_crm_mandar_correo(uuid,text,text), public.conta_crm_canal_correo_por_enviar(integer),
-- public.conta_crm_canal_buzon_ajustar, public.conta_crm_canal_regla_guardar, public.conta_crm_canal_regla_borrar y
-- public.conta_crm_canal_reglas.
--
-- Una cuenta y dos personas inventadas (T11: correos @example.org / @despacho.example.com, ids de ejemplo):
-- c1 administradora (con su Gmail personal) y c2 empleada (sin Gmail personal). Por sus CAMINOS:
--   1. c1 tiene su buzón personal y además se conecta uno compartido; conectar otra vez el mismo compartido no lo
--      duplica (se queda el de antes, con su permiso nuevo).
--   2. Las reglas y el ajuste: c1 (administradora) pone «altas@ es de c2» y «desconocidos crean prospecto»; c2 no puede
--      tocar el compartido ni el buzón personal de c1.
--   3. Entra al compartido: un cliente con ficha escribe a altas@ → conversación de c2, con la dirección guardada; un
--      desconocido → prospecto nuevo de c2 (una sola vez aunque escriba dos), uno masivo → nada; al personal (que
--      ignora desconocidos) un desconocido → nada.
--   4. Contestar: c2 (sin Gmail propio) contesta → sale por el compartido desde altas@, en el hilo; una automatización a
--      una ficha nueva de c2 → por el compartido desde altas@; a una de c1 → por el Gmail personal de c1.
--   5. La vuelta atrás, con datos dentro: el correo queda como lo dejó la CW2.

begin;
set local statement_timeout = '60s';
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CW4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_canal_regla_guardar(uuid,text,text)') is null then raise exception 'PRUEBA CW4 · 0: falta la 1015 delante.'; end if;
end $$;

insert into public.accounts (id, name, slug) values ('cf000000-0000-4000-8000-0000000004b1', 'Cuenta de prueba CW4', 'prueba-cw4');
insert into auth.users (id, email) values ('cf000000-0000-4000-8000-0000000004c1', 'asesora.cw4@despacho.example.com'),
                                         ('cf000000-0000-4000-8000-0000000004c2', 'otra.cw4@despacho.example.com');
insert into public.user_profiles (user_id, account_id, role, active) values
  ('cf000000-0000-4000-8000-0000000004c1', 'cf000000-0000-4000-8000-0000000004b1', 'admin', true),
  ('cf000000-0000-4000-8000-0000000004c2', 'cf000000-0000-4000-8000-0000000004b1', 'worker', true);
create temp table _p (clave text primary key, id uuid) on commit drop;
grant all on _p to authenticated;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.conta_crm_crear_objeto('cf000000-0000-4000-8000-0000000004b1', 'prospecto', 'Prospecto', 'Prospectos');
insert into _p values
  ('uno', public.conta_crm_crear_registro('cf000000-0000-4000-8000-0000000004b1', 'prospecto',
     '{"titulo": "Cliente Uno CW4", "correo": "uno.cw4@example.org"}', 'prueba')),
  ('de_c2', public.conta_crm_crear_registro('cf000000-0000-4000-8000-0000000004b1', 'prospecto',
     '{"titulo": "Cliente Dos CW4", "correo": "dos.cw4@example.org", "responsable_id": "cf000000-0000-4000-8000-0000000004c2"}', 'prueba')),
  ('de_c1', public.conta_crm_crear_registro('cf000000-0000-4000-8000-0000000004b1', 'prospecto',
     '{"titulo": "Cliente Tres CW4", "correo": "tres.cw4@example.org", "responsable_id": "cf000000-0000-4000-8000-0000000004c1"}', 'prueba'));

-- 1 · El personal de c1 y un compartido; el compartido conectado otra vez no se duplica.
do $$
declare p uuid; s uuid; s2 uuid;
begin
  insert into public.conta_crm_canal_buzon (account_id, user_id) values ('cf000000-0000-4000-8000-0000000004b1', 'cf000000-0000-4000-8000-0000000004c1')
  returning id into p;
  perform public.conta_crm_canal_buzon_conectado(p, 'asesora.cw4@despacho.example.com', 'permiso-personal-inventado');
  insert into public.conta_crm_canal_buzon (account_id, user_id, compartido) values ('cf000000-0000-4000-8000-0000000004b1', 'cf000000-0000-4000-8000-0000000004c1', true)
  returning id into s;
  perform public.conta_crm_canal_buzon_conectado(s, 'Contacto.CW4@despacho.example.com', 'permiso-compartido-inventado');
  insert into _p values ('personal', p), ('compartido', s);
  if (select count(*) from public.conta_crm_canal_buzon where account_id = 'cf000000-0000-4000-8000-0000000004b1' and estado = 'conectada') <> 2 then
    raise exception 'PRUEBA CW4 · 1: no conviven el personal y el compartido de la misma persona.';
  end if;
  -- Otra vez el mismo compartido (otra pulsación de «Conectar»): se queda el de antes con el permiso nuevo.
  insert into public.conta_crm_canal_buzon (account_id, user_id, compartido) values ('cf000000-0000-4000-8000-0000000004b1', 'cf000000-0000-4000-8000-0000000004c1', true)
  returning id into s2;
  perform public.conta_crm_canal_buzon_conectado(s2, 'contacto.cw4@despacho.example.com', 'permiso-compartido-nuevo');
  if exists (select 1 from public.conta_crm_canal_buzon where id = s2)
     or public.conta_crm_canal_buzon_secreto(s) is distinct from 'permiso-compartido-nuevo'
     or public.conta_crm_canal_buzon_secreto(s2) is not null then
    raise exception 'PRUEBA CW4 · 1: el compartido conectado dos veces se duplicó o perdió el permiso.';
  end if;
  -- El personal sigue siendo uno por persona.
  begin
    insert into public.conta_crm_canal_buzon (account_id, user_id) values ('cf000000-0000-4000-8000-0000000004b1', 'cf000000-0000-4000-8000-0000000004c1');
    raise exception 'PRUEBA CW4 · 1: dejó dos buzones personales a la misma persona.';
  exception when unique_violation then null;
  end;
  raise notice 'PRUEBA CW4 · 1: bien.';
end $$;

-- 2 · Reglas y ajuste: c1 (administradora) sí; c2 (empleada) no.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000004c1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', '', true);
do $$
declare r jsonb;
begin
  r := public.conta_crm_canal_regla_guardar((select id from _p where clave = 'compartido'), ' Altas.CW4@despacho.example.com ', 'Otra.CW4@despacho.example.com');
  if not (r->>'ok')::boolean then raise exception 'PRUEBA CW4 · 2: %', r; end if;
  r := public.conta_crm_canal_regla_guardar((select id from _p where clave = 'compartido'), 'rentas.cw4@despacho.example.com', null);
  r := public.conta_crm_canal_buzon_ajustar((select id from _p where clave = 'compartido'), 'prospecto');
  begin
    perform public.conta_crm_canal_regla_guardar((select id from _p where clave = 'compartido'), 'x.cw4@despacho.example.com', 'nadie.cw4@example.org');
    raise exception 'PRUEBA CW4 · 2: aceptó una persona que no es de la cuenta.';
  exception when sqlstate 'P0002' then null;
  end;
  raise notice 'PRUEBA CW4 · 2 (c1): bien.';
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000004c2', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', '', true);
do $$
declare n int := 0;
begin
  begin perform public.conta_crm_canal_regla_guardar((select id from _p where clave = 'compartido'), 'y.cw4@despacho.example.com', null);
  exception when sqlstate '42501' then n := n + 1; end;
  begin perform public.conta_crm_canal_buzon_ajustar((select id from _p where clave = 'compartido'), 'ignorar');
  exception when sqlstate '42501' then n := n + 1; end;
  begin perform public.conta_crm_canal_buzon_ajustar((select id from _p where clave = 'personal'), 'prospecto');
  exception when sqlstate '42501' then n := n + 1; end;
  begin perform public.conta_crm_canal_regla_borrar((select id from public.conta_crm_canal_correo_regla where direccion = 'rentas.cw4@despacho.example.com'));
  exception when sqlstate '42501' then n := n + 1; end;
  if n <> 4 then raise exception 'PRUEBA CW4 · 2: la empleada pudo tocar % de 4 cosas que no son suyas.', 4 - n; end if;
  -- Las reglas, las ve toda la cuenta.
  if (select count(*) from public.conta_crm_canal_correo_regla) <> 2 then raise exception 'PRUEBA CW4 · 2: la empleada no ve las reglas.'; end if;
  if (select string_agg(direccion || '=' || coalesce(persona, '-'), ',' order by direccion)
        from public.conta_crm_canal_reglas('cf000000-0000-4000-8000-0000000004b1'))
     <> 'altas.cw4@despacho.example.com=otra.cw4@despacho.example.com,rentas.cw4@despacho.example.com=-' then
    raise exception 'PRUEBA CW4 · 2: la lista de reglas para la pantalla no cuadra.';
  end if;
  raise notice 'PRUEBA CW4 · 2 (c2): bien.';
end $$;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$ begin
  if (select responsable_id from public.conta_crm_canal_correo_regla where direccion = 'altas.cw4@despacho.example.com') <> 'cf000000-0000-4000-8000-0000000004c2'
     or (select desconocidos from public.conta_crm_canal_buzon where id = (select id from _p where clave = 'compartido')) <> 'prospecto'
     or (select desconocidos from public.conta_crm_canal_buzon where id = (select id from _p where clave = 'personal')) <> 'ignorar' then
    raise exception 'PRUEBA CW4 · 2: las reglas o el ajuste no quedaron como se pidió.';
  end if;
end $$;

-- 3 · Lo que entra al compartido y al personal.
do $$
declare r jsonb; c record; m record; n int;
  e constant jsonb := jsonb_build_array(
    jsonb_build_object('id', 'cw4-uno-1@example.org', 'hilo', 'h1', 'direccion', 'entrada', 'de', 'uno.cw4@example.org', 'nombre', 'Uno',
      'nuestras', jsonb_build_array('altas.cw4@despacho.example.com'), 'asunto', 'Alta de autónomo', 'texto', 'Quiero darme de alta',
      'ts', (now() - interval '10 minutes')::text, 'contactos', jsonb_build_array('uno.cw4@example.org'), 'referencias', '<cw4-uno-1@example.org>'),
    jsonb_build_object('id', 'cw4-nuevo-1@example.org', 'hilo', 'h2', 'direccion', 'entrada', 'de', 'nuevo.cw4@example.org', 'nombre', 'Nuevo Cliente CW4',
      'nuestras', jsonb_build_array('ALTAS.cw4@despacho.example.com'), 'asunto', 'Información', 'texto', '¿Cuánto cuesta?',
      'ts', (now() - interval '9 minutes')::text, 'contactos', jsonb_build_array('nuevo.cw4@example.org')),
    jsonb_build_object('id', 'cw4-nuevo-2@example.org', 'hilo', 'h2', 'direccion', 'entrada', 'de', 'nuevo.cw4@example.org', 'nombre', 'Nuevo Cliente CW4',
      'nuestras', jsonb_build_array('altas.cw4@despacho.example.com'), 'asunto', 'Re: Información', 'texto', 'Y otra cosa',
      'ts', (now() - interval '8 minutes')::text, 'contactos', jsonb_build_array('nuevo.cw4@example.org')),
    jsonb_build_object('id', 'cw4-boletin@example.org', 'direccion', 'entrada', 'de', 'boletin.cw4@example.org', 'masivo', true,
      'nuestras', jsonb_build_array('contacto.cw4@despacho.example.com'), 'asunto', 'Ofertas', 'texto', 'x',
      'ts', now()::text, 'contactos', jsonb_build_array('boletin.cw4@example.org')));
begin
  r := public.conta_crm_canal_correo_apuntar((select id from _p where clave = 'compartido'), e);
  if r <> '{"apuntados": 3, "repetidos": 0, "sin_ficha": 1, "prospectos": 1}'::jsonb then raise exception 'PRUEBA CW4 · 3: %', r; end if;
  select * into c from public.conta_crm_canal_conversacion where account_id = 'cf000000-0000-4000-8000-0000000004b1' and contacto = 'uno.cw4@example.org';
  if c.responsable is distinct from 'cf000000-0000-4000-8000-0000000004c2' or c.estado <> 'sin_contestar' then
    raise exception 'PRUEBA CW4 · 3: la regla de altas@ no dio el responsable: %', row_to_json(c);
  end if;
  select * into m from public.conta_crm_canal_mensaje where proveedor_id = 'cw4-uno-1@example.org';
  if m.nuestra <> 'altas.cw4@despacho.example.com' or m.buzon_id <> (select id from _p where clave = 'compartido') then
    raise exception 'PRUEBA CW4 · 3: el mensaje no guardó por dónde llegó: %', row_to_json(m);
  end if;
  select count(*) into n from public.conta_crm_registro where account_id = 'cf000000-0000-4000-8000-0000000004b1' and correo = 'nuevo.cw4@example.org';
  if n <> 1 then raise exception 'PRUEBA CW4 · 3: el desconocido creó % prospectos.', n; end if;
  if (select titulo || '|' || coalesce(responsable_id::text, '-') from public.conta_crm_registro
       where account_id = 'cf000000-0000-4000-8000-0000000004b1' and correo = 'nuevo.cw4@example.org')
     <> 'Nuevo Cliente CW4|cf000000-0000-4000-8000-0000000004c2' then
    raise exception 'PRUEBA CW4 · 3: el prospecto nuevo sin su nombre o sin la responsable de la regla.';
  end if;
  if (select nombre from public.conta_crm_canal_conversacion where contacto = 'nuevo.cw4@example.org') <> 'Nuevo Cliente CW4' then
    raise exception 'PRUEBA CW4 · 3: la conversación nueva sin el nombre de quien escribe.';
  end if;
  if exists (select 1 from public.conta_crm_registro where correo = 'boletin.cw4@example.org') then
    raise exception 'PRUEBA CW4 · 3: lo masivo creó un prospecto.';
  end if;
  -- Al personal (ignora desconocidos): nada.
  r := public.conta_crm_canal_correo_apuntar((select id from _p where clave = 'personal'), jsonb_build_array(jsonb_build_object(
    'id', 'cw4-otro@example.org', 'direccion', 'entrada', 'de', 'otro.cw4@example.org', 'nuestras', jsonb_build_array('asesora.cw4@despacho.example.com'),
    'asunto', 'Hola', 'texto', 'x', 'ts', now()::text, 'contactos', jsonb_build_array('otro.cw4@example.org'))));
  if r <> '{"apuntados": 0, "repetidos": 0, "sin_ficha": 1, "prospectos": 0}'::jsonb
     or exists (select 1 from public.conta_crm_registro where correo = 'otro.cw4@example.org') then
    raise exception 'PRUEBA CW4 · 3: el buzón personal (que ignora) creó algo: %', r;
  end if;
  raise notice 'PRUEBA CW4 · 3: bien.';
end $$;

-- 4 · Contestar. c2 (sin Gmail propio) contesta a Uno desde la pantalla: por el compartido, desde altas@, en el hilo.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000004c2', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', '', true);
insert into _p values ('respuesta', public.conta_crm_mandar_mensaje((select id from _p where clave = 'uno'), 'correo', null, 'Te ayudamos con el alta.'));
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$
declare v uuid := (select id from _p where clave = 'respuesta'); m record; n int; a uuid; b uuid;
begin
  select * into m from public.conta_crm_canal_mensaje where id = v;
  if m.buzon_id <> (select id from _p where clave = 'compartido') or m.nuestra <> 'altas.cw4@despacho.example.com' or m.hilo <> 'h1'
     or m.asunto <> 'Re: Alta de autónomo' or m.en_respuesta_a <> 'cw4-uno-1@example.org' then
    raise exception 'PRUEBA CW4 · 4: la respuesta no sale por donde llegó: %', row_to_json(m);
  end if;
  select count(*) into n from public.conta_crm_canal_correo_por_enviar(20)
   where mensaje_id = v and desde = 'altas.cw4@despacho.example.com' and para = 'uno.cw4@example.org';
  if n <> 1 then raise exception 'PRUEBA CW4 · 4: la cola no la da desde altas@.'; end if;
  -- Automatizaciones (el servidor) a fichas sin conversación: la de c2 por el compartido desde su dirección; la de c1
  -- por su Gmail personal.
  a := public.conta_crm_mandar_mensaje((select id from _p where clave = 'de_c2'), 'correo', '{"asunto": "Tu presupuesto"}', 'Te lo mando.');
  b := public.conta_crm_mandar_mensaje((select id from _p where clave = 'de_c1'), 'correo', '{"asunto": "Tu presupuesto"}', 'Te lo mando.');
  if (select buzon_id::text || '|' || nuestra from public.conta_crm_canal_mensaje where id = a)
       <> (select id from _p where clave = 'compartido')::text || '|altas.cw4@despacho.example.com'
     or (select buzon_id::text || '|' || nuestra from public.conta_crm_canal_mensaje where id = b)
       <> (select id from _p where clave = 'personal')::text || '|asesora.cw4@despacho.example.com' then
    raise exception 'PRUEBA CW4 · 4: la automatización no eligió bien el buzón.';
  end if;
  raise notice 'PRUEBA CW4 · 4: bien.';
end $$;

-- 5 · La vuelta atrás, con datos dentro (el compartido, desconectado antes: la vuelta para si no).
do $$
declare ok boolean := false;
begin
  begin
    execute 'do $x$ begin if exists (select 1 from public.conta_crm_canal_buzon b where b.compartido is true and b.estado = ''conectada''
              and exists (select 1 from public.conta_crm_canal_mensaje m where m.buzon_id = b.id)) then raise exception ''para''; end if; end $x$';
  exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA CW4 · 5: con un compartido conectado y correos, la vuelta atrás no pararía.'; end if;
end $$;
select public.conta_crm_canal_buzon_quitar((select id from _p where clave = 'compartido'), 'sin_conectar', null);
\i supabase/vuelta-atras/20261211T1015_cw4_crm_correo_compartido.down.sql
do $$ begin
  if to_regclass('public.conta_crm_canal_correo_regla') is not null
     or to_regprocedure('public.conta_crm_canal_reglas(uuid)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_crm_canal_buzon' and column_name = 'compartido')
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_crm_canal_mensaje' and column_name = 'nuestra')
     or exists (select 1 from vault.secrets where name = 'crm_correo:' || (select id from _p where clave = 'compartido')::text || ':renovacion')
     or not exists (select 1 from pg_constraint where conname = 'conta_crm_canal_buzon_account_id_user_id_key') then
    raise exception 'PRUEBA CW4 · 5: la vuelta atrás dejó cosas del CW4.';
  end if;
  if (select prosrc from pg_proc where oid = 'public._conta_crm_mandar_correo(uuid,text,text)'::regprocedure) like '%compartido%'
     or (select prosrc from pg_proc where oid = 'public.conta_crm_canal_correo_apuntar(uuid,jsonb)'::regprocedure) like '%prospecto%' then
    raise exception 'PRUEBA CW4 · 5: las funciones no volvieron a las de la CW2.';
  end if;
  -- El personal sigue conectado y con sus correos.
  if (select estado from public.conta_crm_canal_buzon where id = (select id from _p where clave = 'personal')) <> 'conectada' then
    raise exception 'PRUEBA CW4 · 5: la vuelta atrás tocó el buzón personal.';
  end if;
  raise notice 'PRUEBA CW4 · 5: bien.';
end $$;

rollback;

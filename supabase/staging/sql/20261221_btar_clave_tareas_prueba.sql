-- supabase/staging/sql/20261221_btar_clave_tareas_prueba.sql
--
-- SOLO STAGING. Prueba de la BTAR (20261221T2200_lzr0vh_btar_clave_tareas), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. Una cuenta inventada con su Bitrix24 conectado, su administradora
-- u y una persona de fuera f. Comprueba: los permisos de las cuatro funciones; que otro portal no se guarda; que al guardar,
-- cambiar y quitar no se mueven url_ref ni escribir_ref; que el estado no enseña la dirección; que uno de fuera ni la ve ni la
-- quita; y que la vuelta atrás quita columnas y funciones.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA BTAR: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

do $$
declare
  u constant uuid := 'b7a20000-0000-4000-8000-000000000001';
  f constant uuid := 'b7a20000-0000-4000-8000-000000000002';
  x constant uuid := 'b7a20000-0000-4000-8000-000000000010';
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  select '00000000-0000-0000-0000-000000000000', i, 'authenticated', 'authenticated', e,
         extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
    from (values (u, 'admin@btar-prueba.test'), (f, 'fuera@btar-prueba.test')) v(i, e);
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (x, 'Prueba BTAR', 'btar-prueba', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at)
  values (u, x, 'admin', true, 'Prueba BTAR', now(), now());
  insert into public.conta_crm (account_id, crm, entorno, portal, conectada_at, conectada_por_name) values (x, 'bitrix24', 'real', 'portal.example', now(), 'Prueba BTAR');
end $$;

-- 1 · Permisos
do $$ begin
  if has_function_privilege('authenticated', 'public.conta_crm_tareas_clave_secreto(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.conta_crm_tareas_clave_guardar(uuid,text,jsonb,text)', 'execute')
     or has_function_privilege('anon', 'public.conta_crm_tareas_clave_quitar(uuid)', 'execute')
     or has_function_privilege('anon', 'public.conta_crm_tareas_clave_estado(uuid)', 'execute') then raise exception 'PRUEBA BTAR · 1: permisos de más'; end if;
  raise notice 'PRUEBA BTAR · 1 OK: la clave solo la lee y la guarda el servidor';
end $$;

-- 2 · Lo que no se guarda
do $$ begin
  begin
    perform public.conta_crm_tareas_clave_guardar('b7a20000-0000-4000-8000-000000000010', 'https://otro.example/rest/1/abc/', '[]', 'x');
    raise exception 'PRUEBA BTAR · 2: ha guardado la de otro portal';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.conta_crm_tareas_clave_guardar('b7a20000-0000-4000-8000-000000000010', 'http://portal.example/rest/1/abc/', '[]', 'x');
    raise exception 'PRUEBA BTAR · 2: ha guardado una dirección que no vale';
  exception when invalid_parameter_value then null; end;
  raise notice 'PRUEBA BTAR · 2 OK: otro portal o una dirección mala no se guardan';
end $$;

-- 3 · Guardar y cambiar, sin mover las otras dos claves
do $$ declare r record; v_ref uuid; x constant uuid := 'b7a20000-0000-4000-8000-000000000010'; begin
  perform public.conta_crm_tareas_clave_guardar(x, 'https://portal.example/rest/1/primera/', '["task"]', 'Prueba BTAR');
  select tareas_ref into v_ref from public.conta_crm where account_id = x;
  perform public.conta_crm_tareas_clave_guardar(x, ' https://PORTAL.example/rest/1/segunda/ ', '["task","im","disk"]', 'Prueba BTAR');
  select * into r from public.conta_crm where account_id = x;
  if r.tareas_ref is null or r.tareas_ref <> v_ref then raise exception 'PRUEBA BTAR · 3: al cambiarla no reutiliza su secreto'; end if;
  if r.url_ref is not null or r.escribir_ref is not null then raise exception 'PRUEBA BTAR · 3: ha tocado otra clave'; end if;
  if public.conta_crm_tareas_clave_secreto(x) <> 'https://PORTAL.example/rest/1/segunda/' then raise exception 'PRUEBA BTAR · 3: no se lee la última'; end if;
  raise notice 'PRUEBA BTAR · 3 OK: se guarda y se cambia, y las otras claves no se mueven';
end $$;

-- 4 · Uno de fuera ni la ve ni la quita
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b7a20000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$ begin
  if public.conta_crm_tareas_clave_estado('b7a20000-0000-4000-8000-000000000010') is not null then raise exception 'PRUEBA BTAR · 4: uno de fuera ve el estado'; end if;
  begin
    perform public.conta_crm_tareas_clave_quitar('b7a20000-0000-4000-8000-000000000010');
    raise exception 'PRUEBA BTAR · 4: uno de fuera la quita';
  exception when insufficient_privilege then null; end;
  raise notice 'PRUEBA BTAR · 4 OK: uno de fuera, nada';
end $$;

-- 5 · La administradora la ve (sin la dirección) y la quita
select set_config('request.jwt.claims', '{"sub":"b7a20000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$ declare e jsonb; x constant uuid := 'b7a20000-0000-4000-8000-000000000010'; begin
  e := public.conta_crm_tareas_clave_estado(x);
  if not (e->>'clave')::boolean or e->>'quien' <> 'Prueba BTAR' or e::text like '%segunda%' then raise exception 'PRUEBA BTAR · 5: estado %', e; end if;
  perform public.conta_crm_tareas_clave_quitar(x);
  if (public.conta_crm_tareas_clave_estado(x)->>'clave')::boolean then raise exception 'PRUEBA BTAR · 5: no se ha quitado'; end if;
end $$;
reset role;
do $$ begin
  if exists (select 1 from vault.secrets where name = 'conta_crm:bitrix24:b7a20000-0000-4000-8000-000000000010:tareas') then raise exception 'PRUEBA BTAR · 5: sigue en Vault'; end if;
  raise notice 'PRUEBA BTAR · 5 OK: la administradora la ve sin la dirección y la quita, también de Vault';
end $$;

-- 6 · La vuelta atrás
\i supabase/vuelta-atras/20261221T2200_lzr0vh_btar_clave_tareas.down.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_crm' and column_name like 'tareas\_%')
     or exists (select 1 from pg_proc where proname like 'conta_crm_tareas_clave%') then raise exception 'PRUEBA BTAR · 6: queda algo'; end if;
  raise notice 'PRUEBA BTAR · 6 OK: la vuelta atrás lo quita todo';
end $$;
rollback;

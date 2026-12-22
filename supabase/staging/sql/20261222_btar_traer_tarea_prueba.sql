-- supabase/staging/sql/20261222_btar_traer_tarea_prueba.sql
--
-- SOLO STAGING. Prueba de la BTAR 0045 (traer una tarea de Bitrix24). Todo en una transacción con ROLLBACK, con una cuenta y
-- datos inventados. Comprueba: permisos; que la tarea entra con sus fechas, pasos, gente y mensajes, en su embudo y con su
-- cliente; que no avisa a nadie; que no entra dos veces; que quitarla archiva y deja volver a traerla; y que, fuera de aquí,
-- los avisos (public._conta_crm_avisar) y la fecha de los comentarios (public._conta_crm_comentario_antes) siguen igual.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA BTAR: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

do $$
declare u constant uuid := 'b7a30000-0000-4000-8000-000000000001'; o constant uuid := 'b7a30000-0000-4000-8000-000000000002';
  x constant uuid := 'b7a30000-0000-4000-8000-000000000010';
  t jsonb := '{"externo_id":"77","titulo":"SOCIEDAD INVENTADA, CONSTITUCION","detalle":"Datos","estado":"pendiente","creado_at":"2026-11-05T10:00:00+01:00","vence_at":"2026-11-12T19:00:00+01:00",
    "responsable":"5","responsable_nombre":"Uno","creador":"6","gente":[{"id":"6","papel":"colaborador"},{"id":"99","papel":"observador"}],"fichas":["company:12"],"nota":"Nota",
    "puntos":[{"lista":"Lista","texto":"Hecho","hecho":true,"hecho_at":"2026-11-06T10:00:00+01:00","hecho_por":"5"},{"lista":"Lista","texto":"Pendiente","hecho":false}],
    "mensajes":[{"id":"1","autor":"5","nombre":"Uno","texto":"Hola","at":"2026-11-05T11:00:00+01:00"},{"id":"2","autor":"99","nombre":"Sin Usuario","texto":"Respuesta","at":"2026-11-05T12:00:00+01:00","respuesta_a":"1"},
                {"id":"3","autor":"0","texto":"Entró alguien","at":"2026-11-05T13:00:00+01:00","sistema":true}],
    "embudo":{"clave":"constitucion","nombre":"Constitución de sociedad","titulo":"Constitución de SOCIEDAD INVENTADA","cliente":"SOCIEDAD INVENTADA","paso":"registro","paso_desde":"2026-12-09T09:00:00+01:00",
      "pasos":[{"clave":"notaria","nombre":"Notaría"},{"clave":"registro","nombre":"Registro Mercantil"},{"clave":"terminada","nombre":"Terminada","cierre":"ganado"}]}}';
  r jsonb; r2 jsonb; f record; n int; v uuid;
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  select '00000000-0000-0000-0000-000000000000', i, 'authenticated', 'authenticated', e, extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')),
         now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '' from (values (u, 'uno@btar-prueba.test'), (o, 'dos@btar-prueba.test')) v(i, e);
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (x, 'Prueba BTAR 2', 'btar-prueba-2', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at)
  values (u, x, 'admin', true, 'Uno', now(), now()), (o, x, 'admin', true, 'Dos', now(), now());
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, user_id) values (x, '5', 'Uno', u), (x, '6', 'Dos', o), (x, '99', 'Sin Usuario', null);

  if has_function_privilege('authenticated', 'public.conta_crm_tarea_traer(uuid,jsonb)', 'execute') or has_function_privilege('anon', 'public.conta_crm_tarea_traer(uuid,jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.conta_crm_tarea_traida_quitar(uuid,text)', 'execute') then raise exception 'PRUEBA BTAR2 · 1: permisos de más'; end if;
  raise notice 'PRUEBA BTAR2 · 1 OK: solo el servidor trae y quita';

  r := public.conta_crm_tarea_traer(x, t);
  if not (r ->> 'nueva')::boolean or (r ->> 'puntos')::int <> 2 or (r ->> 'mensajes')::int <> 3 or (r ->> 'gente_sin_usuario')::int <> 1 or not (r ->> 'cliente_nuevo')::boolean then
    raise exception 'PRUEBA BTAR2 · 2: %', r; end if;
  select ta.creado_at, ta.vence_at, ta.estado, ta.responsable_id, ta.creada_por, rg.paso_desde, pa.clave paso, py.name cliente, rg.party_id = ta.party_id mismo into f
    from public.conta_crm_tarea ta join public.conta_crm_registro rg on rg.id = ta.registro_id join public.conta_crm_paso pa on pa.id = rg.paso_id
    join public.party py on py.id = rg.party_id where ta.id = (r ->> 'tarea')::uuid;
  if f.creado_at <> '2026-11-05T10:00:00+01:00' or f.estado <> 'pendiente' or f.responsable_id <> u or f.creada_por <> o or f.paso <> 'registro'
     or f.paso_desde <> '2026-12-09T09:00:00+01:00' or f.cliente <> 'SOCIEDAD INVENTADA' or not f.mismo then raise exception 'PRUEBA BTAR2 · 2: %', to_jsonb(f); end if;
  raise notice 'PRUEBA BTAR2 · 2 OK: la tarea, su cliente y su ficha en el paso, con sus fechas';

  select count(*) into n from public.conta_crm_comentario c where c.objeto_id = (r ->> 'tarea')::uuid
     and ((c.datos ->> 'bitrix_id' = '1' and c.autor_id = u and c.creado_at = '2026-11-05T11:00:00+01:00')
       or (c.datos ->> 'bitrix_id' = '2' and c.autor_id is null and c.datos ->> 'bitrix_autor' = 'Sin Usuario' and c.respuesta_a is not null)
       or (c.datos ->> 'bitrix_id' = '3' and c.tipo = 'sistema') or c.datos ->> 'accion' = 'traida');
  if n <> 4 or (select count(*) from public.conta_crm_comentario where objeto_id = (r ->> 'tarea')::uuid) <> 4 then raise exception 'PRUEBA BTAR2 · 3: mensajes %', n; end if;
  if (select count(*) from public.conta_crm_tarea_punto where tarea_id = (r ->> 'tarea')::uuid and hecho_por = u and hecho_at = '2026-11-06T10:00:00+01:00') <> 1 then raise exception 'PRUEBA BTAR2 · 3: pasos'; end if;
  raise notice 'PRUEBA BTAR2 · 3 OK: pasos y mensajes con su autor y su fecha';

  if exists (select 1 from public.conta_crm_aviso where account_id = x) then raise exception 'PRUEBA BTAR2 · 4: ha avisado'; end if;
  raise notice 'PRUEBA BTAR2 · 4 OK: no avisa a nadie';

  r2 := public.conta_crm_tarea_traer(x, t);
  if (r2 ->> 'nueva')::boolean or r2 ->> 'tarea' <> r ->> 'tarea' or (select count(*) from public.conta_crm_tarea where account_id = x) <> 1 then raise exception 'PRUEBA BTAR2 · 5: %', r2; end if;
  raise notice 'PRUEBA BTAR2 · 5 OK: no entra dos veces';

  r2 := public.conta_crm_tarea_traida_quitar(x, '77');
  if not (r2 ->> 'quitada')::boolean or not (r2 ->> 'cliente_archivado')::boolean or exists (select 1 from public.conta_crm_registro where account_id = x and archivado_at is null)
     or (select estado from public.conta_crm_tarea where id = (r ->> 'tarea')::uuid) <> 'cancelada' then raise exception 'PRUEBA BTAR2 · 6: %', r2; end if;
  r2 := public.conta_crm_tarea_traer(x, t);
  if not (r2 ->> 'nueva')::boolean or not (r2 ->> 'cliente_nuevo')::boolean then raise exception 'PRUEBA BTAR2 · 6: no se vuelve a traer %', r2; end if;
  raise notice 'PRUEBA BTAR2 · 6 OK: quitarla archiva y deja volver a traerla';

  -- Fuera de aquí, todo igual: una tarea de cada día avisa a su responsable y un comentario lleva la fecha de ahora.
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id) values (x, 'Normal', u) returning id into v;
  insert into public.conta_crm_comentario (account_id, objeto, objeto_id, texto, autor_id, creado_at) values (x, 'tarea', v, 'Hola', o, '2020-01-01');
  if (select count(*) from public.conta_crm_aviso where account_id = x and user_id = u and objeto_id = v) <> 2 then raise exception 'PRUEBA BTAR2 · 7: ya no avisa'; end if;
  if exists (select 1 from public.conta_crm_comentario where objeto_id = v and creado_at < '2026-01-01') then raise exception 'PRUEBA BTAR2 · 7: respeta fechas de cualquiera'; end if;
  raise notice 'PRUEBA BTAR2 · 7 OK: los avisos y las fechas de cada día siguen igual';
end $$;
rollback;

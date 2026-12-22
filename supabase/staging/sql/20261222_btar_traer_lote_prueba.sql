-- supabase/staging/sql/20261222_btar_traer_lote_prueba.sql
--
-- SOLO STAGING. Prueba de la BTAR 0200 (public.conta_crm_tarea_traer). En una transacción con ROLLBACK y con datos inventados:
-- la subtarea cuelga de su madre; al dar de alta a quien faltaba, volver a traer le pone la tarea sin avisar ni duplicar
-- mensajes; y no se toca lo que alguien puso en Sumied ni una tarea hecha.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA BTAR: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

do $$
declare u constant uuid := 'b7a40000-0000-4000-8000-000000000001'; o constant uuid := 'b7a40000-0000-4000-8000-000000000002';
  x constant uuid := 'b7a40000-0000-4000-8000-000000000010';
  t jsonb := '{"externo_id":"77","titulo":"Madre","estado":"pendiente","creado_at":"2026-11-05T10:00:00+01:00","responsable":"99","creador":"6","gente":[{"id":"99","papel":"observador"},{"id":"5","papel":"colaborador"}],
    "mensajes":[{"id":"1","autor":"99","nombre":"Sin Usuario","texto":"Hola","at":"2026-11-05T11:00:00+01:00"}]}';
  r jsonb; h jsonb; r2 jsonb; n int;
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  select '00000000-0000-0000-0000-000000000000', i, 'authenticated', 'authenticated', e, extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')),
         now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '' from (values (u, 'uno@btar-prueba.test'), (o, 'dos@btar-prueba.test')) v(i, e);
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (x, 'Prueba BTAR 2', 'btar-prueba-3', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at)
  values (u, x, 'admin', true, 'Uno', now(), now()), (o, x, 'admin', true, 'Dos', now(), now());
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, user_id) values (x, '5', 'Uno', u), (x, '6', 'Dos', o), (x, '99', 'Sin Usuario', null);

  r := public.conta_crm_tarea_traer(x, t);
  h := public.conta_crm_tarea_traer(x, '{"externo_id":"78","padre":"77","titulo":"Hija","responsable":"99","estado":"hecha","hecha_at":"2026-11-06T10:00:00+01:00"}');
  if (select padre_id from public.conta_crm_tarea where id = (h ->> 'tarea')::uuid) is distinct from (r ->> 'tarea')::uuid or not (h ->> 'con_madre')::boolean then raise exception 'PRUEBA BTAR3 · 1: %', h; end if;
  raise notice 'PRUEBA BTAR3 · 1 OK: la subtarea cuelga de su madre';

  select count(*) into n from public.conta_crm_comentario where objeto_id = (r ->> 'tarea')::uuid and tipo = 'mensaje';
  r2 := public.conta_crm_tarea_traer(x, t);
  if (r2 ->> 'nueva')::boolean or (r2 ->> 'responsable_puesto')::boolean or (r2 ->> 'con_responsable')::boolean then raise exception 'PRUEBA BTAR3 · 2: %', r2; end if;
  -- Llega el usuario que faltaba (aquí, el mismo de «Uno»).
  update public.conta_crm_bitrix_usuario set user_id = u where account_id = x and bitrix_id = '99';
  r2 := public.conta_crm_tarea_traer(x, t);
  if not (r2 ->> 'responsable_puesto')::boolean or (select responsable_id from public.conta_crm_tarea where id = (r ->> 'tarea')::uuid) <> u then raise exception 'PRUEBA BTAR3 · 2: %', r2; end if;
  if (select count(*) from public.conta_crm_comentario where objeto_id = (r ->> 'tarea')::uuid and tipo = 'mensaje') <> n then raise exception 'PRUEBA BTAR3 · 2: repite mensajes'; end if;
  if exists (select 1 from public.conta_crm_aviso where account_id = x) then raise exception 'PRUEBA BTAR3 · 2: ha avisado'; end if;
  raise notice 'PRUEBA BTAR3 · 2 OK: al llegar su usuario coge la tarea, sin avisar ni repetir mensajes';

  update public.conta_crm_tarea set responsable_id = o where id = (r ->> 'tarea')::uuid;
  perform public.conta_crm_tarea_traer(x, t);
  r2 := public.conta_crm_tarea_traer(x, '{"externo_id":"78","padre":"77","titulo":"Hija","responsable":"99"}');
  if (select responsable_id from public.conta_crm_tarea where id = (r ->> 'tarea')::uuid) <> o or (r2 ->> 'responsable_puesto')::boolean then raise exception 'PRUEBA BTAR3 · 3: toca lo de Sumied'; end if;
  raise notice 'PRUEBA BTAR3 · 3 OK: no toca lo puesto en Sumied ni una tarea hecha';
end $$;
rollback;

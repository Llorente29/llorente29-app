-- supabase/staging/sql/20270101_s22trm_interruptor_crm_prueba.sql
--
-- SOLO STAGING. Prueba del interruptor «CRM» por cuenta (20270101T1150). Todo en una transacción con ROLLBACK. Usuarios,
-- cuentas y nombres inventados.
--   1. Quien no es administrador de la plataforma no lo enciende.
--   2. Una empresa sin Contabilidad: apagado de serie, se enciende solo, y queda quién y por qué.
--   3. Apagar Contabilidad no apaga el CRM; Impuestos sigue pidiendo Contabilidad.
--   4. Un despacho: encendido de serie sin fila; se apaga y queda su fila.
--   5. La vuelta atrás, y otra vez delante.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

\i supabase/migrations/20270101T1150_s22trm_interruptor_crm.sql

do $$
declare
  v_plat constant uuid := 'c4f00000-0000-4000-8000-0000000000a1';
  v_otro constant uuid := 'c4f00000-0000-4000-8000-0000000000a2';
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.correo, extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
  from (values (v_plat, 'prueba.plataforma@crm-prueba.test'), (v_otro, 'prueba.otro@crm-prueba.test')) as u(id, correo);
  insert into public.platform_admins (user_id, full_name, role, active) values (v_plat, 'Plataforma de prueba CRM', 'admin', true);
  insert into public.accounts (id, name, slug, status, country, created_by, business_type, product_brand, tax_advisor_since) values
    ('c4f00000-0000-4000-8000-0000000000c1', 'Tienda Inventada CRM', 'crm-tienda-inventada', 'active', 'ES', v_plat, 'otra_actividad', 'contabilidad', null),
    ('c4f00000-0000-4000-8000-0000000000c2', 'Despacho Inventado CRM', 'crm-despacho-inventado', 'active', 'ES', v_plat, 'otra_actividad', 'contabilidad', now());
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c4f00000-0000-4000-8000-0000000000a2', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_interruptor_cambiar('c4f00000-0000-4000-8000-0000000000c1', 'conta_crm', true, 'Intento sin permiso');
    raise exception 'PRUEBA CRM · 1: quien no es administrador de la plataforma ha encendido el CRM.';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public._conta_crm_de_serie('c4f00000-0000-4000-8000-0000000000c2');
    raise exception 'PRUEBA CRM · 1: la función interna se puede llamar desde fuera.';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c4f00000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare
  c1 constant uuid := 'c4f00000-0000-4000-8000-0000000000c1';
  c2 constant uuid := 'c4f00000-0000-4000-8000-0000000000c2';
  r jsonb; f jsonb; n int;
begin
  -- 2 · La empresa, sin Contabilidad.
  r := public.conta_interruptores_de_cuenta(c1);
  f := r->'interruptores'->3;
  if jsonb_array_length(r->'interruptores') <> 5 or f->>'clave' <> 'conta_crm' or (f->>'encendida')::boolean or (f->>'existe')::boolean then
    raise exception 'PRUEBA CRM · 2: la ficha de la empresa no enseña el CRM apagado, el cuarto de cinco: %', r;
  end if;
  r := public.conta_interruptor_cambiar(c1, 'conta_crm', true, 'Contrata solo el CRM');
  if r->'cambiados' <> '[{"clave":"conta_crm","de":false,"a":true}]'::jsonb then raise exception 'PRUEBA CRM · 2: no se ha encendido: %', r; end if;
  f := public.conta_interruptores_de_cuenta(c1)->'interruptores'->3;
  if not (f->>'encendida')::boolean or f->>'quien' <> 'Plataforma de prueba CRM' or f->>'motivo' <> 'Contrata solo el CRM' then
    raise exception 'PRUEBA CRM · 2: encendido, pero no dice quién o por qué: %', f;
  end if;
  raise notice 'PRUEBA CRM · 1 y 2: solo la plataforma lo cambia; una empresa contrata el CRM sin Contabilidad, con quién y por qué.';

  -- 3 · Contabilidad va por su lado.
  begin
    perform public.conta_interruptor_cambiar(c1, 'conta_impuestos', true, 'Probar');
    raise exception 'PRUEBA CRM · 3: se ha encendido «Impuestos» sin Contabilidad.';
  exception when invalid_parameter_value then
    if sqlerrm <> 'Enciende antes la contabilidad.' then raise; end if;
  end;
  perform public.conta_interruptor_cambiar(c1, 'conta', true, 'Ahora también la contabilidad');
  r := public.conta_interruptor_cambiar(c1, 'conta', false, 'Deja la contabilidad');
  if jsonb_array_length(r->'cambiados') <> 1 or not (public.conta_interruptores_de_cuenta(c1)->'interruptores'->3->>'encendida')::boolean then
    raise exception 'PRUEBA CRM · 3: apagar la contabilidad ha apagado el CRM: %', r;
  end if;
  raise notice 'PRUEBA CRM · 3: apagar Contabilidad no apaga el CRM; Impuestos sigue pidiéndola.';

  -- 4 · El despacho.
  f := public.conta_interruptores_de_cuenta(c2)->'interruptores'->3;
  if not (f->>'encendida')::boolean or (f->>'existe')::boolean then raise exception 'PRUEBA CRM · 4: un despacho no lo tiene encendido de serie: %', f; end if;
  r := public.conta_interruptor_cambiar(c2, 'conta_crm', true, 'Ya estaba');
  if jsonb_array_length(r->'cambiados') <> 0 then raise exception 'PRUEBA CRM · 4: encender lo encendido cambia algo: %', r; end if;
  r := public.conta_interruptor_cambiar(c2, 'conta_crm', false, 'No lo quiere');
  f := public.conta_interruptores_de_cuenta(c2)->'interruptores'->3;
  if r->'cambiados' <> '[{"clave":"conta_crm","de":true,"a":false}]'::jsonb or (f->>'encendida')::boolean or not (f->>'existe')::boolean then
    raise exception 'PRUEBA CRM · 4: el despacho no lo puede apagar: % · %', r, f;
  end if;
  raise notice 'PRUEBA CRM · 4: un despacho lo tiene de serie, y se puede apagar.';
end $$;
reset role;

-- ── 5 · La vuelta atrás, y otra vez delante ────────────────────────────────
\i supabase/vuelta-atras/20270101T1150_s22trm_interruptor_crm.down.sql
do $$ begin
  if to_regprocedure('public._conta_crm_de_serie(uuid)') is not null
     or pg_get_functiondef('public.conta_interruptor_cambiar(uuid,text,boolean,text)'::regprocedure) like '%conta_crm%'
     or pg_get_functiondef('public.conta_interruptores_de_cuenta(uuid)'::regprocedure) like '%conta_crm%' then
    raise exception 'PRUEBA CRM · 5: la vuelta atrás no deja las funciones como estaban.';
  end if;
  if (select count(*) from public.feature_flags where feature_key = 'conta_crm' and account_id::text like 'c4f00000%') <> 2 then
    raise exception 'PRUEBA CRM · 5: la vuelta atrás ha borrado filas.';
  end if;
end $$;
\i supabase/migrations/20270101T1150_s22trm_interruptor_crm.sql
do $$ begin raise notice 'PRUEBA CRM · 5: la vuelta atrás deja las dos funciones como estaban y no borra nada; y otra vez delante.'; end $$;

rollback;

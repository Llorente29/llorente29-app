-- supabase/staging/sql/20270101_certificado_qbo_prueba.sql
--
-- SOLO STAGING. Prueba de 20270101T1700 (rama claude/project-thread-173p4y), que el ensayo pone delante en la misma sesión. Todo en ROLLBACK y con un
-- «certificado» que es texto inventado: la cuenta con el id de QBO se crea dentro de la transacción y se va con ella.
--   1. La cuenta de QBO guarda el suyo, cifrado y con permiso solo para quien lo sube. 2. Quien no es administrador, no. 3. Otra cuenta cualquiera, no, y dice por qué.
--   4. Como usuario: la pantalla dice que en esta cuenta no se puede, y nadie llama a guardar desde el navegador. 5. La vuelta atrás lo deja como estaba.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', 'f4e8032d-510a-4e57-914c-4b67732d8655', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA certificado: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cert_cuenta_admite_vault(uuid)') is null then raise exception 'PRUEBA certificado · 0: falta la 20270101T1700 delante.'; end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '', true);
create temp table _m on commit drop as select json_build_object('cert', replace('-----BEGIN #-----', '#', 'CERTIFICATE') || repeat('INVENTADO', 8),
    'key', replace('-----BEGIN PRIVATE #-----', '#', 'KEY') || repeat('INVENTADO', 8))::text as material,
  jsonb_build_object('subject_name', 'GESTORIA INVENTADA SL', 'subject_tax_id_hash', repeat('a', 64), 'subject_tax_id_tail', '00X', 'issuer', 'Emisor de prueba', 'serial', '0a',
    'valid_from', now() - interval '1 day', 'valid_to', now() + interval '300 days', 'fingerprint_sha256', repeat('e', 63) || '7', 'kind', 'legal_representative') as ficha;
insert into public.accounts (id, name, slug) values ('f4e8032d-510a-4e57-914c-4b67732d8655', 'Prueba certificado (no es QBO)', 'prueba-certificado-173p4y');
insert into public.user_profiles (user_id, account_id, role, active, display_name)
values ('c0e20000-0000-4000-8000-0000000000e1', 'f4e8032d-510a-4e57-914c-4b67732d8655', 'admin', true, 'Administradora de prueba');

do $$
declare q constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; yo constant uuid := 'c0e20000-0000-4000-8000-0000000000e1'; otra constant uuid := 'c0e20000-0000-4000-8000-0000000000e0';
  m text; f jsonb; v jsonb; c public.tax_certificate; n int; v_msg text;
begin
  select material, ficha into m, f from _m;
  -- 1
  v := public.conta_cert_guardar(yo, q, f, m);
  select * into c from public.tax_certificate where id = (v->>'id')::uuid;
  if c.owner_account_id <> q or c.storage <> 'vault' or c.status <> 'active' or c.vault_secret_id is null then raise exception 'PRUEBA certificado · 1: la ficha queda %', to_jsonb(c) - 'subject_tax_id_hash'; end if;
  if not exists (select 1 from vault.decrypted_secrets s where s.id = c.vault_secret_id and s.decrypted_secret = m) then raise exception 'PRUEBA certificado · 1: lo guardado no es lo que se subió.'; end if;
  select count(*) into n from public.tax_certificate_grant g where g.certificate_id = c.id and g.permission = 'file' and g.revoked_at is null;
  if n <> 1 then raise exception 'PRUEBA certificado · 1: tenía que poder presentar solo quien lo sube, y pueden %.', n; end if;
  -- 2
  v_msg := null;
  begin perform public.conta_cert_guardar(gen_random_uuid(), q, f || jsonb_build_object('fingerprint_sha256', repeat('f', 64)), m); exception when others then v_msg := sqlerrm; end;
  if v_msg is distinct from 'Solo un administrador de la cuenta puede subir un certificado.' then raise exception 'PRUEBA certificado · 2: %', v_msg; end if;
  -- 3
  insert into public.user_profiles (user_id, account_id, role, active, display_name) values (yo, otra, 'admin', true, 'Administradora de prueba')
  on conflict (user_id, account_id) do update set role = 'admin', active = true;
  v_msg := null;
  begin perform public.conta_cert_guardar(yo, otra, f || jsonb_build_object('fingerprint_sha256', repeat('f', 64)), m); exception when others then v_msg := sqlerrm; end;
  if v_msg is null or v_msg not like '%solo se guardan en las cuentas autorizadas una a una. No se ha guardado nada.' then raise exception 'PRUEBA certificado · 3: %', v_msg; end if;
  if not public.conta_cert_cuenta_admite_vault('51ad1792-6629-4ef7-833a-b57b09a86710') or public.conta_cert_cuenta_admite_vault(null) then raise exception 'PRUEBA certificado · 3b: Foodint sí y sin cuenta no.'; end if;
end $$;

-- 4
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ declare v jsonb; v_estado text; begin
  v := public.conta_impuesto_certificados_ver('c0e20000-0000-4000-8000-0000000000e3');
  if (v->>'puede_subir')::boolean or v->>'por_que_no_subir' not like '%una a una%' then raise exception 'PRUEBA certificado · 4: la pantalla dice %', v->'por_que_no_subir'; end if;
  begin perform public.conta_cert_guardar(gen_random_uuid(), gen_random_uuid(), '{}', 'x'); exception when others then v_estado := sqlstate; end;
  if v_estado is distinct from '42501' then raise exception 'PRUEBA certificado · 4b: un usuario no guarda directamente, y contesta %.', v_estado; end if;
end $$;
reset role;

-- 5
\i supabase/vuelta-atras/20270101T1700_173p4y_certificado_qbo.down.sql
do $$ begin
  if to_regprocedure('public.conta_cert_cuenta_admite_vault(uuid)') is not null
     or (select md5(prosrc) from pg_proc where oid = 'public.conta_cert_guardar(uuid,uuid,jsonb,text)'::regprocedure) <> 'adc4eef1894bef8b693e5f909884ea59'
     or (select md5(prosrc) from pg_proc where oid = 'public.conta_impuesto_certificados_ver(uuid)'::regprocedure) <> '5250148a06a1eae9814b1ed046b383ac' then
    raise exception 'PRUEBA certificado · 5: la vuelta atrás no lo deja como estaba.'; end if;
  raise notice 'PRUEBA certificado: comprobaciones en verde';
end $$;
rollback;

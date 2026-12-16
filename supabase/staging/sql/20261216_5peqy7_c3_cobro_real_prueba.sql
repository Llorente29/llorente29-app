-- supabase/staging/sql/20261216_5peqy7_c3_cobro_real_prueba.sql
--
-- SOLO STAGING. Prueba del C3 (20261216T1830_5peqy7_c3_cobro_real), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Con datos inventados (T11):
--   1. El cobro real nace apagado; sin clave no se enciende; con clave, solo un administrador de la plataforma lo enciende
--      (la cuenta no); la cuenta sí lo apaga. Cada paso queda en el registro.
--   2. La clave de cobro va en Vault aparte de la de solo lectura; el secreto de cobro solo la da con el cobro real
--      encendido; quitarla apaga el cobro real y borra el secreto.
--   3. Lo que sale a GoCardless lleva el día de cargo de cada cliente (y el del mes si no tiene) y su cliente de GoCardless;
--      un día 31 en febrero se queda en el último del mes.
--   4. Unir un cargo que ya estaba: la nota queda enviada con ese cargo y lo dice en su historia.
--   5. La pantalla dice si el cobro real está encendido y si hay clave.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA C3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cobro_real_poner(uuid,boolean,text)') is null then raise exception 'PRUEBA C3 · 0: falta la 1830 delante.'; end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.role', 'service_role', true);

do $$
declare
  a uuid := 'c3a00000-0000-4000-8000-000000000001';
  e uuid := 'c3a00000-0000-4000-8000-000000000002';
  p1 uuid; p2 uuid; j jsonb; ok boolean; v_ref uuid; v_tok text; r1 uuid;
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba C3', 'prueba-c3');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Autónoma de Prueba C3', 'self_employed');
  insert into public.party (account_id, name) values (a, 'Alfa Inventado C3') returning id into p1;
  insert into public.party (account_id, name) values (a, 'Beta Inventado C3') returning id into p2;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id) values (e, p1, a, 1, 'CU0000C3ALFA'), (e, p2, a, 2, 'CU0000C3BETA');
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado) values (e, 'MD0000C3ALFA', a, 'CU0000C3ALFA', 'active'), (e, 'MD0000C3BETA', a, 'CU0000C3BETA', 'active');
  perform public.conta_gocardless_guardar_conexion(e, 'real', 'token-de-lectura-inventado-c3', 'Prueba');

  -- 1 · Apagado de serie; sin clave no se enciende.
  if (select cobro_real from public.conta_cobro_gocardless where company_id = e) then raise exception 'PRUEBA C3 · 1a: nace encendido.'; end if;
  begin perform public.conta_cobro_real_poner(e, true, 'Prueba'); ok := false; exception when insufficient_privilege or invalid_parameter_value then ok := true; end;
  if not ok then raise exception 'PRUEBA C3 · 1b: se enciende sin clave ni permiso.'; end if;

  -- 2 · La clave de cobro, aparte en Vault.
  j := public.conta_gocardless_guardar_clave_cobro(e, 'token-de-cobro-inventado-c3', 'Prueba');
  select cobro_token_ref into v_ref from public.conta_cobro_gocardless where company_id = e;
  if v_ref is null or v_ref = (select token_ref from public.conta_cobro_gocardless where company_id = e) then raise exception 'PRUEBA C3 · 2a: la clave de cobro no va aparte.'; end if;
  if (select name from vault.secrets where id = v_ref) <> 'conta_gocardless_cobro:' || e then raise exception 'PRUEBA C3 · 2b: nombre del secreto.'; end if;
  select token into v_tok from public.conta_gocardless_secreto_cobro(e);
  if v_tok is not null then raise exception 'PRUEBA C3 · 2c: da la clave con el cobro real apagado.'; end if;
  -- La lectura sigue con su token.
  if (select token from public.conta_gocardless_secreto(e)) <> 'token-de-lectura-inventado-c3' then raise exception 'PRUEBA C3 · 2d: la lectura pierde su token.'; end if;

  -- 1c · Con clave, la cuenta (un usuario cualquiera) no enciende: solo un administrador de la plataforma.
  begin perform public.conta_cobro_real_poner(e, true, 'Prueba'); ok := false; exception when insufficient_privilege then ok := true; end;
  if not ok and not public._conta_es_admin_plataforma() then raise exception 'PRUEBA C3 · 1c: lo enciende quien no es Julio.'; end if;
  -- Encendido «como Julio»: directo en la tabla (en staging no hay sesión de administrador de la plataforma).
  update public.conta_cobro_gocardless set cobro_real = true, cobro_real_at = now(), cobro_real_por_name = 'Prueba' where company_id = e;
  select token into v_tok from public.conta_gocardless_secreto_cobro(e);
  if v_tok is distinct from 'token-de-cobro-inventado-c3' then raise exception 'PRUEBA C3 · 2e: encendido, no da la clave de cobro.'; end if;
  j := public.conta_cobro_real_estado(e);
  -- Sin sesión de la cuenta, el estado no se enseña (null) salvo a un administrador de la plataforma.
  if j is not null and not public._conta_es_admin_plataforma() then raise exception 'PRUEBA C3 · 5a: el estado se enseña sin permiso.'; end if;

  -- 3 · El día de cargo de cada cliente.
  perform public.conta_cobro_guardar(e, '2027-01', jsonb_build_array(
    jsonb_build_object('clave', 'recibo:' || e || ':' || p1 || ':2027-01', 'party_id', p1, 'lineas', '[{"concepto":"Cuota"}]'::jsonb, 'total_cent', 5300, 'cobrar_cent', 5300),
    jsonb_build_object('clave', 'recibo:' || e || ':' || p2 || ':2027-01', 'party_id', p2, 'lineas', '[{"concepto":"Cuota"}]'::jsonb, 'total_cent', 2120, 'cobrar_cent', 2120)), '[]'::jsonb, 'Prueba');
  update public.conta_cobro_mes set cargo_el = date '2027-01-04' where company_id = e and mes = '2027-01';
  update public.conta_recibo set decision = 'aprobado' where company_id = e and mes = '2027-01';
  perform public.conta_notas_emitir(e, '2027-01', 'Prueba');
  insert into public.conta_cobro_dia_cargo (company_id, party_id, account_id, dia, origen) values (e, p2, a, 11, 'Prueba');
  j := public.conta_cobro_para_enviar(e, '2027-01');
  if jsonb_array_length(j) <> 2 then raise exception 'PRUEBA C3 · 3a: %', j; end if;
  if (select x->>'cargo_el' from jsonb_array_elements(j) x where (x->>'party_id')::uuid = p1) <> '2027-01-04' then raise exception 'PRUEBA C3 · 3b: sin día propio, no va el del mes: %', j; end if;
  if (select x->>'cargo_el' from jsonb_array_elements(j) x where (x->>'party_id')::uuid = p2) <> '2027-01-11' then raise exception 'PRUEBA C3 · 3c: no va su día: %', j; end if;
  if (select x->>'gc_cliente_id' from jsonb_array_elements(j) x where (x->>'party_id')::uuid = p2) <> 'CU0000C3BETA' then raise exception 'PRUEBA C3 · 3d: falta su cliente de GoCardless.'; end if;
  -- Un 31 en febrero: el último día del mes.
  update public.conta_cobro_dia_cargo set dia = 31 where company_id = e and party_id = p2;
  perform public.conta_cobro_guardar(e, '2027-02', jsonb_build_array(
    jsonb_build_object('clave', 'recibo:' || e || ':' || p2 || ':2027-02', 'party_id', p2, 'lineas', '[{"concepto":"Cuota"}]'::jsonb, 'total_cent', 2120, 'cobrar_cent', 2120)), '[]'::jsonb, 'Prueba');
  update public.conta_recibo set decision = 'aprobado' where company_id = e and mes = '2027-02';
  perform public.conta_notas_emitir(e, '2027-02', 'Prueba');
  j := public.conta_cobro_para_enviar(e, '2027-02');
  if j->0->>'cargo_el' <> '2027-02-28' then raise exception 'PRUEBA C3 · 3e: el 31 de febrero: %', j; end if;

  -- 4 · Unir un cargo que ya estaba.
  select id into r1 from public.conta_recibo where company_id = e and party_id = p1 and mes = '2027-01';
  perform public.conta_cobro_unido(r1, 'PM0000C3SUELTO', 'pending_submission', date '2027-01-04', 'MD0000C3ALFA', 'real', null, 'Prueba');
  if (select gc_cobro_id from public.conta_recibo where id = r1) <> 'PM0000C3SUELTO' or (select estado from public.conta_recibo where id = r1) = 'preparado' then
    raise exception 'PRUEBA C3 · 4a: la nota no queda unida al cargo.';
  end if;
  if not exists (select 1 from public.conta_recibo_evento where recibo_id = r1 and tipo = 'cargo_unido') then raise exception 'PRUEBA C3 · 4b: no lo dice en su historia.'; end if;
  if jsonb_array_length(public.conta_cobro_para_enviar(e, '2027-01')) <> 1 then raise exception 'PRUEBA C3 · 4c: la unida vuelve a salir.'; end if;

  -- 2f · Quitar la clave apaga el cobro real y borra el secreto.
  j := public.conta_gocardless_quitar_clave_cobro(e, 'Prueba');
  if (select cobro_real or cobro_token_ref is not null from public.conta_cobro_gocardless where company_id = e) then raise exception 'PRUEBA C3 · 2f: sigue encendido o con clave.'; end if;
  if exists (select 1 from vault.secrets where id = v_ref) then raise exception 'PRUEBA C3 · 2g: el secreto sigue en Vault.'; end if;
  if (select count(*) from public.conta_cobro_real_registro where company_id = e) < 2 then raise exception 'PRUEBA C3 · 1d: el registro no apunta.'; end if;

  -- 5 · La pantalla: sin sesión, nada.
  j := public.conta_pantalla_cobro(a, e, '2027-01');
  if j->'conexion' is not null and j->'conexion' <> 'null'::jsonb then raise exception 'PRUEBA C3 · 5b: la conexión se enseña sin sesión.'; end if;
end $$;

-- 7 · Como usuario de otra cuenta: no enciende ni apaga, no ve el estado, no lee la clave de cobro ni la guarda.
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c3a00000-0000-4000-8000-0000000000ff"}', true);
select set_config('request.jwt.claim.sub', 'c3a00000-0000-4000-8000-0000000000ff', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
do $$ declare ok boolean; begin
  begin perform public.conta_cobro_real_poner('c3a00000-0000-4000-8000-000000000002', false, 'Intruso'); ok := false; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'PRUEBA C3 · 7a: otra cuenta apaga el cobro real.'; end if;
  begin perform public.conta_gocardless_quitar_clave_cobro('c3a00000-0000-4000-8000-000000000002', 'Intruso'); ok := false; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'PRUEBA C3 · 7b: otra cuenta quita la clave.'; end if;
  if public.conta_cobro_real_estado('c3a00000-0000-4000-8000-000000000002') is not null then raise exception 'PRUEBA C3 · 7c: otra cuenta ve el estado.'; end if;
  begin perform * from public.conta_gocardless_secreto_cobro('c3a00000-0000-4000-8000-000000000002'); ok := false; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'PRUEBA C3 · 7d: un usuario lee la clave de cobro.'; end if;
  begin perform public.conta_gocardless_guardar_clave_cobro('c3a00000-0000-4000-8000-000000000002', 'x', 'Intruso'); ok := false; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'PRUEBA C3 · 7e: un usuario guarda una clave de cobro sin pasar por el servidor.'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.role', 'service_role', true);

-- 6 · La vuelta atrás, con una empresa con clave de cobro y el cobro real encendido: se borra su secreto, y las funciones
--     vuelven a las de antes.
do $$ begin
  perform public.conta_gocardless_guardar_clave_cobro('c3a00000-0000-4000-8000-000000000002', 'token-de-cobro-inventado-c3-bis', 'Prueba');
  update public.conta_cobro_gocardless set cobro_real = true where company_id = 'c3a00000-0000-4000-8000-000000000002';
end $$;
\i supabase/vuelta-atras/20261216T1830_5peqy7_c3_cobro_real.down.sql
do $$ begin
  if pg_get_functiondef('public.conta_cobro_para_enviar(uuid,text)'::regprocedure) like '%conta_cobro_dia_cargo%'
     or pg_get_functiondef('public.conta_pantalla_cobro(uuid,uuid,text)'::regprocedure) like '%cobro_real%' then
    raise exception 'PRUEBA C3 · 6a: la vuelta atrás no deja las funciones como estaban.';
  end if;
  if to_regprocedure('public.conta_cobro_real_poner(uuid,boolean,text)') is not null or to_regclass('public.conta_cobro_dia_cargo') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_cobro_gocardless' and column_name like 'cobro%') then
    raise exception 'PRUEBA C3 · 6b: queda algo del C3.';
  end if;
  if exists (select 1 from vault.secrets where name = 'conta_gocardless_cobro:c3a00000-0000-4000-8000-000000000002') then
    raise exception 'PRUEBA C3 · 6c: la clave de cobro se queda en Vault.';
  end if;
  raise notice 'PRUEBA C3: todo en verde.';
end $$;
rollback;

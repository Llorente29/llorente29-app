-- supabase/staging/sql/20261219_ren2_pasar_libros_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la 1800 (REN2, conta_renta_pasar_libros), que el ensayo pone delante.
-- Todo en una transacción con ROLLBACK, datos INVENTADOS (T11). Cuenta A de la semilla C01 (usuaria a1) y la B (b1):
--   1 · primera vez: crea la declaración (individual, borrador) y una fila por actividad y casilla distinta de cero;
--   2 · lo tecleado a mano no se toca y la segunda vez sustituye solo lo suyo (origen sumied), sin duplicar declaración;
--   3 · empresa sin ficha de cliente, de otro despacho, declaración presentada y casilla no válida: error.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA REN2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_renta_pasar_libros(uuid,uuid,integer,jsonb)') is null then raise exception 'PRUEBA REN2 · 0: falta la 1800 delante.'; end if;
end $$;

\i supabase/migrations/20261219T1800_ren2_pasar_libros_a_renta.sql

do $$
declare
  v_a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_b uuid; v_c1 uuid; v_c2 uuid; v_c3 uuid; v_p1 uuid; v_p3 uuid; r jsonb; n int; v_m text;
begin
  select a.id into v_b from public.accounts a where a.id <> v_a order by a.id limit 1;
  insert into public.company (account_id, legal_name, entity_kind) values (v_a, 'AUTONOMO INVENTADO UNO', 'self_employed') returning id into v_c1;
  insert into public.company (account_id, legal_name, entity_kind) values (v_a, 'AUTONOMO INVENTADO SIN FICHA', 'self_employed') returning id into v_c2;
  insert into public.company (account_id, legal_name, entity_kind) values (v_b, 'AUTONOMO INVENTADO OTRO', 'self_employed') returning id into v_c3;
  insert into public.party (account_id, name, source, created_by_name) values (v_a, 'CLIENTE INVENTADO UNO', 'manual', 'prueba') returning id into v_p1;
  insert into public.party (account_id, name, source, created_by_name) values (v_b, 'CLIENTE INVENTADO OTRO', 'manual', 'prueba') returning id into v_p3;
  insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id, party_id) values
    (v_a, '9811', 'sumied', v_c1, v_p1), (v_a, '9812', 'sumied', v_c2, null), (v_b, '9813', 'sumied', v_c3, v_p3);
  perform set_config('ren2.c1', v_c1::text, true); perform set_config('ren2.c2', v_c2::text, true); perform set_config('ren2.c3', v_c3::text, true);
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare
  va constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c1 uuid := current_setting('ren2.c1')::uuid; r jsonb; n int; v_m text;
  act constant jsonb := '[{"actividad_id":"e0000000-0000-4000-8000-000000000001","nombre":"Act A","modalidad":"simplificada","casillas":{"0171":1000000,"0186":0,"0180":5}},{"actividad_id":null,"nombre":"B","modalidad":"normal","casillas":{"0171":200}}]';
begin
  r := public.conta_renta_pasar_libros(va, c1, 2025, act);
  if (r ->> 'creada')::boolean is not true or (r ->> 'casillas')::int <> 3 then raise exception 'PRUEBA REN2 (1): %', r; end if;
  insert into public.conta_renta_dato (account_id, declaracion_id, fuente, casilla, importe_cents, origen)
    values ('c01a0000-0000-4000-8000-00000000000a', (r ->> 'declaracion_id')::uuid, 'otro', '0171', 7, 'manual');
  r := public.conta_renta_pasar_libros(va, c1, 2025, '[{"actividad_id":"e0000000-0000-4000-8000-000000000001","nombre":"Act A","modalidad":"simplificada","casillas":{"0171":900}}]');
  if (r ->> 'creada')::boolean or (r ->> 'sustituidas')::int <> 3 then raise exception 'PRUEBA REN2 (2a): %', r; end if;
  select count(*) into n from public.conta_renta_dato where declaracion_id = (r ->> 'declaracion_id')::uuid and origen = 'sumied'; if n <> 1 then raise exception 'PRUEBA REN2 (2b): % filas sumied', n; end if;
  select count(*) into n from public.conta_renta_dato where declaracion_id = (r ->> 'declaracion_id')::uuid and origen = 'manual'; if n <> 1 then raise exception 'PRUEBA REN2 (2c): lo manual se tocó'; end if;
  select count(*) into n from public.conta_renta_declaracion where account_id = va and ejercicio = 2025 and titular_party_id = (select party_id from public.conta_despacho_empresa where company_id = c1); if n <> 1 then raise exception 'PRUEBA REN2 (2d): % declaraciones', n; end if;

  select count(*) into n from public.conta_renta_dato where declaracion_id = (r ->> 'declaracion_id')::uuid and origen = 'sumied' and fuente = 'actividad' and casilla = '0171' and importe_cents = 900
     and origen_ref = 'ren1:' || c1::text || ':e0000000-0000-4000-8000-000000000001' and detalle ->> 'actividad' = 'Act A';
  if n <> 1 then raise exception 'PRUEBA REN2 (2e): fila sumied sin su fuente, importe u origen_ref'; end if;
  select count(*) into n from public.conta_renta_declaracion where id = (r ->> 'declaracion_id')::uuid and modalidad = 'individual' and estado = 'borrador';
  if n <> 1 then raise exception 'PRUEBA REN2 (2f): la declaración creada debía ser individual y en borrador'; end if;
  update public.conta_renta_declaracion set estado = 'calculada' where id = (r ->> 'declaracion_id')::uuid;
  perform public.conta_renta_pasar_libros(va, c1, 2025, '[]');
  select count(*) into n from public.conta_renta_declaracion where id = (r ->> 'declaracion_id')::uuid and estado = 'datos_completos';
  if n <> 1 then raise exception 'PRUEBA REN2 (2g): una calculada debía volver a datos completos'; end if;
  begin perform public.conta_renta_pasar_libros(va, current_setting('ren2.c2')::uuid, 2025, '[]'); raise exception 'PRUEBA REN2 (3a): sin ficha debía fallar';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_renta_pasar_libros(va, current_setting('ren2.c3')::uuid, 2025, '[]'); raise exception 'PRUEBA REN2 (3b): otro despacho debía fallar';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_renta_pasar_libros((select a.id from public.accounts a where a.id <> va order by a.id limit 1), current_setting('ren2.c3')::uuid, 2025, '[]'); raise exception 'PRUEBA REN2 (3e): despacho ajeno debía fallar';
  exception when sqlstate '42501' then null; end;
  begin perform public.conta_renta_pasar_libros(va, c1, 2025, '[{"casillas":{"abc":5}}]'); raise exception 'PRUEBA REN2 (3c): casilla mala debía fallar';
  exception when sqlstate '22023' then null; end;
  update public.conta_renta_declaracion set estado = 'presentada';
  begin perform public.conta_renta_pasar_libros(va, c1, 2025, '[]'); raise exception 'PRUEBA REN2 (3d): presentada debía fallar';
  exception when sqlstate '22023' then null; end;
  raise notice 'PRUEBA REN2: todo bien.';
end $$;
rollback;

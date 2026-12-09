-- supabase/staging/sql/20261217_e7b_lista_erp10_prueba.sql
--
-- SOLO STAGING. Prueba de la E7b (20261217T0900 y 0901: la lista de empresas de ERP10 del despacho), con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. Necesita la E7a y la E7a2 y la asesoría de la semilla P01 (…a0, su
-- administradora …a1). Dentro del ROLLBACK se inventan, en la asesoría (todos los NIF, de ceros):
--   · S11: una empresa de la propia cuenta del despacho, sin fila en la lista.
--   · O12: una empresa de otra cuenta, en la lista con el código 7001 y origen 'sumied' (como las 1558 y 1559 de QBO).
--   · E02: una fila de origen 'erp10' con el código 7002, sin empresa (estaba en ERP10; la lectura ya no la trae).
--   · O15: una empresa de otra cuenta, en la lista con el código 7005 (en ERP10, ese código es de otro NIF).
--   1. Con la 0900 y la 0901 (antes de leer nada), la lista da las mismas empresas con los mismos datos.
--   2. La lectura (como el servidor): 7001 (O12) pasa a origen 'erp10' con lo de ERP10; S11 recibe su fila con el 7003;
--      7004 es nueva («Solo en ERP10», de baja); 7005 no se pone (lo tiene O15) y se dice; 7002 se marca como que falta.
--      Otra vez lo mismo: nada nuevo ni cambiado. Una lista vacía: 22023, sin cambiar nada. Un usuario no puede llamarla.
--   3. La lista, como la administradora: los datos de ERP10, «activa» (la de baja y la que falta, no), lo que le lleva el
--      despacho y la última lectura en el despacho.
--   4. La vuelta atrás: la función de antes, byte a byte; fuera lo nuevo, y las filas «Solo en ERP10».

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA E7B: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA E7B: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
  if to_regprocedure('public.conta_seleccion_empresas_de(uuid)') is null then raise exception 'PRUEBA E7B: falta la E7a2 (1610).'; end if;
end $$;

-- Lo de antes, como lo ve la administradora.
select set_config('request.jwt.claims', '{"sub": "d5ac0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
set local role authenticated;
create temp table _antes on commit drop as select public.conta_seleccion_empresas_de('d5ac0000-0000-4000-8000-0000000000a0') l;
reset role;

-- Lo inventado (dentro del ROLLBACK), sin los disparadores de alta de cuenta.
select set_config('request.jwt.claims', '', true);
set local session_replication_role = replica;
insert into public.accounts (id, name, slug) values ('e7b00000-0000-4000-8000-0000000000c1', 'Cliente E7b de Prueba', 'e7b-prueba-cliente');
insert into public.company (id, account_id, legal_name, tax_id) values
  ('e7b00000-0000-4000-8000-000000000011', 'd5ac0000-0000-4000-8000-0000000000a0', 'PROPIA E7B DE PRUEBA SL', 'B00000011'),
  ('e7b00000-0000-4000-8000-000000000012', 'e7b00000-0000-4000-8000-0000000000c1', 'OTRA E7B DE PRUEBA SL', 'B00000012'),
  ('e7b00000-0000-4000-8000-000000000015', 'e7b00000-0000-4000-8000-0000000000c1', 'OTRA E7B CON CODIGO AJENO SL', 'B00000015');
insert into public.conta_despacho_empresa (id, account_id, codigo, origen, company_id) values
  ('e7b00000-0000-4000-8000-0000000000e1', 'd5ac0000-0000-4000-8000-0000000000a0', '7001', 'sumied', 'e7b00000-0000-4000-8000-000000000012'),
  ('e7b00000-0000-4000-8000-0000000000e2', 'd5ac0000-0000-4000-8000-0000000000a0', '7002', 'erp10', null),
  ('e7b00000-0000-4000-8000-0000000000e5', 'd5ac0000-0000-4000-8000-0000000000a0', '7005', 'sumied', 'e7b00000-0000-4000-8000-000000000015');
set local session_replication_role = origin;
-- Lo de antes con lo inventado (para el punto 1, ya con las tres filas y la empresa propia).
select set_config('request.jwt.claims', '{"sub": "d5ac0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
set local role authenticated;
create temp table _antes2 on commit drop as select public.conta_seleccion_empresas_de('d5ac0000-0000-4000-8000-0000000000a0') l;
reset role;
select set_config('request.jwt.claims', '', true);

-- 1 · La 0900 y la 0901; sin leer nada, la misma lista ─────────────────────────────────────────────────────────────────
\i supabase/migrations/20261217T0900_e7b_lista_erp10.sql
\i supabase/migrations/20261217T0901_e7b_seleccion_con_erp10.sql
select set_config('request.jwt.claims', '{"sub": "d5ac0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
set local role authenticated;
do $$
declare l jsonb; a jsonb; quitar text[] := array['erp10', 'erp10_falta_desde'];
begin
  select x.l into a from _antes2 x;
  l := public.conta_seleccion_empresas_de('d5ac0000-0000-4000-8000-0000000000a0');
  -- Como conjunto (dos filas empatadas en código y nombre pueden salir en otro orden).
  if (select jsonb_agg(x - quitar order by (x - quitar)::text) from jsonb_array_elements(l->'empresas') x)
     is distinct from (select jsonb_agg(x - quitar order by (x - quitar)::text) from jsonb_array_elements(a->'empresas') x) then
    raise exception 'PRUEBA E7B 1a: sin leer nada de ERP10, la lista ha cambiado: % filas (antes %); la primera distinta, ahora % y antes %.',
      jsonb_array_length(l->'empresas'), jsonb_array_length(a->'empresas'),
      (select (x.v - quitar) - 'nombre' - 'nif' - 'comercial' from jsonb_array_elements(l->'empresas') with ordinality x(v, i)
         where (x.v - quitar) is distinct from ((a->'empresas'->(x.i::int - 1)) - quitar) order by x.i limit 1),
      (select ((a->'empresas'->(x.i::int - 1)) - quitar) - 'nombre' - 'nif' - 'comercial' from jsonb_array_elements(l->'empresas') with ordinality x(v, i)
         where (x.v - quitar) is distinct from ((a->'empresas'->(x.i::int - 1)) - quitar) order by x.i limit 1);
  end if;
  -- En staging, el run pasa la 0900 y la 0901 ANTES de esta prueba (en la misma transacción): «antes» puede traer ya los
  -- campos nuevos. Se comparan sin ellos.
  if (l->'despacho') - 'erp10_conexion' - 'erp10_lectura' is distinct from (a->'despacho') - 'erp10_conexion' - 'erp10_lectura' then raise exception 'PRUEBA E7B 1b: el despacho ha cambiado: %', l->'despacho'; end if;
  if (l->'despacho'->>'erp10_conexion')::boolean is not false or l->'despacho'->'erp10_lectura' <> 'null'::jsonb then
    raise exception 'PRUEBA E7B 1c: sin conexión ni lectura: %', l->'despacho';
  end if;
  if l->'despachos' is distinct from a->'despachos' then raise exception 'PRUEBA E7B 1d: las activas de los despachos han cambiado.'; end if;
  -- Un usuario no puede casar la lista: solo el servidor.
  begin
    perform public.conta_despacho_erp10_casar('d5ac0000-0000-4000-8000-0000000000a0', '[{"codigo": "1"}]'::jsonb, null);
    raise exception 'PRUEBA E7B 1e: un usuario ha podido casar la lista.';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 2 · La lectura, como el servidor ─────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0';
  quien constant uuid := 'd5ac0000-0000-4000-8000-0000000000a1';
  lista constant jsonb := '[
    {"codigo": "7001", "nif": "B-0000.0012", "nombre": "OTRA E7B DE PRUEBA SL", "poblacion": "MADRID", "provincia": "MADRID", "alta": "2019-03-14",
     "laboral": false, "contabilidad": "general", "obligaciones": true, "renta": false, "facturacion": true, "facturacion_servicios": true},
    {"codigo": "7003", "nif": "B00000011", "nombre": "PROPIA E7B DE PRUEBA SL", "contabilidad": "directa", "laboral": true},
    {"codigo": "7004", "nif": "B00000013", "nombre": "SOLO EN ERP10 DE PRUEBA SL", "poblacion": "GETAFE", "baja": "2020-01-01", "contabilidad": "modulos"},
    {"codigo": "7005", "nif": "B00000014", "nombre": "CODIGO REPETIDO DE PRUEBA SL"},
    {"codigo": "no vale!", "nif": "B00000016"}
  ]';
  r jsonb; f record; n int; v_esperadas int;
begin
  -- Las de origen 'erp10' de la semilla que esta lista no trae también se marcan: se cuentan antes.
  select count(*) + 1 into v_esperadas from public.conta_despacho_empresa
   where account_id = d and origen = 'erp10' and id <> 'e7b00000-0000-4000-8000-0000000000e2' and coalesce(codigo, '') not in ('7001', '7003', '7004', '7005');
  r := public.conta_despacho_erp10_casar(d, lista, quien);
  if (r->>'total')::int <> 4 or (r->>'nuevas')::int <> 2 or (r->>'faltan')::int <> v_esperadas or (r->>'bajas')::int <> 1 or r->'codigo_repetido' <> '["7005"]'::jsonb then
    raise exception 'PRUEBA E7B 2a: lo que dice la lectura: %', r;
  end if;
  select * into f from public.conta_despacho_empresa where id = 'e7b00000-0000-4000-8000-0000000000e1';
  if f.origen <> 'erp10' or f.codigo <> '7001' or f.erp10->>'contabilidad' <> 'general' or f.erp10->>'nif' <> 'B00000012' or f.erp10_leida_en is null then
    raise exception 'PRUEBA E7B 2b: la 7001 (estaba con origen sumied): %', row_to_json(f);
  end if;
  select * into f from public.conta_despacho_empresa where account_id = d and company_id = 'e7b00000-0000-4000-8000-000000000011';
  if f.id is null or f.codigo <> '7003' or f.origen <> 'erp10' then raise exception 'PRUEBA E7B 2c: la propia sin fila: %', row_to_json(f); end if;
  select * into f from public.conta_despacho_empresa where account_id = d and codigo = '7004';
  if f.id is null or f.company_id is not null or f.erp10->>'baja' <> '2020-01-01' then raise exception 'PRUEBA E7B 2d: la nueva: %', row_to_json(f); end if;
  select count(*) into n from public.conta_despacho_empresa where account_id = d and erp10->>'nif' = 'B00000014' and codigo is null and origen = 'erp10';
  if n <> 1 then raise exception 'PRUEBA E7B 2e: la del código repetido no está (sin código): %', n; end if;
  select * into f from public.conta_despacho_empresa where id = 'e7b00000-0000-4000-8000-0000000000e5';
  if f.codigo <> '7005' or f.origen <> 'sumied' then raise exception 'PRUEBA E7B 2f: la que ya tenía el 7005 ha cambiado: %', row_to_json(f); end if;
  select * into f from public.conta_despacho_empresa where id = 'e7b00000-0000-4000-8000-0000000000e2';
  if f.erp10_falta_desde is null then raise exception 'PRUEBA E7B 2g: la 7002 no se ha marcado como que falta.'; end if;
  if not exists (select 1 from public.conta_despacho_erp10_lectura where account_id = d and total = 4 and leida_por = quien) then
    raise exception 'PRUEBA E7B 2h: la lectura no se ha apuntado.';
  end if;
  -- Otra vez lo mismo: nada nuevo ni cambiado, y la que falta sigue contada.
  r := public.conta_despacho_erp10_casar(d, lista, quien);
  if (r->>'nuevas')::int <> 0 or (r->>'cambiadas')::int <> 0 or (r->>'faltan')::int <> v_esperadas then raise exception 'PRUEBA E7B 2i: la segunda lectura: %', r; end if;
  select count(*) into n from public.conta_despacho_empresa where account_id = d;
  -- Una lista vacía: para y no cambia nada.
  begin
    perform public.conta_despacho_erp10_casar(d, '[]'::jsonb, quien);
    raise exception 'PRUEBA E7B 2j: una lista vacía ha pasado.';
  exception when sqlstate '22023' then null;
  end;
  if (select count(*) from public.conta_despacho_empresa where account_id = d) <> n
     or exists (select 1 from public.conta_despacho_empresa where account_id = d and erp10->>'nif' in ('B00000012', 'B00000011', 'B00000013') and erp10_falta_desde is not null) then
    raise exception 'PRUEBA E7B 2k: la lista vacía ha cambiado algo.';
  end if;
end $$;

-- 3 · La lista, como la administradora ─────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub": "d5ac0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
set local role authenticated;
do $$
declare l jsonb; f jsonb;
begin
  l := public.conta_seleccion_empresas_de('d5ac0000-0000-4000-8000-0000000000a0');
  select x into f from jsonb_array_elements(l->'empresas') x where x->>'codigo' = '7004';
  if f is null or f->>'empresa' is not null or f->>'nombre' <> 'SOLO EN ERP10 DE PRUEBA SL' or f->>'poblacion' <> 'GETAFE' or f->>'nif' <> 'B00000013'
     or (f->>'activa')::boolean or f->'erp10'->>'contabilidad' <> 'modulos' or f->'erp10' ? 'nif' then
    raise exception 'PRUEBA E7B 3a: la de solo ERP10: %', f;
  end if;
  select x into f from jsonb_array_elements(l->'empresas') x where x->>'codigo' = '7001';
  if (f->>'activa')::boolean is not true or (f->'erp10'->>'obligaciones')::boolean is not true or f->>'origen' <> 'erp10' then raise exception 'PRUEBA E7B 3b: la 7001: %', f; end if;
  select x into f from jsonb_array_elements(l->'empresas') x where x->>'codigo' = '7002';
  if (f->>'activa')::boolean or f->>'erp10_falta_desde' is null then raise exception 'PRUEBA E7B 3c: la que falta sale activa: %', f; end if;
  if (l->'despacho'->'erp10_lectura'->>'total')::int <> 4 then raise exception 'PRUEBA E7B 3d: la lectura en el despacho: %', l->'despacho'; end if;
  if (select count(*) from public.conta_despacho_erp10_lectura) < 1 then raise exception 'PRUEBA E7B 3e: la administradora no ve la lectura de su despacho.'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 4 · La vuelta atrás ──────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261217T0901_e7b_seleccion_con_erp10.down.sql
\i supabase/vuelta-atras/20261217T0900_e7b_lista_erp10.down.sql
do $$ begin
  if pg_get_functiondef('public.conta_seleccion_empresas_de(uuid)'::regprocedure) like '%erp10_lectura%' then
    raise exception 'PRUEBA E7B 4a: la vuelta atrás no deja la lista como estaba.';
  end if;
  if to_regprocedure('public.conta_despacho_erp10_casar(uuid,jsonb,uuid)') is not null or to_regclass('public.conta_despacho_erp10_lectura') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_despacho_empresa' and column_name like 'erp10%')
     or exists (select 1 from public.connector where code = 'erp10_empresas') then
    raise exception 'PRUEBA E7B 4b: queda algo de la E7b.';
  end if;
  if exists (select 1 from public.conta_despacho_empresa where codigo = '7004') then raise exception 'PRUEBA E7B 4c: queda la fila «Solo en ERP10».'; end if;
end $$;
select 'PRUEBA E7B: todo bien' as resultado;
rollback;

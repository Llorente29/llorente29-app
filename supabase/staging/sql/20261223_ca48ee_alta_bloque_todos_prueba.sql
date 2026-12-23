-- supabase/staging/sql/20261223_ca48ee_alta_bloque_todos_prueba.sql
--
-- SOLO STAGING (y una base local). Todo en una transacción con ROLLBACK, con la asesoría de la semilla P01 y datos INVENTADOS. Prueba de
-- 20261223T2130_ca48ee_alta_bloque_todos sobre public.conta_alta_bloque_crear y public.conta_alta_bloque_item:
--   a. entra uno en módulos; módulos para quien está en directa, y directa para quien está en módulos, no;
--   b. el orden: primero el que tiene una factura del despacho, luego los que se mueven (de menos a más) y al final el que no se mueve;
--   c. dos pasadas y la vuelta atrás.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA todos: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA todos: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;
create temp table _h as select md5(pg_get_functiondef('public.conta_alta_bloque_crear(uuid,jsonb,text)'::regprocedure)) h, strpos(pg_get_functiondef('public.conta_alta_bloque_crear(uuid,jsonb,text)'::regprocedure), '_conta_alta_bloque_facturas') > 0 ya;
\i supabase/migrations/20261223T2130_ca48ee_alta_bloque_todos.sql
\i supabase/migrations/20261223T2130_ca48ee_alta_bloque_todos.sql
-- Una factura del despacho para el 900004 (ceros delante en la lista, y casada por su N.I.F.), y otra fuera de fechas que no cuenta. Sin disparadores: es el dato de partida.
do $$
declare d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; em uuid := gen_random_uuid(); k int;
begin
  alter table public.customer_invoice disable trigger user;   -- la tanda no puede cambiar session_replication_role en staging
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, d, 'Emisora Inventada SL', 'B99999997', true);
  insert into public.conta_emisor_a_clientes (company_id, account_id, desde, hasta) values (em, d, '2026-10-01', '2026-12-31');
  insert into public.conta_despacho_empresa (account_id, codigo, origen, erp10) values (d, '0900004', 'erp10', '{"nif":"X0000094M"}');
  for k in 1..2 loop
    insert into public.customer_invoice (id, account_id, company_id, status, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, withholding_amount, total)
    values (gen_random_uuid(), d, em, 'emitida', '1', 2026, 9000 + k, '2026/1/' || (9000 + k), case k when 1 then date '2026-12-01' else date '2026-09-01' end, '{"nombre":"Cliente Inventado","nif":"X0000094M"}', 100, 21, 0, 121);
  end loop;
  alter table public.customer_invoice enable trigger user;
  if public._conta_alta_bloque_facturas(d, '900004') <> 1 or public._conta_alta_bloque_facturas(d, '900003') <> 0 then
    raise exception 'las facturas no salen: % y %.', public._conta_alta_bloque_facturas(d, '900004'), public._conta_alta_bloque_facturas(d, '900003'); end if;
end $$;
do $$
declare
  d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; adm constant uuid := 'd5ac0000-0000-4000-8000-0000000000a1';
  r jsonb; v text; t text;
begin
  delete from public.conta_alta_bloque where account_id = d;
  insert into public.conta_semaforo_autonomo (account_id, codigo, origen, tipo_contabilidad, lectura, leido_en) values
    (d, '900001', 'pegado', 1, '{"actividad":{"ejercicio":2026,"tramo":1,"movimientos":0}}', now()),
    (d, '900002', 'pegado', 2, '{"actividad":{"ejercicio":2026,"tramo":1,"movimientos":30}}', now()),
    (d, '900003', 'pegado', 1, '{"actividad":{"ejercicio":2026,"tramo":1,"movimientos":5}}', now()),
    (d, '900004', 'pegado', 1, '{"actividad":{"ejercicio":2026,"tramo":1,"movimientos":400}}', now());
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  foreach t in array array['[{"codigo":"900001","regimen":"modulos"}]', '[{"codigo":"900002","regimen":"simplificada"}]'] loop
    begin
      perform public.conta_alta_bloque_crear(d, t::jsonb, 'Prueba');
      raise exception 'a: % debía parar.', t using errcode = 'P0001';
    exception when sqlstate '22023' then
      get stacked diagnostics v = message_text;
      if strpos(v, 'no lo lleva en esa modalidad') = 0 then raise exception 'a: dice «%».', v; end if;
    end;
  end loop;
  r := public.conta_alta_bloque_crear(d, '[{"codigo":"900001","regimen":"simplificada"},{"codigo":"900002","regimen":"modulos"},{"codigo":"900003","regimen":"normal"},{"codigo":"900004","regimen":"simplificada"}]', 'Prueba');
  select string_agg(codigo || ':' || regimen, ',' order by orden) into v from public.conta_alta_bloque_item where lote_id = (r ->> 'lote_id')::uuid;
  if v <> '900004:simplificada,900003:normal,900002:modulos,900001:simplificada' then raise exception 'b: el orden es %.', v; end if;
end $$;
\i supabase/vuelta-atras/20261223T2130_ca48ee_alta_bloque_todos.down.sql
do $$ begin
  if not (select ya from _h) and (select h from _h) <> md5(pg_get_functiondef('public.conta_alta_bloque_crear(uuid,jsonb,text)'::regprocedure)) then raise exception 'c: la vuelta atrás no la deja como estaba.'; end if;
  if to_regprocedure('public._conta_alta_bloque_facturas(uuid,text)') is not null then raise exception 'c: la función sigue.'; end if;
end $$;
select 'PRUEBA alta en bloque de todos: bien' as resultado;
rollback;

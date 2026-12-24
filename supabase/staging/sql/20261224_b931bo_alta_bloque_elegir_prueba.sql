-- supabase/staging/sql/20261224_b931bo_alta_bloque_elegir_prueba.sql
--
-- sin usuario: la identidad se pone con request.jwt.claims; los datos de partida necesitan al dueño de las tablas.
-- SOLO STAGING (y una base local). Todo en una transacción con ROLLBACK, con la asesoría de la semilla P01 y datos INVENTADOS. Prueba de
-- 20261224T0600_b931bo_alta_bloque_elegir:
--   a. cuántas facturas esperan a cada código, y que solo lo pregunte el administrador;
--   b. el orden del lote: más facturas primero, luego los que se mueven (de menos a más) y al final el que no se mueve; módulos, fuera;
--   c. apartar a «Para mirar después» y devolver;
--   d. dos pasadas y la vuelta atrás.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA elegir: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA elegir: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;
create temp table _h as select md5(pg_get_functiondef('public.conta_alta_bloque_crear(uuid,jsonb,text)'::regprocedure)) h, strpos(pg_get_functiondef('public.conta_alta_bloque_crear(uuid,jsonb,text)'::regprocedure), '_conta_alta_bloque_esperando') > 0 ya;
\i supabase/migrations/20261224T0600_b931bo_alta_bloque_elegir.sql
\i supabase/migrations/20261224T0600_b931bo_alta_bloque_elegir.sql
-- Una factura del despacho para el 900004 (ceros delante en la lista, y casada por su N.I.F.), y otra fuera de fechas que no cuenta. Sin disparadores: es el dato de partida.
do $$
declare d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; em uuid := gen_random_uuid(); k int;
begin
  alter table public.customer_invoice disable trigger user;   -- la tanda no puede cambiar session_replication_role en staging
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (em, d, 'Emisora Inventada SL', 'B99999997', true);
  insert into public.conta_emisor_a_clientes (company_id, account_id, desde, hasta) values (em, d, '2026-10-01', '2026-12-31');
  insert into public.conta_despacho_empresa (account_id, codigo, origen, erp10) values (d, '0900004', 'erp10', '{"nif":"X0000094M"}');
  for k in 1..3 loop
    insert into public.customer_invoice (id, account_id, company_id, status, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, withholding_amount, total)
    values (gen_random_uuid(), d, em, 'emitida', '1', 2026, 9000 + k, '2026/1/' || (9000 + k), case k when 3 then date '2026-09-01' else date '2026-12-01' end, '{"nombre":"Cliente Inventado","nif":"X0000094M"}', 100, 21, 0, 121);
  end loop;
  alter table public.customer_invoice enable trigger user;
  -- Una para el 900003 (de octubre en adelante), y así el 900004 (dos) va delante del 900003 (una).
  insert into public.conta_despacho_empresa (account_id, codigo, origen, erp10) values (d, '900003', 'erp10', '{"nif":"X0000093S"}');
  alter table public.customer_invoice disable trigger user;
  insert into public.customer_invoice (id, account_id, company_id, status, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, withholding_amount, total)
  values (gen_random_uuid(), d, em, 'emitida', '1', 2026, 9004, '2026/1/9004', date '2026-12-02', '{"nombre":"Otro Inventado","nif":"X0000093S"}', 100, 21, 0, 121);
  alter table public.customer_invoice enable trigger user;
  if (select string_agg(codigo || ':' || n, ',' order by codigo) from public._conta_alta_bloque_esperando(d) where codigo like '9000%') <> '900003:1,900004:2' then
    raise exception 'a: las facturas no salen: %.', (select string_agg(codigo || ':' || n, ',') from public._conta_alta_bloque_esperando(d)); end if;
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
    (d, '900004', 'pegado', 1, '{"actividad":{"ejercicio":2026,"tramo":1,"movimientos":400}}', now()),
    (d, '900005', 'pegado', 1, '{"actividad":{"ejercicio":2026,"tramo":1,"movimientos":50}}', now());
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin
    perform * from public.conta_alta_bloque_esperando(d);
    raise exception 'a: quien no es administrador no debía verlo.' using errcode = 'P0001';
  exception when sqlstate '42501' then null;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  if (select sum(n) from public.conta_alta_bloque_esperando(d) where codigo like '9000%') <> 3 then raise exception 'a: el administrador no ve las tres.'; end if;
  begin
    perform public.conta_alta_bloque_crear(d, '[{"codigo":"900002","regimen":"simplificada"}]', 'Prueba');
    raise exception 'b: uno en módulos no debía entrar.' using errcode = 'P0001';
  exception when sqlstate '22023' then null;
  end;
  r := public.conta_alta_bloque_crear(d, '[{"codigo":"900001","regimen":"simplificada"},{"codigo":"900003","regimen":"normal"},{"codigo":"900004","regimen":"simplificada"},{"codigo":"900005","regimen":"simplificada"}]', 'Prueba');
  select string_agg(codigo, ',' order by orden) into v from public.conta_alta_bloque_item where lote_id = (r ->> 'lote_id')::uuid;
  if v <> '900004,900003,900005,900001' then raise exception 'b: el orden es %.', v; end if;
  r := public.conta_alta_bloque_aplazar(d, '900001', true);
  if not exists (select 1 from public.conta_semaforo_autonomo where account_id = d and codigo = '900001' and aplazado_en is not null and aplazado_por = adm)
     or strpos(r ->> 'texto', 'mirar después') = 0 then raise exception 'c: no queda apartado.'; end if;
  perform public.conta_alta_bloque_aplazar(d, '900001', false);
  if exists (select 1 from public.conta_semaforo_autonomo where account_id = d and codigo = '900001' and aplazado_en is not null) then raise exception 'c: no vuelve.'; end if;
end $$;
\i supabase/vuelta-atras/20261224T0600_b931bo_alta_bloque_elegir.down.sql
do $$ begin
  if not (select ya from _h) and (select h from _h) <> md5(pg_get_functiondef('public.conta_alta_bloque_crear(uuid,jsonb,text)'::regprocedure)) then raise exception 'd: la vuelta atrás no la deja como estaba.'; end if;
  if to_regprocedure('public._conta_alta_bloque_esperando(uuid,text)') is not null then raise exception 'd: la función sigue.'; end if;
end $$;
select 'PRUEBA alta en bloque para elegir: bien' as resultado;
rollback;

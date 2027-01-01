-- supabase/staging/sql/20270101_b8ucmc_cnx1_banco_con_su_credencial_prueba.sql
--
-- SOLO STAGING O LOCAL. Prueba de la CNX1 (20270101T2330) en una transacción con ROLLBACK, con una empresa inventada (T11) y sin llamar a ningún banco.
-- Nombra lo que cambia: public.bank_aggregator_connection.
--   1. Al pasarla (dos veces) no cambia ninguna conexión que ya había.
--   2. Guardar: la credencial al Vault, la conexión encendida; otra vez, la misma fila y el mismo secreto cambiado.
--   3. Nadie con sesión guarda, lee ni quita la credencial; ni se enciende una conexión sin ella.
--   4. Quitar: sin conexión, sin secreto. La de siempre se queda apagada con su secreto de las funciones.
--   5. Al borrar la empresa se va también su secreto.
--   6. La vuelta atrás.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CNX1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
-- Los cierres de la vuelta atrás, al principio (no se cruza con lo que corre en staging).
lock table public.bank_aggregator_connection in access exclusive mode;
create temp table _cnx1_antes on commit drop as
  select id, company_id, provider, bank_name, secret_name, enabled, read_from from public.bank_aggregator_connection;
\i supabase/migrations/20270101T2330_b8ucmc_cnx1_banco_con_su_credencial.sql
\i supabase/migrations/20270101T2330_b8ucmc_cnx1_banco_con_su_credencial.sql

do $$ begin
  if exists (select 1 from public.bank_aggregator_connection c full join _cnx1_antes a using (id)
              where (c.company_id, c.provider, c.bank_name, c.secret_name, c.enabled, c.read_from) is distinct from (a.company_id, a.provider, a.bank_name, a.secret_name, a.enabled, a.read_from)
                 or c.credencial_ref is not null) then
    raise exception 'PRUEBA CNX1 · 1: ha cambiado alguna conexión';
  end if;
  if has_function_privilege('authenticated', 'public.bank_agregador_conexion_guardar(uuid,text,text,date,text)', 'execute')
     or has_function_privilege('authenticated', 'public.bank_agregador_credencial(uuid)', 'execute') or has_function_privilege('anon', 'public.bank_agregador_credencial(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.bank_agregador_conexion_quitar(uuid)', 'execute')
     or not (select relrowsecurity from pg_class where oid = 'public.bank_aggregator_connection'::regclass)
     or exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'bank_aggregator_connection' and permissive = 'PERMISSIVE' and cmd <> 'SELECT') then
    raise exception 'PRUEBA CNX1 · 3: se puede llamar o escribir con una sesión';
  end if;
  raise notice 'PRUEBA CNX1 · 1 OK: nada cambia al pasarla';
end $$;

insert into public.company (id, account_id, legal_name, entity_kind) values
  ('ba010000-0000-4000-8000-000000000001', 'c0e20000-0000-4000-8000-0000000000e0', 'Sociedad Inventada Banco, S.L.', 'company');

do $$
declare e uuid := 'ba010000-0000-4000-8000-000000000001'; v1 uuid; v2 uuid; r uuid; n int;
begin
  -- 3 · Con una sesión de persona, aunque llegue a la función, no.
  perform set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  begin perform public.bank_agregador_conexion_guardar(e, 'x', 'Banco', null, 'p'); raise exception 'PRUEBA CNX1 · 3: guarda con una sesión'; exception when insufficient_privilege then null; end;
  begin perform public.bank_agregador_credencial(e); raise exception 'PRUEBA CNX1 · 3: lee con una sesión'; exception when insufficient_privilege then null; end;
  begin perform public.bank_agregador_conexion_quitar(e); raise exception 'PRUEBA CNX1 · 3: quita con una sesión'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  begin
    insert into public.bank_aggregator_connection (account_id, company_id, provider, bank_name) values ('c0e20000-0000-4000-8000-0000000000e0', e, 'open-banking-io', 'Banco');
    raise exception 'PRUEBA CNX1 · 3: encendida sin credencial';
  exception when check_violation then null; end;

  -- 2 · Guardar y volver a guardar
  v1 := public.bank_agregador_conexion_guardar(e, '{"a":"inventada uno"}', 'CaixaBank', date '2026-12-01', 'Persona Inventada');
  if public.bank_agregador_credencial(v1) is distinct from '{"a":"inventada uno"}' then raise exception 'PRUEBA CNX1 · 2: la credencial no vuelve igual'; end if;
  select credencial_ref into r from public.bank_aggregator_connection where id = v1 and enabled and read_from = date '2026-12-01' and secret_name is null and conectada_por_nombre = 'Persona Inventada';
  if r is null then raise exception 'PRUEBA CNX1 · 2: la conexión no ha quedado como se pidió'; end if;
  v2 := public.bank_agregador_conexion_guardar(e, '{"a":"inventada dos"}', 'BBVA', null, 'Persona Inventada');
  if v2 <> v1 or public.bank_agregador_credencial(v1) <> '{"a":"inventada dos"}' then raise exception 'PRUEBA CNX1 · 2: al cambiar el fichero'; end if;
  if (select read_from from public.bank_aggregator_connection where id = v1) is distinct from date '2026-12-01' then raise exception 'PRUEBA CNX1 · 2: se pierde el primer día'; end if;
  select count(*) into n from vault.secrets where name = 'open_banking_io:' || e;
  if n <> 1 then raise exception 'PRUEBA CNX1 · 2: % secretos', n; end if;

  -- 4 · Quitar
  perform public.bank_agregador_conexion_quitar(e);
  if exists (select 1 from public.bank_aggregator_connection where company_id = e) or exists (select 1 from vault.secrets where id = r) then raise exception 'PRUEBA CNX1 · 4: queda algo'; end if;
  begin perform public.bank_agregador_conexion_quitar(e); raise exception 'PRUEBA CNX1 · 4: quita dos veces'; exception when no_data_found then null; end;
  insert into public.bank_aggregator_connection (account_id, company_id, provider, bank_name, secret_name) values ('c0e20000-0000-4000-8000-0000000000e0', e, 'open-banking-io', 'Banco', 'PRUEBA_CNX1');
  v1 := public.bank_agregador_conexion_guardar(e, '{"a":"inventada tres"}', 'Banco', null, 'p');
  perform public.bank_agregador_conexion_quitar(e);
  if not exists (select 1 from public.bank_aggregator_connection where id = v1 and not enabled and secret_name = 'PRUEBA_CNX1' and credencial_ref is null)
     or exists (select 1 from vault.secrets where name = 'open_banking_io:' || e) then raise exception 'PRUEBA CNX1 · 4: la de siempre'; end if;

  -- 5 · Se va la empresa
  perform public.bank_agregador_conexion_guardar(e, '{"a":"inventada cuatro"}', 'Banco', null, 'p');
  delete from public.bank_aggregator_connection where company_id = e;
  if exists (select 1 from vault.secrets where name = 'open_banking_io:' || e) then raise exception 'PRUEBA CNX1 · 5: queda el secreto suelto'; end if;
  -- Para la vuelta atrás: una hecha desde Bancos.
  perform public.bank_agregador_conexion_guardar(e, '{"a":"inventada cinco"}', 'Banco', null, 'p');
  raise notice 'PRUEBA CNX1 · 2 a 5 OK';
end $$;

\i supabase/vuelta-atras/20270101T2330_b8ucmc_cnx1_banco_con_su_credencial.down.sql
do $$ begin
  if exists (select 1 from public.bank_aggregator_connection c full join _cnx1_antes a using (id)
              where (c.company_id, c.provider, c.bank_name, c.secret_name, c.enabled, c.read_from) is distinct from (a.company_id, a.provider, a.bank_name, a.secret_name, a.enabled, a.read_from)) then
    raise exception 'PRUEBA CNX1 · 6: la vuelta atrás no deja lo de antes';
  end if;
  if exists (select 1 from vault.secrets where name = 'open_banking_io:ba010000-0000-4000-8000-000000000001')
     or to_regprocedure('public.bank_agregador_credencial(uuid)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'bank_aggregator_connection' and (column_name = 'credencial_ref' or (column_name = 'secret_name' and is_nullable = 'YES'))) then
    raise exception 'PRUEBA CNX1 · 6: queda algo de lo nuevo';
  end if;
  raise notice 'PRUEBA CNX1 · 6 OK: la vuelta atrás';
end $$;
rollback;

-- supabase/staging/sql/20261219_sem_traer_autonomos_prueba.sql
--
-- SOLO STAGING. Prueba de 20261219T1800_poozia_sem_traer_autonomos, en transacción y ROLLBACK. Datos INVENTADOS (T11):
--   a · desde_lista trae al autónomo con ficha, a la persona física solo-ERP10 (DNI), al sin NIF y al NIF raro;
--   b · NO trae a la sociedad con ficha, a la sociedad solo-ERP10 (NIF de sociedad), a la de baja ni a la que ya no sale de ERP10;
--   c · el resultado cuenta lo saltado (sociedades 2, de_baja 1, fuera_de_erp10 1).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA SEM-traer: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;

\i supabase/migrations/20261219T1200_nawpxz_sem1a_semaforo_autonomos.sql
\i supabase/migrations/20261219T1500_5umk9g_sem_sin_sociedades.sql
\i supabase/migrations/20261219T1530_5umk9g_sem_sin_sociedades_b.sql

do $$
declare
  v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0';
  v_adm constant uuid := 'd5ac0000-0000-4000-8000-0000000000a1';
  v_soc uuid; v_aut uuid; r jsonb; n int;
begin
  insert into public.company (account_id, legal_name, entity_kind) values (v_d, 'SOCIEDAD INVENTADA SL', 'company') returning id into v_soc;
  insert into public.company (account_id, legal_name, entity_kind) values (v_d, 'AUTONOMO INVENTADO', 'self_employed') returning id into v_aut;
  insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id) values (v_d, '9801', 'erp10', v_soc), (v_d, '9802', 'erp10', v_aut);
  insert into public.conta_despacho_empresa (account_id, codigo, origen, erp10) values
    (v_d, '9803', 'erp10', '{"nif":"00000000T","nombre":"PERSONA INVENTADA"}'),
    (v_d, '9804', 'erp10', '{"nif":"B00000000","nombre":"SOCIEDAD ERP10 INVENTADA"}'),
    (v_d, '9805', 'erp10', '{"nombre":"SIN NIF INVENTADO"}'),
    (v_d, '9806', 'erp10', '{"nif":"X0000000T","nombre":"BAJA INVENTADA","baja":"2020-01-31"}'),
    (v_d, '9807', 'erp10', '{"nif":"ZZ-RARO","nombre":"NIF RARO INVENTADO"}');
  insert into public.conta_despacho_empresa (account_id, codigo, origen, erp10, erp10_falta_desde) values
    (v_d, '9808', 'erp10', '{"nif":"00000001R","nombre":"YA NO SALE INVENTADA"}', now());

  perform set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.conta_semaforo_desde_lista(v_d);
  execute 'reset role';

  select count(*) into n from public.conta_semaforo_autonomo where account_id = v_d and quitado_en is null and codigo in ('9802', '9803', '9805', '9807');
  if n <> 4 then raise exception 'PRUEBA SEM-traer (a): debían entrar 9802, 9803, 9805 y 9807 y entraron %: %', n, r; end if;
  select count(*) into n from public.conta_semaforo_autonomo where account_id = v_d and codigo in ('9801', '9804', '9806', '9808');
  if n <> 0 then raise exception 'PRUEBA SEM-traer (b): no debía entrar ninguna de 9801, 9804, 9806, 9808 y entraron %: %', n, r; end if;
  if (r ->> 'anadidos')::int <> 4 or (r ->> 'sociedades')::int <> 2 or (r ->> 'de_baja')::int <> 1 or (r ->> 'fuera_de_erp10')::int <> 1 then
    raise exception 'PRUEBA SEM-traer (c): cuentas mal: %', r;
  end if;
  raise notice 'PRUEBA SEM-traer: todo bien.';
end $$;
rollback;

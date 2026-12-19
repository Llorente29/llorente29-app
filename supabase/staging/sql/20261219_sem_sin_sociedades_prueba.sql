-- supabase/staging/sql/20261219_sem_sin_sociedades_prueba.sql
--
-- SOLO STAGING. Prueba de 20261219T1500_5umk9g_sem_sin_sociedades, con \i dentro de la transacción y ROLLBACK. Códigos y empresas INVENTADOS (T11):
--   a · desde_lista NO añade el código de una sociedad (entity_kind company) y SÍ el de un autónomo y el de una fila sin ficha de empresa;
--   b · una sociedad ya añadida antes pasa a quitado · no_es_autonomo con la migración, y un autónomo no se toca;
--   c · añadir a mano el código de la sociedad la reabre.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA SEM-sociedades: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;

\i supabase/migrations/20261219T1200_nawpxz_sem1a_semaforo_autonomos.sql

do $$
declare
  v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0';
  v_adm constant uuid := 'd5ac0000-0000-4000-8000-0000000000a1';
  v_soc uuid; v_aut uuid; v_cli uuid; r jsonb; v_m text; n int;
begin
  select a.id into v_cli from public.accounts a where a.id <> v_d order by a.id limit 1;
  insert into public.company (account_id, legal_name, entity_kind) values (v_cli, 'SOCIEDAD INVENTADA SL', 'company') returning id into v_soc;   -- de una cuenta cliente, como en producción
  insert into public.company (account_id, legal_name, entity_kind) values (v_d, 'AUTONOMO INVENTADO', 'self_employed') returning id into v_aut;
  insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id) values (v_d, '9801', 'erp10', v_soc), (v_d, '9802', 'erp10', v_aut);
  insert into public.conta_despacho_empresa (account_id, codigo, origen) values (v_d, '9803', 'erp10');
  -- Ya añadida antes de esta migración (como pasó en producción):
  insert into public.conta_semaforo_autonomo (account_id, codigo, origen) values (v_d, '9801', 'lista_despacho'), (v_d, '9802', 'lista_despacho');
end $$;

\i supabase/migrations/20261219T1500_5umk9g_sem_sin_sociedades.sql
\i supabase/migrations/20261219T1530_5umk9g_sem_sin_sociedades_b.sql

do $$
declare
  v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0';
  v_adm constant uuid := 'd5ac0000-0000-4000-8000-0000000000a1';
  r jsonb; v_m text; n int;
begin
  -- b
  select quitado_motivo into v_m from public.conta_semaforo_autonomo where account_id = v_d and codigo = '9801';
  if v_m is distinct from 'no_es_autonomo' then raise exception 'PRUEBA SEM-sociedades (b1): la sociedad debía quedar quitada, y es %', v_m; end if;
  select count(*) into n from public.conta_semaforo_autonomo where account_id = v_d and codigo = '9802' and quitado_en is null;
  if n <> 1 then raise exception 'PRUEBA SEM-sociedades (b2): el autónomo no se toca'; end if;

  -- a
  perform set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.conta_semaforo_desde_lista(v_d);
  execute 'reset role';
  select count(*) into n from public.conta_semaforo_autonomo where account_id = v_d and codigo = '9803';
  if n <> 1 then raise exception 'PRUEBA SEM-sociedades (a1): la fila sin ficha de empresa debía entrar: %', r; end if;
  select quitado_motivo into v_m from public.conta_semaforo_autonomo where account_id = v_d and codigo = '9801';
  if v_m is distinct from 'no_es_autonomo' then raise exception 'PRUEBA SEM-sociedades (a2): desde_lista no debe reabrir la sociedad (%)', v_m; end if;

  -- c
  perform set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.conta_semaforo_anadir(v_d, array['9801']);
  execute 'reset role';
  select count(*) into n from public.conta_semaforo_autonomo where account_id = v_d and codigo = '9801' and quitado_en is null;
  if n <> 1 then raise exception 'PRUEBA SEM-sociedades (c1): añadir a mano debía reabrirla'; end if;

  raise notice 'PRUEBA SEM-sociedades: todo bien.';
end $$;
rollback;

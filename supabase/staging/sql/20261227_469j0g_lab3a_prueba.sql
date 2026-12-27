-- supabase/staging/sql/20261227_469j0g_lab3a_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T0700 (LAB3a · los trabajadores que constan en las cuotas) y de su vuelta atrás. En una
-- transacción con ROLLBACK. Todo inventado (T11). Cuenta A0 (despacho con marca): cliente Uno con la empresa A, cliente Dos
-- con la empresa B, cliente Tres sin empresa. Cuenta B0 (otro despacho) y cuenta F0 sin marca (como Folvy).
-- Perfiles: administrador, Laboral en todas, Laboral solo A, Contable (laboral 0), trabajador, administrador de B0 y de F0.
-- Se puede pasar aunque la migración ya esté puesta. sin usuario: entra como cada persona con pg_temp.cuenta.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA LAB3a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
\i supabase/migrations/20261227T0700_469j0g_lab3a_despacho_personas.sql
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('1ab30000-0000-4000-8000-0000000000' || n)::uuid $$;
create function pg_temp.mes(d int) returns date language sql stable as $$ select (date_trunc('month', (now() at time zone 'Europe/Madrid')) + make_interval(months => d))::date $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba LAB3a', 'prueba-lab3a', 'sumied'),
  (pg_temp.i('b0'), 'Otro Despacho de Prueba LAB3a', 'prueba-lab3a-b', 'sumied'), (pg_temp.i('f0'), 'Restaurante de Prueba LAB3a', 'prueba-lab3a-f', null);
insert into public.company (id, account_id, legal_name, tax_id) values
  (pg_temp.i('c0'), pg_temp.i('a0'), 'Despacho Inventado, S.L.', 'B00000100'),
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111'), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222'),
  (pg_temp.i('c9'), pg_temp.i('b0'), 'Empresa de Otro Inventada, S.L.', 'B00000999');
insert into public.party (id, account_id, name) values (pg_temp.i('d1'), pg_temp.i('a0'), 'Cliente Uno'), (pg_temp.i('d2'), pg_temp.i('a0'), 'Cliente Dos'),
  (pg_temp.i('d3'), pg_temp.i('a0'), 'Cliente Tres Sin Empresa'), (pg_temp.i('d9'), pg_temp.i('b0'), 'Cliente de Otro');
insert into public.conta_despacho_empresa (account_id, codigo, company_id, party_id) values
  (pg_temp.i('a0'), '1001', pg_temp.i('c1'), pg_temp.i('d1')), (pg_temp.i('a0'), '1002', pg_temp.i('c2'), pg_temp.i('d2')),
  (pg_temp.i('a0'), '1003', null, pg_temp.i('d3')), (pg_temp.i('b0'), '9001', pg_temp.i('c9'), pg_temp.i('d9'));
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-lab3a.example' from unnest(array['e1','e2','e3','e4','e5','e6','e7']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin'), (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Laboral'),
  (pg_temp.i('e3'), pg_temp.i('a0'), 'worker', true, 'Laboral A'), (pg_temp.i('e4'), pg_temp.i('a0'), 'manager', true, 'Contable'),
  (pg_temp.i('e5'), pg_temp.i('a0'), 'worker', true, 'Sin permisos'), (pg_temp.i('e6'), pg_temp.i('b0'), 'admin', true, 'Admin B'),
  (pg_temp.i('e7'), pg_temp.i('f0'), 'admin', true, 'Admin Folvy');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'laboral', '{"personal": 2}', true, '{}'),
  (pg_temp.i('a0'), pg_temp.i('e3'), 'laboral', '{"personal": 2}', false, array[pg_temp.i('c1')]),
  (pg_temp.i('a0'), pg_temp.i('e4'), 'contable', '{"personal": 0, "contabilidad": 3}', true, '{}');
insert into public.conta_servicio (id, account_id, company_id, clave, nombre, forma) values
  (pg_temp.i('5a'), pg_temp.i('a0'), pg_temp.i('c0'), 'gestion_laboral', 'Gestión laboral', 'por_empleado'),
  (pg_temp.i('5b'), pg_temp.i('b0'), pg_temp.i('c9'), 'gestion_laboral', 'Gestión laboral', 'por_empleado');
-- Cliente Uno: Ana (sigue), Berta (acaba este mes: cuenta), Carla (acabó el mes pasado: no), Dora (empieza el mes que viene),
-- Ana repetida con otra escritura y líneas seguidas (una sola persona, desde la primera). Cliente Dos: Elena, que estuvo
-- hace un año, se fue y volvió (cuenta desde la vuelta). Cliente Tres: Fina y Gala.
insert into public.conta_linea (account_id, company_id, party_id, servicio_id, empleado_nombre, origen, desde, hasta, created_by_name)
select pg_temp.i(a), pg_temp.i(c), pg_temp.i(p), pg_temp.i(s), n, 'manual', pg_temp.mes(d), case when h is null then null else pg_temp.mes(h) end, 'Prueba LAB3a'
  from (values ('a0','c0','d1','5a','Ana Inventada',-3,null::int), ('a0','c0','d1','5a','ANA  INVENTADA ',-5,-4), ('a0','c0','d1','5a','Ana  inventada',-2,null),
    ('a0','c0','d1','5a','Berta Inventada',-6,0), ('a0','c0','d1','5a','Carla Inventada',-6,-1), ('a0','c0','d1','5a','Dora Inventada',1,null),
    ('a0','c0','d2','5a','Elena Inventada',-1,null), ('a0','c0','d2','5a','Elena Inventada',-14,-12), ('a0','c0','d3','5a','Fina Inventada',-1,null), ('a0','c0','d3','5a','Gala Inventada',-1,null),
    ('b0','c9','d9','5b','Zoe de Otro',-1,null)) v(a, c, p, s, n, d, h);

create function pg_temp.cuenta(p_user uuid, p_sql text) returns text language plpgsql as $$
declare r text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', '', true);
  perform set_config('role', 'authenticated', true);
  begin execute p_sql into r; exception when others then perform set_config('role', 'none', true); raise; end;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  return r;
end $$;
create function pg_temp.igual(p_que text, p_vale text, p_esperado text) returns void language plpgsql as $$
begin
  if p_vale is distinct from p_esperado then raise exception 'PRUEBA LAB3a · %: salió % y se esperaba %', p_que, p_vale, p_esperado; end if;
  raise notice 'ok · % = %', p_que, p_vale;
end $$;
create function pg_temp.falla(p_que text, p_user uuid) returns void language plpgsql as $$
begin
  begin perform pg_temp.cuenta(p_user, 'select count(*)::text from public.lab_despacho_personas()');
  exception when insufficient_privilege then
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    raise notice 'ok · % rechazado', p_que; return;
  end;
  raise exception 'PRUEBA LAB3a · %: no se ha rechazado', p_que;
end $$;
create function pg_temp.lista(u text) returns text language sql as $$
  select pg_temp.cuenta(pg_temp.i(u), $q$select coalesce(string_agg(codigo || ':' || lower(persona), ',' order by codigo, lower(persona)), '') from public.lab_despacho_personas()$q$) $$;
create function pg_temp.puerta(p_user uuid) returns int language plpgsql as $$
declare r int := 1;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', '', true);
  perform set_config('request.path', 'rpc/lab_despacho_personas', true);
  perform set_config('request.method', 'POST', true);
  begin perform public.conta_antes_de_cada_peticion(); exception when insufficient_privilege then r := 0; end;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  return r;
end $$;

select pg_temp.igual('1 · administrador: todos', pg_temp.lista('e1'),
  '1001:ana inventada,1001:berta inventada,1001:dora inventada,1002:elena inventada,1003:fina inventada,1003:gala inventada');
select pg_temp.igual('2 · laboral en todas: igual que el administrador', pg_temp.lista('e2'), pg_temp.lista('e1'));
select pg_temp.igual('3 · laboral solo A: su empresa y ningún cliente sin empresa', pg_temp.lista('e3'), '1001:ana inventada,1001:berta inventada,1001:dora inventada');
select pg_temp.falla('4 · contable sin laboral', pg_temp.i('e4'));
select pg_temp.falla('4 · trabajador', pg_temp.i('e5'));
select pg_temp.falla('4 · cuenta sin marca (Folvy)', pg_temp.i('e7'));
select pg_temp.igual('5 · el otro despacho solo ve lo suyo', pg_temp.lista('e6'), '9001:zoe de otro');
select pg_temp.igual('6 · futura, baja de este mes y desde',
  pg_temp.cuenta(pg_temp.i('e1'), format($q$select string_agg(lower(persona) || ' ' || futura || ' ' || coalesce((hasta = %L)::text, 'sigue') || ' ' || (desde = %L), '; ' order by lower(persona))
     from public.lab_despacho_personas() where codigo = '1001'$q$, pg_temp.mes(0), pg_temp.mes(-5))),
  'ana inventada false sigue true; berta inventada false true false; dora inventada true sigue false');
select pg_temp.igual('6b · quien volvió, desde la vuelta',
  pg_temp.cuenta(pg_temp.i('e1'), format($q$select (desde = %L)::text from public.lab_despacho_personas() where codigo = '1002'$q$, pg_temp.mes(-1))), 'true');
select pg_temp.igual('7 · la puerta deja al laboral y no al contable', pg_temp.puerta(pg_temp.i('e2'))::text || pg_temp.puerta(pg_temp.i('e3'))::text || pg_temp.puerta(pg_temp.i('e4'))::text, '110');

-- ═══ 8 · Vuelta atrás ═══
\i supabase/vuelta-atras/20261227T0700_469j0g_lab3a_despacho_personas.down.sql
select pg_temp.igual('8 · sin función', to_regprocedure('public.lab_despacho_personas()')::text, null),
       pg_temp.igual('8 · sin clasificación', (select count(*)::text from public.conta_acceso_recurso where recurso = 'lab_despacho_personas'), '0');
rollback;

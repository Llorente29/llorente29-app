-- supabase/staging/sql/20270102_96fe5z_cno1_prueba.sql
--
-- SOLO STAGING. Prueba de la 20270102T1200 (CNO1) y de su vuelta atrás. En ROLLBACK. Todo inventado (T11).
-- Despacho A0 (marca): empresas c1 y c2. Despacho B0 (marca): c3. Restaurante F0 (sin marca): c4.
-- e1 administrador de A0 · e2 laboral SOLO de c1 (nivel 3) · e4 administrador de F0 · e6 laboral de c1 solo para leer · e7 trabajador.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA CNO1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20270102T1200_96fe5z_cno1_plantilla.sql
\i supabase/vuelta-atras/20270102T1200_96fe5z_cno1_plantilla.down.sql
\i supabase/migrations/20270102T1200_96fe5z_cno1_plantilla.sql
\i supabase/migrations/20270102T1200_96fe5z_cno1_plantilla.sql

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('9c9c0000-0000-4000-8000-' || lpad(n, 12, '0'))::uuid $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba CNO1', 'prueba-cno1', 'sumied'),
  (pg_temp.i('b0'), 'Otro Despacho de Prueba CNO1', 'prueba-cno1-b', 'sumied'), (pg_temp.i('f0'), 'Restaurante de Prueba CNO1', 'prueba-cno1-f', null);
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111', true), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222', true),
  (pg_temp.i('c3'), pg_temp.i('b0'), 'Empresa del Otro Despacho, S.L.', 'B00000333', true), (pg_temp.i('c4'), pg_temp.i('f0'), 'Restaurante Inventado, S.L.', 'B00000444', true);
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-cno1.example' from unnest(array['e1','e2','e4','e6','e7']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A'), (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Laboral c1'),
  (pg_temp.i('e4'), pg_temp.i('f0'), 'admin', true, 'Admin F'), (pg_temp.i('e6'), pg_temp.i('a0'), 'worker', true, 'Laboral lee'),
  (pg_temp.i('e7'), pg_temp.i('a0'), 'worker', true, 'Trabajador');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'laboral', '{"personal": 3}', false, array[pg_temp.i('c1')]),
  (pg_temp.i('a0'), pg_temp.i('e6'), 'laboral', '{"personal": 1}', false, array[pg_temp.i('c1')]);

create function pg_temp.persona(n int, p_emp text, p_cno text, p_puesto text, p_baja date default null) returns void language plpgsql as $$
declare v_emp uuid := pg_temp.i('1' || n); v_cta uuid := (select account_id from public.company where id = pg_temp.i(p_emp));
begin
  insert into public.employees (id, account_id, company_id, name) values (v_emp, v_cta, pg_temp.i(p_emp), 'Persona Inventada ' || n);
  insert into public.lab_contrato (id, account_id, employee_id, numero, clave, fecha_alta, fecha_baja, origen) values (pg_temp.i('2' || n), v_cta, v_emp, '1', '100', '2026-01-01', p_baja, 'cegid');
  insert into public.lab_contrato_condicion (account_id, contrato_id, vigente_desde, cno, puesto) values (v_cta, pg_temp.i('2' || n), '2026-01-01', p_cno, p_puesto);
end $$;
do $$ begin
  perform pg_temp.persona(1, 'c1', null,   'Cocinero');
  perform pg_temp.persona(2, 'c1', '5120', 'Camarera');
  perform pg_temp.persona(3, 'c2', null,   'Conductor');
  perform pg_temp.persona(4, 'c3', null,   'Peón');                    -- otro despacho
  perform pg_temp.persona(5, 'c1', null,   'Limpiadora', '2026-06-30'); -- de baja: no sale
  perform pg_temp.persona(6, 'c1', '0000', null);                       -- un código que no existe: cuenta como sin código
  perform pg_temp.persona(7, 'c1', null,   'Administrador');            -- autónomo: fuera
  insert into public.lab_persona (employee_id, account_id, autonomo) values (pg_temp.i('17'), pg_temp.i('a0'), true)
    on conflict (employee_id) do update set autonomo = true;
end $$;

create function pg_temp.como(n text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.i(n), 'role', 'authenticated')::text, true);
  perform set_config('request.headers', json_build_object('x-folvy-account', pg_temp.i(case when n = 'e4' then 'f0' else 'a0' end))::text, true);
end $$;
create function pg_temp.fila(j jsonb, n int) returns jsonb language sql as $$ select x from jsonb_array_elements(j -> 'filas') x where x ->> 'employee_id' = pg_temp.i('1' || n)::text $$;
create function pg_temp.falla(q text, codigo text) returns void language plpgsql as $$
begin
  begin execute q;
  exception when others then
    if sqlstate = codigo then return; end if;
    raise exception 'PRUEBA CNO1: % falló con % (se esperaba %): %', q, sqlstate, codigo, sqlerrm;
  end;
  raise exception 'PRUEBA CNO1: % no falló y tenía que fallar con %', q, codigo;
end $$;

do $$
declare j jsonb;
begin
  perform pg_temp.como('e1'); j := public.lab_cno_lista();
  assert jsonb_array_length(j -> 'filas') = 4, 'administrador: las 4 en alta de A0 (1, 2, 3, 6): ' || jsonb_array_length(j -> 'filas');
  assert (j ->> 'autonomos')::int = 1, 'un autónomo aparte';
  assert pg_temp.fila(j, 1) ->> 'cno' is null and (pg_temp.fila(j, 2) ->> 'cno_valido')::boolean, '1 sin código, 2 con código válido';
  assert not (pg_temp.fila(j, 6) ->> 'cno_valido')::boolean, '0000 no vale';
  assert pg_temp.fila(j, 4) is null and pg_temp.fila(j, 5) is null, 'ni otro despacho ni bajas';
  assert jsonb_array_length(j -> 'ocupaciones') > 400, 'el catálogo';

  perform pg_temp.como('e2'); j := public.lab_cno_lista();
  assert jsonb_array_length(j -> 'filas') = 3 and pg_temp.fila(j, 3) is null and (j ->> 'puede_cambiar')::boolean, 'laboral de c1: solo c1';
  perform pg_temp.falla(format('select public.lab_cno_confirmar(%L, %L)', pg_temp.i('13'), '8432'), '42501'); -- otra empresa
  perform pg_temp.falla(format('select public.lab_cno_confirmar(%L, %L)', pg_temp.i('14'), '9700'), '42501'); -- otro despacho
  perform pg_temp.falla(format('select public.lab_cno_confirmar(%L, %L)', pg_temp.i('11'), '0000'), '22023');
  perform pg_temp.falla(format('select public.lab_cno_confirmar(%L, %L)', pg_temp.i('15'), '9210'), '22023'); -- de baja
  perform pg_temp.falla(format('select public.lab_cno_confirmar(%L, %L, %L)', pg_temp.i('11'), '5110', '9310'), 'P0001'); -- lo que se veía ya no está
  perform public.lab_cno_confirmar(pg_temp.i('11'), '5110');
  j := public.lab_cno_lista();
  assert pg_temp.fila(j, 1) ->> 'cno' = '5110' and pg_temp.fila(j, 1) #>> '{confirmado,por}' = 'Laboral c1', 'confirmado y quién';

  perform pg_temp.como('e6'); j := public.lab_cno_lista();
  assert not (j ->> 'puede_cambiar')::boolean, 'solo leer';
  perform pg_temp.falla(format('select public.lab_cno_confirmar(%L, %L)', pg_temp.i('16'), '5110'), '42501');
  perform pg_temp.como('e7'); perform pg_temp.falla('select public.lab_cno_lista()', '42501');
  perform pg_temp.como('e4'); perform pg_temp.falla('select public.lab_cno_lista()', '42501');
end $$;
do $$ begin
  assert (select count(*) from public.lab_contrato_condicion where contrato_id = pg_temp.i('21')) = 1, 'no abre otra condición';
  assert (select count(*) from public.lab_cambio where employee_id = pg_temp.i('11') and campo = 'cno' and despues #>> '{}' = '5110') = 1, 'historial';
  assert (select cno from public.lab_contrato_condicion where contrato_id = pg_temp.i('23')) is null, 'la de c2, sin tocar';
end $$;
\echo PRUEBA CNO1 OK
rollback;

-- supabase/staging/sql/20261227_ficha_nominas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T2330 (nóminas y contratos en la ficha) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA NOMINAS FICHA: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select to_regprocedure('public._lab_ficha_puede(uuid)') is null as falta_ficha \gset
\if :falta_ficha
\i supabase/migrations/20261227T1900_cn99hr_ficha_datos.sql
\endif
\i supabase/migrations/20261227T2330_2wumi8_asp3c_ficha_nominas.sql
\i supabase/vuelta-atras/20261227T2330_2wumi8_asp3c_ficha_nominas.down.sql
\i supabase/migrations/20261227T2330_2wumi8_asp3c_ficha_nominas.sql

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('3c3c0000-0000-4000-8000-0000000000' || n)::uuid $$;
create function pg_temp.como(p_user text, p_sql text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.i(p_user), 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin execute p_sql into r; exception when others then perform set_config('role', 'none', true); perform set_config('request.jwt.claims', '{"role":"service_role"}', true); raise; end;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  return r;
end $$;
create function pg_temp.falla(p_user text, q text, con text) returns void language plpgsql as $$
begin
  begin perform pg_temp.como(p_user, q);
  exception when others then
    if position(con in sqlerrm) > 0 then raise notice 'ok · rechazado: %', sqlerrm; return; end if;
    raise exception 'FALLA: falló con «%», no con «%»', sqlerrm, con;
  end;
  raise exception 'FALLA: no falló, se esperaba «%»: %', con, q;
end $$;
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'PRUEBA FICHA · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba ASP3c', 'prueba-asp3c', 'sumied'),
  (pg_temp.i('b0'), 'Otro Despacho de Prueba ASP3c', 'prueba-asp3c-b', 'sumied');
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111', true), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222', true);
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-asp3c.example' from unnest(array['e1','e2','e3','e6']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A'), (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Laboral c1'),
  (pg_temp.i('e3'), pg_temp.i('b0'), 'admin', true, 'Admin B'), (pg_temp.i('e6'), pg_temp.i('a0'), 'worker', true, 'Sin permiso');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'laboral', '{"personal": 3}', false, array[pg_temp.i('c1')]),
  (pg_temp.i('a0'), pg_temp.i('e6'), 'laboral', '{"personal": 1}', false, array[pg_temp.i('c1')]);
insert into public.lab_permiso (account_id, user_id) values (pg_temp.i('a0'), pg_temp.i('e2'));
insert into public.employees (id, account_id, company_id, name, dni) values
  (pg_temp.i('11'), pg_temp.i('a0'), pg_temp.i('c1'), 'Persona Inventada Uno', '00000007F'), (pg_temp.i('12'), pg_temp.i('a0'), pg_temp.i('c2'), 'Persona Inventada Dos', '00000012N');

-- Dos subidas de la empresa A (la segunda corrige mayo), una de la B con el MISMO código y una deshecha.
insert into public.lab_import_lote (id, account_id, company_id, fichero_nombre, fichero_huella, estado, subido_at, resumen) values
  (pg_temp.i('71'), pg_temp.i('a0'), pg_temp.i('c1'), 'uno.xlsx', 'h1', 'leido', now() - interval '2 days', '{"volcado": {}}'),
  (pg_temp.i('72'), pg_temp.i('a0'), pg_temp.i('c1'), 'dos.xlsx', 'h2', 'leido', now() - interval '1 day', '{"volcado": {}}'),
  (pg_temp.i('73'), pg_temp.i('a0'), pg_temp.i('c2'), 'otra.xlsx', 'h3', 'leido', now(), '{"volcado": {}}'),
  (pg_temp.i('74'), pg_temp.i('a0'), pg_temp.i('c1'), 'mal.xlsx', 'h4', 'deshecho', now(), '{"volcado": {}}'),
  (pg_temp.i('75'), pg_temp.i('a0'), pg_temp.i('c1'), 'sin-volcar.xlsx', 'h5', 'leido', now(), '{}');
create function pg_temp.fila(lote text, n int, mes int, recibo int, devengado numeric, ss numeric, irpf numeric, ded numeric, liquido numeric) returns void language sql as $$
  insert into public.lab_import_fila (lote_id, account_id, hoja, fila_n, datos, huella) values (pg_temp.i(lote), pg_temp.i('a0'), 'nominas', n,
    jsonb_build_object('trabajador', 7, 'nif', '00000007-f', 'anio', 2026, 'mes', mes, 'recibo', recibo, 'Días', 30, 'Devengado', devengado, 'S.S.Trab.', ss,
                       'Retención', irpf, 'Deducciones', ded, 'Líquido', liquido, 'Base C.C.', devengado, 'Coste', devengado + 100), lote || '-' || n) $$;
select pg_temp.fila('71', 1, 4, 1, 1000, 60, 20, 80, 920), pg_temp.fila('71', 2, 5, 1, 1000, 60, 20, 80, 920), pg_temp.fila('71', 3, 5, 2, 200, 10, 4, 64, 136),
       pg_temp.fila('72', 1, 5, 1, 1100, 70, 30, 100, 1000), pg_temp.fila('73', 1, 6, 1, 9999, 0, 0, 0, 9999), pg_temp.fila('74', 1, 7, 1, 8888, 0, 0, 0, 8888), pg_temp.fila('75', 1, 4, 1, 7777, 0, 0, 0, 7777);
insert into public.lab_persona (employee_id, account_id, company_id, codigo_cegid, lote_id) values
  (pg_temp.i('11'), pg_temp.i('a0'), pg_temp.i('c1'), '7', pg_temp.i('71'));
insert into public.lab_contrato (account_id, employee_id, numero, fecha_alta, fecha_baja) values
  (pg_temp.i('a0'), pg_temp.i('11'), '1', date '2024-01-01', date '2025-01-01'), (pg_temp.i('a0'), pg_temp.i('11'), '2', date '2025-06-01', null);

create function pg_temp.n(p_user text, p_emp uuid) returns jsonb language sql as $$ select pg_temp.como(p_user, format('select public.lab_ficha_nominas(%L)', p_emp)) $$;
do $$
declare r jsonb; u text;
begin
  foreach u in array array['e1','e2'] loop
    r := pg_temp.n(u, pg_temp.i('11'));
    perform pg_temp.igual(u || ' · nóminas (abril y el mayo de la última subida)', jsonb_array_length(r -> 'nominas')::text, '2');
    perform pg_temp.igual(u || ' · manda la última subida en mayo', r -> 'nominas' -> 1 ->> 'liquido', '1000');
    perform pg_temp.igual(u || ' · otros de mayo', r -> 'nominas' -> 1 ->> 'otros', '0');
    perform pg_temp.igual(u || ' · líquido del año', (select sum((x ->> 'liquido')::numeric) from jsonb_array_elements(r -> 'nominas') x)::text, '1920');
    perform pg_temp.igual(u || ' · contratos, el último primero', r -> 'contratos' -> 0 ->> 'numero', '2');
    perform pg_temp.igual(u || ' · contratos', jsonb_array_length(r -> 'contratos')::text, '2');
  end loop;
  r := pg_temp.n('e1', pg_temp.i('12'));
  perform pg_temp.igual('con otro NIF, ninguna nómina (aunque el código sea el mismo)', jsonb_array_length(r -> 'nominas')::text, '0');
  update public.lab_persona set codigo_cegid = '7', lote_id = pg_temp.i('71') where employee_id = pg_temp.i('11');
  insert into public.lab_persona (employee_id, account_id, company_id, codigo_cegid, lote_id) values (pg_temp.i('12'), pg_temp.i('a0'), pg_temp.i('c2'), '7', pg_temp.i('71'));
  perform pg_temp.igual('corregida de empresa con el código de otro: no ve sus nóminas', jsonb_array_length(pg_temp.n('e1', pg_temp.i('12')) -> 'nominas')::text, '0');
  perform pg_temp.falla('e2', format('select public.lab_ficha_nominas(%L)', pg_temp.i('12')), 'NO_AUTORIZADO');
  perform pg_temp.falla('e3', format('select public.lab_ficha_nominas(%L)', pg_temp.i('11')), 'NO_AUTORIZADO');
  perform pg_temp.falla('e6', format('select public.lab_ficha_nominas(%L)', pg_temp.i('11')), 'NO_AUTORIZADO');
  perform pg_temp.igual('anon no puede ejecutarla', has_function_privilege('anon', 'public.lab_ficha_nominas(uuid)', 'execute')::text, 'false');
end $$;
rollback;
\echo PRUEBA NOMINAS FICHA: bien

-- supabase/staging/sql/20261227_y8mn2l_lse1b_pantallas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T0030 (LSE1b) y de su vuelta atrás. En una transacción con ROLLBACK. Todo inventado (T11).
--   1 · _acc_trabaja_en_folvy: cuenta con marca y un trabajador, NO; cuenta sin marca y un trabajador, SÍ; persona en las dos, SÍ;
--       con ficha propia (employee_id), SÍ; cuenta con marca y un centro, NO.
--   2 · lab_import_lote_empresa: pone la empresa; repetir con la misma no falla; otra empresa de la cuenta, LOTE_DE_OTRA_EMPRESA;
--       empresa de otra cuenta, NO_AUTORIZADO; quien no es administrador, NO_AUTORIZADO; gestor limitado a A no la pone en B.
--   3 · La vuelta atrás quita la función y devuelve el texto de antes.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA LSE1b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
\i supabase/migrations/20261227T0030_y8mn2l_lse1b_pantallas_por_empresa.sql

create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('1b5e0000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba LSE1b', 'prueba-lse1b', 'sumied'),
  (pg_temp.i('f0'), 'Restaurante de Prueba LSE1b', 'prueba-lse1b-f', null);
insert into public.company (id, account_id, legal_name, tax_id) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000055'), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000066'),
  (pg_temp.i('c3'), pg_temp.i('f0'), 'Restaurante Inventado, S.L.', 'B00000077');
insert into public.locations (id, account_id, name) values (pg_temp.i('b1'), pg_temp.i('a0'), 'Centro A0'), (pg_temp.i('b2'), pg_temp.i('f0'), 'Local F');
insert into public.employees (id, account_id, company_id, location_id, name, active) values
  (pg_temp.i('a1'), pg_temp.i('a0'), pg_temp.i('c1'), pg_temp.i('b1'), 'Trabajadora de A', true),
  (pg_temp.i('f1'), pg_temp.i('f0'), pg_temp.i('c3'), pg_temp.i('b2'), 'Camarero uno', true);
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-lse1b.example' from unnest(array['e1','e2','e3','e4','e5','e6']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name, employee_id) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A0', null), (pg_temp.i('e2'), pg_temp.i('a0'), 'admin', true, 'Limitada a A', null),
  (pg_temp.i('e3'), pg_temp.i('f0'), 'admin', true, 'Admin Folvy', null), (pg_temp.i('e4'), pg_temp.i('a0'), 'admin', true, 'En las dos', null),
  (pg_temp.i('e4'), pg_temp.i('f0'), 'admin', true, 'En las dos', null), (pg_temp.i('e5'), pg_temp.i('a0'), 'worker', true, 'Trabajadora A', pg_temp.i('a1')),
  (pg_temp.i('e6'), pg_temp.i('a0'), 'worker', true, 'Sin administrar', null);
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'personalizado', '{"laboral": 2, "personal": 2}', false, array[pg_temp.i('c1')]);

do $$ begin
  if public._acc_trabaja_en_folvy(pg_temp.i('e1')) then raise exception 'FALLA 1a: en una cuenta con marca no se trabaja en Folvy'; end if;
  if not public._acc_trabaja_en_folvy(pg_temp.i('e3')) then raise exception 'FALLA 1b: cuenta sin marca con personal'; end if;
  if not public._acc_trabaja_en_folvy(pg_temp.i('e4')) then raise exception 'FALLA 1c: persona en las dos'; end if;
  if not public._acc_trabaja_en_folvy(pg_temp.i('e5')) then raise exception 'FALLA 1d: con ficha propia'; end if;
  raise notice 'OK 1';
end $$;

insert into public.lab_import_lote (id, account_id, origen, fichero_nombre, fichero_huella, resumen) values
  (pg_temp.i('10'), pg_temp.i('a0'), 'cegid', 'inventado.xlsx', repeat('a', 64), '{}');
create function pg_temp.como(u text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', pg_temp.i(u))::text, true) $$;
create function pg_temp.debe_fallar(q text, con text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if position(con in sqlerrm) > 0 then return; end if;
    raise exception 'FALLA: falló con «%», no con «%»', sqlerrm, con;
  end;
  raise exception 'FALLA: no falló, se esperaba «%»', con;
end $$;

select pg_temp.como('e6');
select pg_temp.debe_fallar($q$select public.lab_import_lote_empresa(pg_temp.i('10'), pg_temp.i('c1'))$q$, 'NO_AUTORIZADO');
select pg_temp.como('e2');
select pg_temp.debe_fallar($q$select public.lab_import_lote_empresa(pg_temp.i('10'), pg_temp.i('c2'))$q$, 'NO_AUTORIZADO');
select pg_temp.como('e1');
select pg_temp.debe_fallar($q$select public.lab_import_lote_empresa(pg_temp.i('10'), pg_temp.i('c3'))$q$, 'NO_AUTORIZADO');
select public.lab_import_lote_empresa(pg_temp.i('10'), pg_temp.i('c1'));
select public.lab_import_lote_empresa(pg_temp.i('10'), pg_temp.i('c1'));
select pg_temp.debe_fallar($q$select public.lab_import_lote_empresa(pg_temp.i('10'), pg_temp.i('c2'))$q$, 'LOTE_DE_OTRA_EMPRESA');
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$ begin
  if (select company_id from public.lab_import_lote where id = pg_temp.i('10')) is distinct from pg_temp.i('c1') then raise exception 'FALLA 2: el lote no quedó en la empresa A'; end if;
  raise notice 'OK 2';
end $$;

\i supabase/vuelta-atras/20261227T0030_y8mn2l_lse1b_pantallas_por_empresa.down.sql
do $$ begin
  if to_regprocedure('public.lab_import_lote_empresa(uuid,uuid)') is not null then raise exception 'FALLA 3: la función sigue'; end if;
  if not public._acc_trabaja_en_folvy(pg_temp.i('e1')) then raise exception 'FALLA 3: no volvió el texto de antes'; end if;
  raise notice 'OK 3';
end $$;
rollback;

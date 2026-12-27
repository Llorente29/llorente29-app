-- supabase/staging/sql/20261227_4wdf92_lse1c_centros_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T0400 (LSE1c · cada centro es de una empresa) y de su vuelta atrás. En una transacción con ROLLBACK.
-- Todo inventado (T11). Cuenta A0 con marca y dos empresas (A y B); cuenta F0 sin marca (como Folvy) con dos empresas y dos locales sin empresa.
--   1 · Centro sin empresa en A0, rechazado; de empresa de otra cuenta, rechazado; en una cuenta con marca y una empresa, se pone solo;
--       en Folvy queda nulo. Un upsert sin empresa de un centro que ya existe conserva la suya.
--   2 · Trabajador de A en un centro de B (o entre sus asignados), rechazado; sin empresa en un centro con empresa, rechazado.
--   3 · Un centro con trabajadores no cambia de empresa.
--   4 · Administrador limitado a A: no ve ni toca centros, turnos abiertos, cuadrantes, plantillas ni formación por centro de B;
--       asignar y borrar un turno de A deja igual las solicitudes de B.
--   5 · Liberar una fase: en A0 sin centro, rechazado; por centro, solo los de ese centro; el limitado a A no libera en el de B.
--   6 · Cambio de empresa: sin empresa se pone; sin historial se cambia (y sale del centro anterior); con contratos o nóminas se rechaza;
--       lab_empresa_corregir (solo administrador, con motivo) arrastra y lo apunta.
--   7 · El centro de Cegid confirmado es de la empresa del lote.
--   8 · El 190 de cada empresa lleva solo lo suyo; la frase del reparto solo sale si hay nóminas sin empresa ese año.
--   9 · Folvy: administrador y encargado ven los mismos centros, turnos y trabajadores que antes.
--  10 · La vuelta atrás lo devuelve todo.
-- sin usuario: entra como cada persona con set_config('role', 'authenticated') dentro de pg_temp.cuenta.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA LSE1c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('1c5e0000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba LSE1c', 'prueba-lse1c', 'sumied'),
  (pg_temp.i('f0'), 'Restaurante de Prueba LSE1c', 'prueba-lse1c-f', null), (pg_temp.i('d0'), 'Sola de Prueba LSE1c', 'prueba-lse1c-d', 'sumied');
insert into public.company (id, account_id, legal_name, tax_id) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111'), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222'),
  (pg_temp.i('c3'), pg_temp.i('f0'), 'Restaurante Inventado Uno, S.L.', 'B00000333'), (pg_temp.i('c4'), pg_temp.i('f0'), 'Restaurante Inventado Dos, S.L.', 'B00000444'),
  (pg_temp.i('c5'), pg_temp.i('d0'), 'Sola Inventada, S.L.', 'B00000555');
insert into public.locations (id, account_id, name) values (pg_temp.i('b3'), pg_temp.i('f0'), 'Local F1'), (pg_temp.i('b4'), pg_temp.i('f0'), 'Local F2');
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-lse1c.example' from unnest(array['e1','e2','e3','e4','e5','e6']) n;
insert into public.employees (id, account_id, location_id, name, active) values
  (pg_temp.i('f1'), pg_temp.i('f0'), pg_temp.i('b3'), 'Camarero uno', true), (pg_temp.i('f2'), pg_temp.i('f0'), pg_temp.i('b4'), 'Camarero dos', true),
  (pg_temp.i('f4'), pg_temp.i('f0'), pg_temp.i('b3'), 'Encargado uno', true);
insert into public.user_profiles (user_id, account_id, role, active, display_name, employee_id) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A0', null), (pg_temp.i('e2'), pg_temp.i('a0'), 'admin', true, 'Limitada a A', null),
  (pg_temp.i('e5'), pg_temp.i('f0'), 'admin', true, 'Admin Folvy', null), (pg_temp.i('e6'), pg_temp.i('f0'), 'manager', true, 'Encargado F1', pg_temp.i('f4'));
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'personalizado', '{"laboral": 2, "personal": 2}', false, array[pg_temp.i('c1')]);
insert into public.open_shifts (id, location_id, date, start_time, end_time, account_id) values
  (pg_temp.i('71'), pg_temp.i('b3'), '2026-11-02', '09:00', '13:00', pg_temp.i('f0'));

create function pg_temp.cuenta(p_user uuid, p_sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin execute p_sql into n; exception when others then perform set_config('role', 'none', true); raise; end;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  return n;
end $$;
create function pg_temp.falla(q text, con text, p_user uuid default null) returns void language plpgsql as $$
begin
  begin
    if p_user is null then execute q; else perform pg_temp.cuenta(p_user, q); end if;
  exception when others then
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    if position(con in sqlerrm) > 0 then raise notice 'ok · rechazado: %', sqlerrm; return; end if;
    raise exception 'FALLA: falló con «%», no con «%»', sqlerrm, con;
  end;
  raise exception 'FALLA: no falló, se esperaba «%»: %', con, q;
end $$;
create function pg_temp.igual(p_que text, p_vale numeric, p_esperado numeric) returns void language plpgsql as $$
begin
  if p_vale is distinct from p_esperado then raise exception 'PRUEBA LSE1c · %: salió % y se esperaba %', p_que, p_vale, p_esperado; end if;
  raise notice 'ok · % = %', p_que, p_vale;
end $$;
-- Lo que ve Folvy ANTES de la migración.
create function pg_temp.folvy(u text) returns text language sql as $$
  select pg_temp.cuenta(pg_temp.i(u), format($q$select count(*) from public.locations where account_id = %L$q$, pg_temp.i('f0')))::text || '/' ||
         pg_temp.cuenta(pg_temp.i(u), format($q$select count(*) from public.open_shifts where account_id = %L$q$, pg_temp.i('f0')))::text || '/' ||
         pg_temp.cuenta(pg_temp.i(u), format($q$select count(*) from public.employees where account_id = %L$q$, pg_temp.i('f0')))::text $$;
select set_config('lse1c.antes_adm', pg_temp.folvy('e5'), false), set_config('lse1c.antes_enc', pg_temp.folvy('e6'), false) \gset

-- Con la migración ya puesta (así está staging desde el #1828), se quita primero con su vuelta atrás, dentro de esta transacción
-- que acaba en ROLLBACK: así la prueba se puede volver a pasar.
select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'locations' and column_name = 'company_id') as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261227T0400_4wdf92_lse1c_centros_por_empresa.down.sql
\endif
\i supabase/migrations/20261227T0400_4wdf92_lse1c_centros_por_empresa.sql
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ═══ 1 · La empresa del centro ═══
select pg_temp.falla($q$insert into public.locations (account_id, name) values (pg_temp.i('a0'), 'Sin empresa')$q$, 'Di de qué empresa');
select pg_temp.falla($q$insert into public.locations (account_id, company_id, name) values (pg_temp.i('a0'), pg_temp.i('c3'), 'Ajeno')$q$, 'no es de esta cuenta');
insert into public.locations (id, account_id, company_id, name) values (pg_temp.i('b1'), pg_temp.i('a0'), pg_temp.i('c1'), 'Centro A'), (pg_temp.i('b2'), pg_temp.i('a0'), pg_temp.i('c2'), 'Centro B');
insert into public.locations (id, account_id, name) values (pg_temp.i('b5'), pg_temp.i('d0'), 'Centro Solo');
insert into public.locations (id, account_id, name) values (pg_temp.i('b1'), pg_temp.i('a0'), 'Centro A bis') on conflict (id) do update set name = excluded.name;
select pg_temp.igual('1 · la cuenta de una empresa la pone sola', (select (company_id = pg_temp.i('c5'))::int from public.locations where id = pg_temp.i('b5')), 1),
       pg_temp.igual('1 · el upsert conserva la empresa', (select (company_id = pg_temp.i('c1') and name = 'Centro A bis')::int from public.locations where id = pg_temp.i('b1')), 1),
       pg_temp.igual('1 · en Folvy queda nula', (select count(*) from public.locations where account_id = pg_temp.i('f0') and company_id is null), 2);

-- ═══ 2 · El trabajador, en centros de su empresa ═══
insert into public.employees (id, account_id, company_id, location_id, name, active) values
  (pg_temp.i('a1'), pg_temp.i('a0'), pg_temp.i('c1'), pg_temp.i('b1'), 'Trabajadora de A', true),
  (pg_temp.i('a2'), pg_temp.i('a0'), pg_temp.i('c2'), pg_temp.i('b2'), 'Trabajadora de B', true),
  (pg_temp.i('a3'), pg_temp.i('a0'), null, null, 'Sin empresa', true),
  (pg_temp.i('a4'), pg_temp.i('a0'), pg_temp.i('c1'), pg_temp.i('b1'), 'Sin historial', true);
select pg_temp.falla($q$update public.employees set location_id = pg_temp.i('b2') where id = pg_temp.i('a1')$q$, 'Ese centro es de otra empresa');
select pg_temp.falla($q$update public.employees set assigned_locations = array[pg_temp.i('b2')] where id = pg_temp.i('a1')$q$, 'Ese centro es de otra empresa');
select pg_temp.falla($q$update public.employees set location_id = pg_temp.i('b1') where id = pg_temp.i('a3')$q$, 'Ese centro es de otra empresa');

-- ═══ 3 · Centro con trabajadores ═══
select pg_temp.falla($q$update public.locations set company_id = pg_temp.i('c2') where id = pg_temp.i('b1')$q$, 'no cambia de empresa');

-- ═══ 4 · El administrador limitado a A ═══
insert into public.open_shifts (id, location_id, date, start_time, end_time, account_id) values
  (pg_temp.i('72'), pg_temp.i('b1'), '2026-11-02', '09:00', '13:00', pg_temp.i('a0')), (pg_temp.i('73'), pg_temp.i('b2'), '2026-11-02', '09:00', '13:00', pg_temp.i('a0'));
insert into public.open_shift_requests (shift_id, employee_id, account_id) values (pg_temp.i('72'), pg_temp.i('a1'), pg_temp.i('a0')), (pg_temp.i('73'), pg_temp.i('a2'), pg_temp.i('a0'));
insert into public.schedules (location_id, week_start, cells, account_id) values (pg_temp.i('b1'), '2026-11-02', '{}', pg_temp.i('a0')), (pg_temp.i('b2'), '2026-11-02', '{}', pg_temp.i('a0'));
insert into public.shift_templates (location_id, label, start_time, end_time, account_id) values (pg_temp.i('b1'), 'Mañana', '09:00', '13:00', pg_temp.i('a0')), (pg_temp.i('b2'), 'Mañana', '09:00', '13:00', pg_temp.i('a0'));
insert into public.course (id, account_id, code, title, delivery_mode, status) values (pg_temp.i('81'), pg_temp.i('a0'), 'LSE1C', 'Curso de prueba', 'solo_archivo', 'published');
insert into public.course_assignment (course_id, account_id, location_id, origin) values (pg_temp.i('81'), pg_temp.i('a0'), pg_temp.i('b1'), 'manual'), (pg_temp.i('81'), pg_temp.i('a0'), pg_temp.i('b2'), 'manual');

do $$
declare t text;
begin
  foreach t in array array['locations','open_shifts','open_shift_requests','schedules','shift_templates','course_assignment'] loop
    perform pg_temp.igual('4 · el limitado a A ve solo lo de A en ' || t, pg_temp.cuenta(pg_temp.i('e2'), format('select count(*) from public.%I where account_id = %L', t, pg_temp.i('a0'))), 1);
    perform pg_temp.igual('4 · el administrador sin límites ve las dos en ' || t, pg_temp.cuenta(pg_temp.i('e1'), format('select count(*) from public.%I where account_id = %L', t, pg_temp.i('a0'))), 2);
  end loop;
end $$;
select pg_temp.igual('4 · no cambia el centro de B', pg_temp.cuenta(pg_temp.i('e2'), $q$with u as (update public.locations set name = 'x' where id = pg_temp.i('b2') returning 1) select count(*) from u$q$), 0),
       pg_temp.igual('4 · no borra el turno de B', pg_temp.cuenta(pg_temp.i('e2'), $q$with u as (delete from public.open_shifts where id = pg_temp.i('73') returning 1) select count(*) from u$q$), 0);
select pg_temp.falla($q$insert into public.locations (account_id, company_id, name) values (pg_temp.i('a0'), pg_temp.i('c2'), 'De B') returning 1$q$, 'row-level security', pg_temp.i('e2'));
select pg_temp.falla($q$insert into public.open_shifts (location_id, date, start_time, end_time, account_id) values (pg_temp.i('b2'), '2026-11-03', '09:00', '13:00', pg_temp.i('a0')) returning 1$q$, 'row-level security', pg_temp.i('e2'));
select pg_temp.igual('4 · asigna el turno de A', pg_temp.cuenta(pg_temp.i('e2'), $q$with u as (update public.open_shifts set status = 'asignado', assigned_to = pg_temp.i('a1') where id = pg_temp.i('72') returning 1) select count(*) from u$q$), 1),
       pg_temp.igual('4 · borra el turno de A', pg_temp.cuenta(pg_temp.i('e2'), $q$with u as (delete from public.open_shifts where id = pg_temp.i('72') returning 1) select count(*) from u$q$), 1),
       pg_temp.igual('4 · las solicitudes de B, igual', (select count(*) from public.open_shift_requests where shift_id = pg_temp.i('73') and status is not distinct from 'pendiente'), 1);

-- ═══ 5 · Liberar una fase ═══
insert into public.training_path (id, account_id, name) values (pg_temp.i('91'), pg_temp.i('a0'), 'Itinerario de prueba');
insert into public.training_path_progress (employee_id, path_id, phase, state, account_id)
select e, pg_temp.i('91'), 'dia_1', 'pendiente', pg_temp.i('a0') from unnest(array[pg_temp.i('a1'), pg_temp.i('a2')]) e
on conflict do nothing;
select pg_temp.falla($q$select (public.release_phase_for_group(pg_temp.i('a0'), pg_temp.i('91'), 'dia_1', null, 'x')->>'released')::int$q$, 'Elige un centro', pg_temp.i('e1'));
select pg_temp.igual('5 · el limitado a A no libera en el centro de B', pg_temp.cuenta(pg_temp.i('e2'), $q$select (public.release_phase_for_group(pg_temp.i('a0'), pg_temp.i('91'), 'dia_1', pg_temp.i('b2'), null)->>'totalMatching')::int$q$), 0),
       pg_temp.igual('5 · por centro, solo los de ese centro', pg_temp.cuenta(pg_temp.i('e1'), $q$select (public.release_phase_for_group(pg_temp.i('a0'), pg_temp.i('91'), 'dia_1', pg_temp.i('b1'), null)->>'released')::int$q$), 1),
       pg_temp.igual('5 · la de B sigue pendiente', (select count(*) from public.training_path_progress where employee_id = pg_temp.i('a2') and state = 'pendiente'), 1);

-- ═══ 6 · Cambiar de empresa ═══
update public.employees set company_id = pg_temp.i('c1') where id = pg_temp.i('a3');
update public.employees set company_id = pg_temp.i('c2') where id = pg_temp.i('a4');
select pg_temp.igual('6 · sin empresa: se le pone', (select (company_id = pg_temp.i('c1'))::int from public.employees where id = pg_temp.i('a3')), 1),
       pg_temp.igual('6 · sin historial: cambia y sale del centro de la anterior', (select (company_id = pg_temp.i('c2') and location_id is null)::int from public.employees where id = pg_temp.i('a4')), 1);
insert into public.lab_contrato (id, account_id, employee_id, numero, fecha_alta) values (pg_temp.i('61'), pg_temp.i('a0'), pg_temp.i('a1'), '1', '2026-01-01');
insert into public.payroll_cost (account_id, employee_id, period_year, period_month, status, gross, irpf, employee_ss, source)
values (pg_temp.i('a0'), pg_temp.i('a1'), 2026, 10, 'definitiva', 1000, 150, 60, 'manual');
insert into public.lab_contrato_condicion (account_id, contrato_id, vigente_desde, location_id) values (pg_temp.i('a0'), pg_temp.i('61'), '2026-01-01', pg_temp.i('b1'));
select pg_temp.falla($q$update public.employees set company_id = pg_temp.i('c2') where id = pg_temp.i('a1')$q$, 'Tiene contratos o nóminas en Empresa A Inventada, S.L.. Dale de baja allí y de alta en Empresa B');
select pg_temp.falla($q$select (public.lab_empresa_corregir(pg_temp.i('a1'), pg_temp.i('c2'), 'x')->>'contratos')::int$q$, 'NO_AUTORIZADO', pg_temp.i('e2'));
select pg_temp.falla($q$select (public.lab_empresa_corregir(pg_temp.i('a1'), pg_temp.i('c2'), '  ')->>'contratos')::int$q$, 'Escribe el motivo', pg_temp.i('e1'));
select pg_temp.igual('6 · la corrección arrastra una nómina', pg_temp.cuenta(pg_temp.i('e1'), $q$select (public.lab_empresa_corregir(pg_temp.i('a1'), pg_temp.i('c2'), 'Estaba mal puesta')->>'nominas')::int$q$), 1);
select pg_temp.igual('6 · contrato y nómina, en B', (select count(*) from public.lab_contrato where employee_id = pg_temp.i('a1') and company_id = pg_temp.i('c2'))
                     + (select count(*) from public.payroll_cost where employee_id = pg_temp.i('a1') and company_id = pg_temp.i('c2')), 2),
       pg_temp.igual('6 · apuntado en lab_cambio con su motivo', (select count(*) from public.lab_cambio where employee_id = pg_temp.i('a1') and campo = 'company_id' and motivo = 'Estaba mal puesta'), 1);
select pg_temp.igual('6 · el contrato sale del centro de la empresa anterior', (select count(*) from public.lab_contrato_condicion where contrato_id = pg_temp.i('61') and location_id is null), 1);
select pg_temp.falla($q$update public.employees set company_id = pg_temp.i('c1') where id = pg_temp.i('a1')$q$, 'Tiene contratos o nóminas');

-- ═══ 7 · El centro de Cegid es de la empresa del lote ═══
insert into public.lab_import_lote (id, account_id, company_id, origen, fichero_nombre, fichero_huella, resumen) values
  (pg_temp.i('51'), pg_temp.i('a0'), pg_temp.i('c1'), 'cegid', 'inventado.xlsx', repeat('c', 64), '{}');
select pg_temp.falla($q$select jsonb_array_length(public.lab_confirmar_centro(pg_temp.i('51'), 'Madrid', pg_temp.i('b2'))->'centros')$q$, 'Ese centro es de otra empresa', pg_temp.i('e1'));
select pg_temp.cuenta(pg_temp.i('e1'), $q$select 1 from (select public.lab_confirmar_centro(pg_temp.i('51'), 'Madrid', pg_temp.i('b1'))) x$q$);
select pg_temp.igual('7 · el de su empresa se confirma', (select count(*) from public.lab_centro_local where account_id = pg_temp.i('a0') and location_id = pg_temp.i('b1')), 1);

insert into public.lab_import_fila (account_id, lote_id, hoja, fila_n, datos, estado, huella) values
  (pg_temp.i('a0'), pg_temp.i('51'), 'trabajadores', 1, '{"centro": "Centro B"}', 'ok', 'h1');
select pg_temp.igual('7 · no se propone un centro de otra empresa (lab_centros_del_lote)',
  pg_temp.cuenta(pg_temp.i('e2'), $q$select count(*) from jsonb_array_elements(public.lab_centros_del_lote(pg_temp.i('51'))) x where x->'propuesto'->>'id' = pg_temp.i('b2')::text$q$), 0);

-- ═══ 8 · El 190 de cada empresa ═══
-- a1 (ahora en B): 1000; a5 de A: 2000; a6 sin empresa: 500. Un diario con nómina sin trabajador en la A.
insert into public.employees (id, account_id, company_id, name, dni, birth_date) values
  (pg_temp.i('a5'), pg_temp.i('a0'), pg_temp.i('c1'), 'Nómina de A', '00000001R', '1990-01-01'),
  (pg_temp.i('a6'), pg_temp.i('a0'), null, 'Nómina sin empresa', '00000002W', '1990-01-01');
insert into public.payroll_cost (account_id, employee_id, period_year, period_month, status, gross, irpf, employee_ss, source)
values (pg_temp.i('a0'), pg_temp.i('a5'), 2026, 10, 'definitiva', 2000, 300, 120, 'manual');
insert into public.tax_obligation (account_id, company_id, form_code, cadence, active, origin, reason, why, valid_from)
select pg_temp.i('a0'), c, '190', 'annual', true, 'added', 'Prueba LSE1c', 'Prueba LSE1c: el 190.', '2025-01-01' from unnest(array[pg_temp.i('c1'), pg_temp.i('c2')]) c;
insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on) values (pg_temp.i('41'), pg_temp.i('a0'), pg_temp.i('c1'), '2026', '2026-01-01', '2026-12-31');
insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
select pg_temp.i('a0'), pg_temp.i('c1'), 'pymes', rpad(t, 8, '0'), t, 'Cuenta ' || t, 'template', 'manual' from unnest(array['640','465','4751']) t on conflict do nothing;
create function pg_temp.asiento_nomina() returns void language plpgsql as $$
declare e uuid;
begin
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type)
  values (pg_temp.i('a0'), pg_temp.i('c1'), pg_temp.i('41'), 4, '2026-11-30', 'Prueba LSE1c · nómina sin trabajador', 'manual') returning id into e;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, withholding_rate_id, withholding_base, withholding_model)
  select pg_temp.i('a0'), pg_temp.i('c1'), e, v.pos, ca.id, v.d, v.h, v.tipo, v.base, v.modelo
    from (values (1, '64000000', 900, 0, null::uuid, null::numeric, null::text),
                 (2, '47510000', 0, 90, (select id from public.withholding_rate where is_system and code = 'administradores' and valid_to is null), 900, '111'),
                 (3, '46500000', 0, 810, null, null, null)) v(pos, code, d, h, tipo, base, modelo)
    join public.company_account ca on ca.company_id = pg_temp.i('c1') and ca.code = v.code;
  perform public.journal_entry_validar(e);
end $$;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.i('e1'), 'role', 'authenticated')::text, true);
select pg_temp.asiento_nomina();
create function pg_temp.lineas(emp uuid, p uuid) returns numeric language sql as $$
  select coalesce(sum((l.frozen->>'integra')::numeric), 0) from public.tax_return_line l join public.tax_return r on r.id = l.tax_return_id
   where r.company_id = emp and r.form_code = '190' and l.frozen->>'perceptor' = p::text $$;
create function pg_temp.frase(emp uuid) returns int language sql as $$
  select count(*)::int from public.tax_return_check k join public.tax_return r on r.id = k.tax_return_id
   where r.company_id = emp and k.check_key = 'payroll_190' and k.title like '%nóminas sin empresa ese año%' $$;

select public.conta_impuesto_190_calcular(pg_temp.i('c1'), 2026) is not null, public.conta_impuesto_190_calcular(pg_temp.i('c2'), 2026) is not null;
select pg_temp.igual('8 · el 190 de A lleva lo suyo', pg_temp.lineas(pg_temp.i('c1'), pg_temp.i('a5')), 2000),
       pg_temp.igual('8 · y nada de B', pg_temp.lineas(pg_temp.i('c1'), pg_temp.i('a1')), 0),
       pg_temp.igual('8 · el de B lleva lo suyo', pg_temp.lineas(pg_temp.i('c2'), pg_temp.i('a1')), 1000),
       pg_temp.igual('8 · y nada de A', pg_temp.lineas(pg_temp.i('c2'), pg_temp.i('a5')), 0),
       pg_temp.igual('8 · sin nóminas sin empresa, la frase no sale', pg_temp.frase(pg_temp.i('c1')), 0);
insert into public.payroll_cost (account_id, employee_id, period_year, period_month, status, gross, irpf, employee_ss, source)
values (pg_temp.i('a0'), pg_temp.i('a6'), 2026, 10, 'definitiva', 500, 50, 30, 'manual');
select public.conta_impuesto_190_calcular(pg_temp.i('c1'), 2026) is not null, public.conta_impuesto_190_calcular(pg_temp.i('c2'), 2026) is not null;
select pg_temp.igual('8 · la sin empresa no entra en A ni en B', pg_temp.lineas(pg_temp.i('c1'), pg_temp.i('a6')) + pg_temp.lineas(pg_temp.i('c2'), pg_temp.i('a6')), 0),
       pg_temp.igual('8 · suma: A + B + sin empresa = todas las nóminas', pg_temp.lineas(pg_temp.i('c1'), pg_temp.i('a5')) + pg_temp.lineas(pg_temp.i('c2'), pg_temp.i('a1')) + 500,
                     (select sum(gross) from public.payroll_cost where account_id = pg_temp.i('a0') and period_year = 2026)),
       pg_temp.igual('8 · con una sin empresa, la frase sale', pg_temp.frase(pg_temp.i('c1')), 1);

-- ═══ 9 · Folvy, igual que antes ═══
do $$ begin
  if pg_temp.folvy('e5') <> current_setting('lse1c.antes_adm') or pg_temp.folvy('e6') <> current_setting('lse1c.antes_enc') then
    raise exception 'PRUEBA LSE1c · 9: Folvy ve distinto: % / % frente a % / %', pg_temp.folvy('e5'), pg_temp.folvy('e6'), current_setting('lse1c.antes_adm'), current_setting('lse1c.antes_enc');
  end if;
  raise notice 'ok · 9 · Folvy igual: administrador %, encargado %', pg_temp.folvy('e5'), pg_temp.folvy('e6');
end $$;
select pg_temp.igual('9 · el administrador de Folvy crea un local sin empresa', pg_temp.cuenta(pg_temp.i('e5'), $q$with u as (insert into public.locations (account_id, name) values (pg_temp.i('f0'), 'Local F3') returning 1) select count(*) from u$q$), 1);

-- ═══ 10 · Vuelta atrás ═══
\i supabase/vuelta-atras/20261227T0400_4wdf92_lse1c_centros_por_empresa.down.sql
select pg_temp.igual('10 · la columna ya no está', (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'locations' and column_name = 'company_id'), 0),
       pg_temp.igual('10 · ni los disparadores', (select count(*) from pg_trigger where tgname like 'trg_lse1c%'), 0),
       pg_temp.igual('10 · ni las políticas nuevas', (select count(*) from pg_policy where polname = 'acc_empresa' and polrelid::regclass::text in ('locations','open_shifts','schedules','shift_templates','open_shift_requests')), 0),
       pg_temp.igual('10 · el 190 vuelve a su frase', (select (prosrc like '%no se pueden repartir%')::int from pg_proc where proname = 'conta_impuesto_190_calcular'), 1);
rollback;

-- supabase/staging/sql/20261227_h8nwyh_lse1p_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T0600 (LSE1p · el perfil Laboral con límites) y de su vuelta atrás. En una transacción con ROLLBACK.
-- Todo inventado (T11). Cuenta A0 con marca, empresas A y B, un trabajador en cada una; perfiles: Laboral en todas, solo A, solo consulta y
-- Contable (laboral 0). Cuenta F0 sin marca (como Folvy): administrador, encargado y trabajador, iguales antes y después.
-- La puerta de la API se llama con request.path y request.method, como hace PostgREST. Se puede pasar aunque la migración ya esté puesta.
-- sin usuario: entra como cada persona con set_config('role', 'authenticated') dentro de pg_temp.cuenta.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA LSE1p: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select exists (select 1 from pg_proc where proname = 'lab_puedo_gestionar' and pronamespace = 'public'::regnamespace) as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261227T0600_h8nwyh_lse1p_perfil_laboral.down.sql
\endif
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('1e5e0000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba LSE1p', 'prueba-lse1p', 'sumied'),
  (pg_temp.i('f0'), 'Restaurante de Prueba LSE1p', 'prueba-lse1p-f', null);
insert into public.company (id, account_id, legal_name, tax_id) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111'), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222'),
  (pg_temp.i('c3'), pg_temp.i('f0'), 'Restaurante Inventado, S.L.', 'B00000333');
insert into public.locations (id, account_id, company_id, name) values (pg_temp.i('b1'), pg_temp.i('a0'), pg_temp.i('c1'), 'Centro A'),
  (pg_temp.i('b2'), pg_temp.i('a0'), pg_temp.i('c2'), 'Centro B'), (pg_temp.i('b3'), pg_temp.i('f0'), null, 'Local F1');
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-lse1p.example' from unnest(array['e1','e2','e3','e4','e5','e6','e7','e8']) n;
insert into public.employees (id, account_id, company_id, location_id, name, active) values
  (pg_temp.i('a1'), pg_temp.i('a0'), pg_temp.i('c1'), pg_temp.i('b1'), 'Trabajadora de A', true),
  (pg_temp.i('a2'), pg_temp.i('a0'), pg_temp.i('c2'), pg_temp.i('b2'), 'Trabajadora de B', true),
  (pg_temp.i('f1'), pg_temp.i('f0'), null, pg_temp.i('b3'), 'Camarero', true), (pg_temp.i('f4'), pg_temp.i('f0'), null, pg_temp.i('b3'), 'Encargado', true);
-- e1 administrador · e2 laboral en todas · e3 laboral solo A · e4 solo consulta · e5 contable · e6 admin Folvy · e7 encargado · e8 trabajador.
insert into public.user_profiles (user_id, account_id, role, active, display_name, employee_id) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin', null), (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Laboral', null),
  (pg_temp.i('e3'), pg_temp.i('a0'), 'worker', true, 'Laboral A', null), (pg_temp.i('e4'), pg_temp.i('a0'), 'worker', true, 'Consulta', null),
  (pg_temp.i('e5'), pg_temp.i('a0'), 'manager', true, 'Contable', null), (pg_temp.i('e6'), pg_temp.i('f0'), 'admin', true, 'Admin Folvy', null),
  (pg_temp.i('e7'), pg_temp.i('f0'), 'manager', true, 'Encargado', pg_temp.i('f4')), (pg_temp.i('e8'), pg_temp.i('f0'), 'worker', true, 'Trabajador', pg_temp.i('f1'));
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'laboral', '{"personal": 2}', true, '{}'),
  (pg_temp.i('a0'), pg_temp.i('e3'), 'laboral', '{"personal": 2}', false, array[pg_temp.i('c1')]),
  (pg_temp.i('a0'), pg_temp.i('e4'), 'consulta', '{"personal": 1}', true, '{}'),
  (pg_temp.i('a0'), pg_temp.i('e5'), 'contable', '{"personal": 0, "contabilidad": 3}', true, '{}');
insert into public.clock_entries (account_id, location_id_at_clock, employee_id, type, datetime, real_datetime)
select pg_temp.i('a0'), l, e, 'entrada', '2026-11-02 09:00+01', '2026-11-02 09:00+01' from (values (pg_temp.i('a1'), pg_temp.i('b1')), (pg_temp.i('a2'), pg_temp.i('b2'))) v(e, l);
insert into public.vacations (account_id, employee_id, start_date, end_date, type) select pg_temp.i('a0'), e, '2026-11-02', '2026-11-03', 'baja_medica' from unnest(array[pg_temp.i('a1'), pg_temp.i('a2')]) e;
insert into public.payroll_cost (account_id, employee_id, period_year, period_month, status, gross, source)
select pg_temp.i('a0'), e, 2026, 10, 'definitiva', 1000, 'manual' from unnest(array[pg_temp.i('a1'), pg_temp.i('a2')]) e;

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
  if p_vale is distinct from p_esperado then raise exception 'PRUEBA LSE1p · %: salió % y se esperaba %', p_que, p_vale, p_esperado; end if;
  raise notice 'ok · % = %', p_que, p_vale;
end $$;

create function pg_temp.puerta(p_user uuid, p_metodo text, p_ruta text) returns int language plpgsql as $$
declare r int := 1;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('request.path', p_ruta, true);
  perform set_config('request.method', p_metodo, true);
  begin perform public.conta_antes_de_cada_peticion(); exception when insufficient_privilege then r := 0; end;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  return r;
end $$;
create function pg_temp.n(u text, t text, donde text default 'true') returns bigint language sql as $$
  select pg_temp.cuenta(pg_temp.i(u), format('select count(*) from public.%I where account_id = %L and %s', t, pg_temp.i('a0'), donde)) $$;
create function pg_temp.folvy(u text) returns text language sql as $$
  select string_agg(pg_temp.cuenta(pg_temp.i(u), format('select count(*) from public.%I where account_id = %L', t, pg_temp.i('f0')))::text, '/' order by t)
    from unnest(array['employees','locations','clock_entries','schedules']) t $$;
insert into public.clock_entries (account_id, location_id_at_clock, employee_id, type, datetime, real_datetime)
select pg_temp.i('f0'), pg_temp.i('b3'), e, 'entrada', '2026-11-02 09:00+01', '2026-11-02 09:00+01' from unnest(array[pg_temp.i('f1'), pg_temp.i('f4')]) e;
select set_config('lse1p.f6', pg_temp.folvy('e6'), false), set_config('lse1p.f7', pg_temp.folvy('e7'), false), set_config('lse1p.f8', pg_temp.folvy('e8'), false) \gset

\i supabase/migrations/20261227T0600_h8nwyh_lse1p_perfil_laboral.sql
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select public._acc_clasificar() > 0;
-- ═══ 1 · Leer: tabla a tabla, con cada perfil ═══
do $$
declare t text;
begin
  foreach t in array array['employees','clock_entries','vacations','payroll_cost','locations'] loop
    perform pg_temp.igual('1 · administrador · ' || t, pg_temp.n('e1', t), 2);
    perform pg_temp.igual('1 · laboral en todas · ' || t, pg_temp.n('e2', t), 2);
    perform pg_temp.igual('1 · laboral solo A · ' || t, pg_temp.n('e3', t), 1);
    perform pg_temp.igual('1 · solo consulta · ' || t, pg_temp.n('e4', t), 2);
    -- locations no pide laboral (es también de la contabilidad y de Folvy): solo la empresa.
    perform pg_temp.igual('1 · contable · ' || t, pg_temp.n('e5', t), case when t = 'locations' then 2 else 0 end);
  end loop;
end $$;
-- La puerta: con laboral se lee; el contable no, tampoco pidiendo company?select=*,employees(*) (lo incrustado lo tapa la política, arriba).
select pg_temp.igual('1 · puerta: laboral lee employees', pg_temp.puerta(pg_temp.i('e2'), 'GET', '/employees'), 1),
       pg_temp.igual('1 · puerta: contable no lee employees', pg_temp.puerta(pg_temp.i('e5'), 'GET', '/employees'), 0),
       pg_temp.igual('1 · puerta: company sí (comun)', pg_temp.puerta(pg_temp.i('e5'), 'GET', '/company'), 1),
       pg_temp.igual('1 · puerta: las ventas siguen cerradas', pg_temp.puerta(pg_temp.i('e2'), 'GET', '/sale'), 0),
       pg_temp.igual('1 · puerta: función de ver, el de consulta', pg_temp.puerta(pg_temp.i('e4'), 'POST', '/rpc/informe_registro_jornada'), 1),
       pg_temp.igual('1 · puerta: función de cambiar, el de consulta no', pg_temp.puerta(pg_temp.i('e4'), 'POST', '/rpc/edit_clock_entry'), 0),
       pg_temp.igual('1 · puerta: modificar no borra (rpc)', pg_temp.puerta(pg_temp.i('e2'), 'POST', '/rpc/void_clock_entry'), 0),
       pg_temp.igual('1 · puerta: modificar no borra (tabla)', pg_temp.puerta(pg_temp.i('e2'), 'DELETE', '/employees'), 0),
       pg_temp.igual('1 · puerta: consulta no cambia', pg_temp.puerta(pg_temp.i('e4'), 'PATCH', '/employees'), 0),
       pg_temp.igual('1 · puerta: nadie con límites se da permisos', pg_temp.puerta(pg_temp.i('e2'), 'POST', '/rpc/conta_acceso_guardar'), 0),
       pg_temp.igual('1 · puerta: ni escribe manager_permissions', pg_temp.puerta(pg_temp.i('e2'), 'PATCH', '/manager_permissions'), 0);

-- ═══ 2 · Cambiar ═══
create function pg_temp.toca(u text, emp text) returns bigint language sql as $$
  select pg_temp.cuenta(pg_temp.i(u), format('with x as (update public.employees set phone = %L where id = %L returning 1) select count(*) from x', '600000000', pg_temp.i(emp))) $$;
select pg_temp.igual('2 · laboral en todas cambia a B', pg_temp.toca('e2', 'a2'), 1),
       pg_temp.igual('2 · solo A cambia a A', pg_temp.toca('e3', 'a1'), 1),
       pg_temp.igual('2 · solo A no cambia a B', pg_temp.toca('e3', 'a2'), 0),
       pg_temp.igual('2 · consulta no cambia', pg_temp.toca('e4', 'a1'), 0),
       pg_temp.igual('2 · contable no cambia', pg_temp.toca('e5', 'a1'), 0),
       pg_temp.igual('2 · modificar no borra (política)', pg_temp.cuenta(pg_temp.i('e2'), $q$with x as (delete from public.vacations where employee_id = pg_temp.i('a1') returning 1) select count(*) from x$q$), 0),
       pg_temp.igual('2 · solo A apunta una ausencia en A', pg_temp.cuenta(pg_temp.i('e3'), $q$with x as (insert into public.vacations (account_id, employee_id, start_date, end_date, type) values (pg_temp.i('a0'), pg_temp.i('a1'), '2026-11-10', '2026-11-10', 'vacaciones') returning 1) select count(*) from x$q$), 1);
select pg_temp.falla($q$with x as (insert into public.vacations (account_id, employee_id, start_date, end_date, type) values (pg_temp.i('a0'), pg_temp.i('a2'), '2026-11-10', '2026-11-10', 'vacaciones') returning 1) select count(*) from x$q$, 'row-level security', pg_temp.i('e3'));
select pg_temp.falla($q$with x as (insert into public.locations (account_id, company_id, name) values (pg_temp.i('a0'), pg_temp.i('c2'), 'Otro') returning 1) select count(*) from x$q$, 'row-level security', pg_temp.i('e3'));
select pg_temp.igual('2 · solo A crea un turno en su centro', pg_temp.cuenta(pg_temp.i('e3'), $q$with x as (insert into public.open_shifts (account_id, location_id, date, start_time, end_time) values (pg_temp.i('a0'), pg_temp.i('b1'), '2026-11-04', '09:00', '13:00') returning 1) select count(*) from x$q$), 1);
select pg_temp.falla($q$with x as (insert into public.staff_role (account_id, name) values (pg_temp.i('a0'), 'Puesto') returning 1) select count(*) from x$q$, 'row-level security', pg_temp.i('e3'));

-- ═══ 3 · Las funciones que pedían administrador ═══
create function pg_temp.fich(u text, emp text) returns bigint language sql as $$
  select pg_temp.cuenta(pg_temp.i(u), format($f$select count(*) from (select public.add_manual_clock_entry(%L, 'salida', '2026-11-02 17:00+01', 'Prueba', 'x', false)) y$f$, pg_temp.i(emp))) $$;
select pg_temp.igual('3 · solo A ficha a mano en A', pg_temp.fich('e3', 'a1'), 1);
select pg_temp.falla($q$select pg_temp.fich('e3', 'a2')$q$, 'NO_AUTORIZADO');
select pg_temp.falla($q$select pg_temp.fich('e4', 'a1')$q$, 'NO_AUTORIZADO');
select pg_temp.igual('3 · gestión de altas: laboral', pg_temp.cuenta(pg_temp.i('e2'), 'select count(public.lab_puedo_gestionar())'), 1),
       pg_temp.igual('3 · gestión de altas: consulta no', pg_temp.cuenta(pg_temp.i('e4'), 'select count(public.lab_puedo_gestionar())'), 0),
       pg_temp.igual('3 · botones: laboral gestiona', pg_temp.cuenta(pg_temp.i('e2'), format($q$select (public.get_effective_permissions(%L)->>'can_manage_employees')::boolean::int$q$, pg_temp.i('a0'))), 1),
       pg_temp.igual('3 · botones: consulta no gestiona', pg_temp.cuenta(pg_temp.i('e4'), format($q$select (public.get_effective_permissions(%L)->>'can_manage_employees')::boolean::int$q$, pg_temp.i('a0'))), 0);

-- ═══ 3b · Lo de la revisión: ajustes de vacaciones, lo de todo el despacho, anular por corrección y fases ═══
insert into public.vacation_settings (account_id, employee_id) values (pg_temp.i('a0'), pg_temp.i('a2'));
select pg_temp.igual('3b · solo A no lee el ajuste de B', pg_temp.n('e3', 'vacation_settings', 'employee_id is not null'), 0),
       pg_temp.igual('3b · contable tampoco', pg_temp.n('e5', 'vacation_settings', 'employee_id is not null'), 0),
       pg_temp.igual('3b · laboral en todas sí', pg_temp.n('e2', 'vacation_settings', 'employee_id is not null'), 1);
insert into public.course (id, account_id, code, title, delivery_mode, status) values (pg_temp.i('81'), pg_temp.i('a0'), 'LSE1P', 'Curso de prueba', 'solo_archivo', 'published');
-- Un «manager» con límites solo A (lo que queda al poner límites a un administrador) no cambia lo de todo el despacho.
update public.user_profiles set role = 'manager' where user_id = pg_temp.i('e3');
select pg_temp.igual('3b · manager solo A no cambia un curso', pg_temp.cuenta(pg_temp.i('e3'), $q$with x as (update public.course set title = 'x' where id = pg_temp.i('81') returning 1) select count(*) from x$q$), 0),
       pg_temp.igual('3b · laboral en todas sí', pg_temp.cuenta(pg_temp.i('e2'), $q$with x as (update public.course set title = 'y' where id = pg_temp.i('81') returning 1) select count(*) from x$q$), 1);
update public.user_profiles set role = 'worker' where user_id = pg_temp.i('e3');
-- Anular por corrección es borrar.
select pg_temp.cuenta(pg_temp.i('e2'), format($q$select count(*) from (select public.request_clock_correction(%L, %L, 'void', 'Prueba', %L)) y$q$, pg_temp.i('a1'), pg_temp.i('a1'),
  (select id from public.clock_entries where employee_id = pg_temp.i('a1') order by datetime limit 1)));
select pg_temp.falla(format($q$select count(*) from (select public.resolve_clock_correction(%L, true)) y$q$,
  (select id from public.clock_correction_request where employee_id = pg_temp.i('a1') and kind = 'void')), 'NO_AUTORIZADO', pg_temp.i('e2'));
-- Fases: el perfil Laboral las libera de verdad.
insert into public.training_path (id, account_id, name) values (pg_temp.i('91'), pg_temp.i('a0'), 'Itinerario de prueba');
insert into public.training_path_progress (employee_id, path_id, phase, state, account_id) values (pg_temp.i('a1'), pg_temp.i('91'), 'dia_1', 'pendiente', pg_temp.i('a0'));
select pg_temp.igual('3b · libera la fase de una persona', pg_temp.cuenta(pg_temp.i('e2'), format($q$select (public.release_next_phase(%L, %L)->>'state' = 'liberada')::int$q$, pg_temp.i('a1'), pg_temp.i('91'))), 1);
select pg_temp.igual('3b · puerta: el PIN del kiosko pide cambiar', pg_temp.puerta(pg_temp.i('e4'), 'POST', '/rpc/kiosko_comprobar_pin'), 0);

-- ═══ 4 · Folvy igual que antes, y las políticas completas ═══
do $$ declare u text; begin
  foreach u in array array['6','7','8'] loop
    if pg_temp.folvy('e' || u) <> current_setting('lse1p.f' || u) then
      raise exception 'PRUEBA LSE1p · Folvy ve distinto con e%: % y antes %', u, pg_temp.folvy('e' || u), current_setting('lse1p.f' || u);
    end if;
    raise notice 'ok · 4 · Folvy igual e%: %', u, pg_temp.folvy('e' || u);
  end loop;
end $$;
-- acc_limite completas: lo mío no añade ninguna «propia» sin su política (lo demás lo pone el cron, tabla a tabla).
select pg_temp.igual('4 · ninguna propia a mano sin acc_limite', (select count(*) from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.origen = 'mano'
  and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = r.recurso and p.policyname = 'acc_limite')), 0);
select public._acc_clasificar() >= 0;
select pg_temp.igual('4 · el cron no borra lo puesto a mano', (select count(*) from public.conta_acceso_recurso where tipo = 'tabla' and recurso = 'employees' and origen = 'mano' and propia), 1);

-- 4b · Cada tabla tocada tiene su política del Laboral (current_user_ve_persona y las demás).
do $$ declare t text; begin
  foreach t in array array['clockout_reminder_log','course','course_assignment','course_attempt','course_certificate','course_option',
    'course_practical_check','course_practical_item','course_question','course_section','course_signature','documents',
    'employee_availability','employee_formations','employee_notifications','employees','locations','monthly_balance_closures',
    'open_shift_requests','open_shifts','payroll_cost','payroll_inbox','registro_jornada_enlace','schedules','shift_swap_requests',
    'shift_templates','staff_role','training_notice','training_path','training_path_item','training_path_progress','vacation_settings','vacations'] loop
    if not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t
                    and coalesce(p.qual, '') || coalesce(p.with_check, '') ~ 'laboral|_lab_') then
      raise exception 'PRUEBA LSE1p · % sin política del Laboral', t;
    end if;
  end loop;
  -- Y el almacén (storage.objects), donde lo haya.
  if to_regclass('storage.objects') is not null and (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects'
      and policyname in ('lab_curso_fotos', 'lab_certificados', 'acc_borrar_personal')) <> 3 then
    raise exception 'PRUEBA LSE1p · faltan políticas en storage.objects';
  end if;
  raise notice 'ok · 4b · todas las tablas con su política del Laboral';
end $$;

-- ═══ 5 · Vuelta atrás ═══
\i supabase/vuelta-atras/20261227T0600_h8nwyh_lse1p_perfil_laboral.down.sql
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select pg_temp.igual('5 · sin lo clasificado a mano', (select count(*) from public.conta_acceso_recurso where recurso in ('employees','lab_puedo_gestionar')), 0),
       pg_temp.igual('5 · sin políticas nuevas', (select count(*) from pg_policy where polname in ('lab_leer','lab_crear','lab_cambiar','lab_borrar','acc_crear','acc_cambiar','acc_borrar')), 0),
       pg_temp.igual('5 · el laboral ya no ve', pg_temp.n('e2', 'employees'), 0),
       pg_temp.igual('5 · Folvy igual', (pg_temp.folvy('e6') = current_setting('lse1p.f6'))::int, 1);
rollback;

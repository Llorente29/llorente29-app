-- supabase/staging/sql/20261226_a7r6lw_lse1a_empresa_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T2300 (LSE1a · cada trabajador es de una empresa) y de su vuelta atrás. En una transacción con ROLLBACK. Todo inventado (T11).
-- Cuenta A0 con dos empresas (A y B) y un trabajador en cada una, con contrato, condición, nómina, ficha laboral, fichaje y vacaciones, y uno SIN empresa.
-- Cuenta F0 con una sola empresa (como Folvy) y dos locales. Cuenta D0 ajena.
--   1 · Gestor limitado a A: ve lo de A y NADA de B (ni del que no tiene empresa) en cada tabla, y tampoco en lab_ficha, informe_registro_jornada,
--       export_gestoria_mensual, empleados_datos_privados, fuente_nominas_mes_v1.
--   2 · Gestor limitado a A no puede crear ni cambiar nada en B.
--   3 · Gestor con todas: ve las dos y al que no tiene empresa. Limitado: no.
--   4 · Trabajador de A: se ve a sí mismo y no ve a B.
--   5 · Folvy (administrador y encargado de un local): lo mismo que antes.
--   6 · Alta sin empresa: en cuenta de una, se pone sola; en cuenta de dos, queda nula y no falla.
--   7 · Empresa de otra cuenta: error.
--   8 · Cambiar de empresa a un trabajador arrastra contrato, condición, ficha y nóminas.
--   9 · Una nómina sin casar de la empresa A no se asigna a un trabajador de la B.
--  10 · La vuelta atrás lo devuelve todo (incluida la clave de lab_centro_local).
--  11 · El mismo centro y el mismo NIF en dos empresas: dos filas de centro, dos fichas, nada se pisa.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA LSE1a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ═══ El mundo, ANTES de la migración (para que el relleno tenga algo que rellenar) ═══
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('1a5e0000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug) values (pg_temp.i('a0'), 'Despacho de Prueba LSE1a', 'prueba-lse1a'),
  (pg_temp.i('f0'), 'Restaurante de Prueba LSE1a', 'prueba-lse1a-f'), (pg_temp.i('d0'), 'Ajena de Prueba LSE1a', 'prueba-lse1a-d');
insert into public.company (id, account_id, legal_name, tax_id) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000011'), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000022'),
  (pg_temp.i('c3'), pg_temp.i('f0'), 'Restaurante Inventado, S.L.', 'B00000033'), (pg_temp.i('c4'), pg_temp.i('d0'), 'Ajena Inventada, S.L.', 'B00000044');
insert into public.locations (id, account_id, name) values (pg_temp.i('b1'), pg_temp.i('a0'), 'Local A0'), (pg_temp.i('b2'), pg_temp.i('f0'), 'Local F1'), (pg_temp.i('b3'), pg_temp.i('f0'), 'Local F2');
insert into public.location_company (location_id, company_id, account_id) values (pg_temp.i('b1'), pg_temp.i('c1'), pg_temp.i('a0'));
insert into auth.users (id, email) values (pg_temp.i('e1'), 'admin@prueba-lse1a.example'), (pg_temp.i('e2'), 'limitada@prueba-lse1a.example'),
  (pg_temp.i('e3'), 'todas@prueba-lse1a.example'), (pg_temp.i('e4'), 'trabajador@prueba-lse1a.example'), (pg_temp.i('e5'), 'admin-f@prueba-lse1a.example'),
  (pg_temp.i('e6'), 'encargado-f@prueba-lse1a.example');
-- Trabajadores (sin disparadores nuevos: todavía no existen): a1 de la empresa A, b1 de la B, n1 sin empresa (la cuenta tiene dos), f1 y f2 de Folvy.
insert into public.employees (id, account_id, location_id, name, dni, active) values
  (pg_temp.i('a1'), pg_temp.i('a0'), pg_temp.i('b1'), 'Trabajadora de A', '00000001R', true), (pg_temp.i('b1'), pg_temp.i('a0'), pg_temp.i('b1'), 'Trabajadora de B', '00000002W', true),
  (pg_temp.i('91'), pg_temp.i('a0'), pg_temp.i('b1'), 'Trabajadora sin empresa', '00000003A', true),
  (pg_temp.i('f1'), pg_temp.i('f0'), pg_temp.i('b2'), 'Camarero uno', '00000004G', true), (pg_temp.i('f2'), pg_temp.i('f0'), pg_temp.i('b3'), 'Camarero dos', '00000005M', true),
  (pg_temp.i('f4'), pg_temp.i('f0'), pg_temp.i('b2'), 'Encargado del local uno', '00000006Y', true);
insert into public.user_profiles (user_id, account_id, role, active, display_name, employee_id) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A0', null), (pg_temp.i('e2'), pg_temp.i('a0'), 'admin', true, 'Limitada a A', null),
  (pg_temp.i('e3'), pg_temp.i('a0'), 'admin', true, 'Con todas', null), (pg_temp.i('e4'), pg_temp.i('a0'), 'worker', true, 'Trabajadora A', pg_temp.i('a1')),
  (pg_temp.i('e5'), pg_temp.i('f0'), 'admin', true, 'Admin Folvy', null), (pg_temp.i('e6'), pg_temp.i('f0'), 'manager', true, 'Encargado F1', pg_temp.i('f4'));
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'personalizado', '{"laboral": 2, "personal": 2}', false, array[pg_temp.i('c1')]),
  (pg_temp.i('a0'), pg_temp.i('e3'), 'personalizado', '{"laboral": 2, "personal": 2}', true, '{}');
insert into public.conta_acceso_recurso (tipo, recurso, modulo, nivel, propia, origen)
select 'tabla', t, 'laboral', 1, false, 'mano'
  from unnest(array['lab_persona','lab_contrato','lab_contrato_condicion','lab_persona_concepto','lab_modelo_145','lab_cambio','lab_centro_local','lab_import_lote','lab_import_fila']) t
on conflict do nothing;
insert into public.lab_permiso (account_id, user_id) values (pg_temp.i('a0'), pg_temp.i('e2')), (pg_temp.i('a0'), pg_temp.i('e3')) on conflict do nothing;
-- Contrato, condición, ficha, nómina, fichaje y vacaciones de a1, b1 y n1.
insert into public.lab_persona (employee_id, account_id) select e.id, e.account_id from public.employees e where e.account_id = pg_temp.i('a0');
insert into public.lab_contrato (id, account_id, employee_id, numero, fecha_alta) select ('1a5e0000-0000-4000-8000-0000000001' || right(e.id::text, 2))::uuid, e.account_id, e.id, '1', '2026-01-01' from public.employees e where e.account_id = pg_temp.i('a0');
insert into public.lab_contrato_condicion (account_id, contrato_id, vigente_desde) select k.account_id, k.id, '2026-01-01' from public.lab_contrato k where k.account_id = pg_temp.i('a0');
insert into public.payroll_cost (account_id, employee_id, period_year, period_month, status, gross, net) select e.account_id, e.id, 2026, 10, 'definitiva', 1000, 800 from public.employees e where e.account_id = pg_temp.i('a0');
insert into public.clock_entries (employee_id, type, account_id, datetime) select e.id, 'entrada', e.account_id, '2026-10-05 08:00+02' from public.employees e where e.account_id = pg_temp.i('a0');
insert into public.vacations (employee_id, type, start_date, end_date, account_id) select e.id, 'vacaciones', '2026-08-03', '2026-08-07', e.account_id from public.employees e where e.account_id = pg_temp.i('a0');
-- La nómina sin casar de la empresa A (se mira en 9; la empresa se pone a mano porque la cuenta tiene dos).
insert into public.payroll_inbox (id, account_id, period_year, period_month, gross, status) values (pg_temp.i('d1'), pg_temp.i('a0'), 2026, 10, 1000, 'unmatched');

-- ═══ Ayudas y lo que se ve ANTES (Folvy tiene que ver lo mismo después) ═══
select set_config('lse1a.e1', pg_temp.i('e1')::text, false), set_config('lse1a.e2', pg_temp.i('e2')::text, false), set_config('lse1a.e3', pg_temp.i('e3')::text, false),
       set_config('lse1a.e4', pg_temp.i('e4')::text, false), set_config('lse1a.e5', pg_temp.i('e5')::text, false), set_config('lse1a.e6', pg_temp.i('e6')::text, false) \gset
create function pg_temp.cuenta(p_user uuid, p_sql text) returns bigint language plpgsql as $$
declare n bigint;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  begin execute p_sql into n; exception when others then perform set_config('role', 'none', true); raise; end;
  perform set_config('role', 'none', true);
  return n;
end $$;
-- Lo que dice una llamada que debe fallar: el texto del error, o 'OK' si no falla.
create function pg_temp.falla(p_user uuid, p_sql text) returns text language plpgsql as $$
begin
  perform pg_temp.cuenta(p_user, p_sql);
  return 'OK';
exception when others then return sqlerrm;
end $$;
create function pg_temp.igual(p_que text, p_vale bigint, p_esperado bigint) returns void language plpgsql as $$
begin
  if p_vale is distinct from p_esperado then raise exception 'PRUEBA LSE1a · %: salió % y se esperaba %', p_que, p_vale, p_esperado; end if;
  raise notice 'ok · % = %', p_que, p_vale;
end $$;

select set_config('lse1a.antes_enc', pg_temp.cuenta(pg_temp.i('e6'), format($q$select count(*) from public.employees where account_id = %L$q$, pg_temp.i('f0')))::text, false),
       set_config('lse1a.antes_adm', pg_temp.cuenta(pg_temp.i('e5'), format($q$select count(*) from public.employees where account_id = %L$q$, pg_temp.i('f0')))::text, false),
       set_config('lse1a.antes_trab', pg_temp.cuenta(pg_temp.i('e4'), format($q$select count(*) from public.employees where account_id = %L$q$, pg_temp.i('a0')))::text, false),
       set_config('lse1a.antes_enc_pc', pg_temp.cuenta(pg_temp.i('e6'), format($q$select count(*) from public.clock_entries where account_id = %L$q$, pg_temp.i('f0')))::text, false) \gset

\i supabase/migrations/20261226T2300_a7r6lw_lse1a_trabajador_por_empresa.sql
-- Las empresas de a1 y b1 son lo que dice el mundo (en la cuenta de dos, el relleno no adivina): se les pone a mano, como lo hará la pantalla de LSE1b.
update public.employees set company_id = pg_temp.i('c1') where id = pg_temp.i('a1');
update public.employees set company_id = pg_temp.i('c2') where id = pg_temp.i('b1');
update public.payroll_inbox set company_id = pg_temp.i('c1') where id = pg_temp.i('d1');

-- ═══ Ayudas: cuántas filas ve una persona, y qué dice una llamada hecha por ella ═══
-- ═══ 0 · Lo que dejó el relleno ═══
do $$
begin
  perform pg_temp.igual('F0 (una empresa): los tres con empresa', (select count(*) from public.employees where account_id = pg_temp.i('f0') and company_id = pg_temp.i('c3')), 3);
  perform pg_temp.igual('A0 (dos empresas): el de sin empresa sigue sin ella (nada adivinado)', (select count(*) from public.employees where id = pg_temp.i('91') and company_id is null), 1);
  perform pg_temp.igual('A0: al ponerles empresa a a1 y b1, su contrato, ficha, condición y nómina la copian (4 cosas × 2)',
    (select count(*) from public.lab_contrato where account_id = pg_temp.i('a0') and company_id is not null) + (select count(*) from public.lab_persona where account_id = pg_temp.i('a0') and company_id is not null)
    + (select count(*) from public.lab_contrato_condicion where account_id = pg_temp.i('a0') and company_id is not null) + (select count(*) from public.payroll_cost where account_id = pg_temp.i('a0') and company_id is not null), 8);
end $$;
-- (en A0 el relleno no puso nada y las empresas se pusieron DESPUÉS: las copias llegan por el disparador de cambio, que se prueba en el 8)

-- ═══ 8 (antes, para tener lo copiado) · Cambiar de empresa arrastra ═══
update public.employees set company_id = null where id in (pg_temp.i('a1'), pg_temp.i('b1'));
update public.employees set company_id = pg_temp.i('c1') where id = pg_temp.i('a1');
update public.employees set company_id = pg_temp.i('c2') where id = pg_temp.i('b1');
do $$
begin
  perform pg_temp.igual('8 · a1 → empresa A: su contrato, condición, ficha y nómina la siguen', (select count(*) from public.lab_contrato k join public.lab_contrato_condicion c on c.contrato_id = k.id
     join public.lab_persona p on p.employee_id = k.employee_id join public.payroll_cost n on n.employee_id = k.employee_id
    where k.employee_id = pg_temp.i('a1') and k.company_id = pg_temp.i('c1') and c.company_id = pg_temp.i('c1') and p.company_id = pg_temp.i('c1') and n.company_id = pg_temp.i('c1')), 1);
  perform pg_temp.igual('8 · b1 → empresa B: igual', (select count(*) from public.lab_contrato k join public.payroll_cost n on n.employee_id = k.employee_id
    where k.employee_id = pg_temp.i('b1') and k.company_id = pg_temp.i('c2') and n.company_id = pg_temp.i('c2')), 1);
  perform pg_temp.igual('8 · el que no tiene empresa: sus copias, sin empresa', (select count(*) from public.lab_contrato k join public.payroll_cost n on n.employee_id = k.employee_id
    where k.employee_id = pg_temp.i('91') and k.company_id is null and n.company_id is null), 1);
  -- Y cambia de nuevo: b1 pasa a la A y sus cosas con él.
  update public.employees set company_id = pg_temp.i('c1') where id = pg_temp.i('b1');
  perform pg_temp.igual('8 · b1 pasa a la A: contrato y nómina con él', (select count(*) from public.lab_contrato k join public.payroll_cost n on n.employee_id = k.employee_id
    where k.employee_id = pg_temp.i('b1') and k.company_id = pg_temp.i('c1') and n.company_id = pg_temp.i('c1')), 1);
  update public.employees set company_id = pg_temp.i('c2') where id = pg_temp.i('b1');
  -- Una copia que llega con otra empresa: se queda la del trabajador.
  update public.lab_contrato set company_id = pg_temp.i('c1') where employee_id = pg_temp.i('b1');
  perform pg_temp.igual('8 · una copia que llega con otra empresa se corrige a la del trabajador', (select count(*) from public.lab_contrato where employee_id = pg_temp.i('b1') and company_id = pg_temp.i('c2')), 1);
end $$;

-- ═══ 1 · Gestor limitado a A (e2) ═══
do $$
declare u uuid := current_setting('lse1a.e2')::uuid; d date := '2026-10-01';
begin
  perform pg_temp.igual('1 · employees: ve a1 y no a b1 ni a n1', pg_temp.cuenta(u, format($q$select count(*) from public.employees where account_id = %L$q$, pg_temp.i('a0'))), 1);
  perform pg_temp.igual('1 · lab_persona', pg_temp.cuenta(u, 'select count(*) from public.lab_persona'), 1);
  perform pg_temp.igual('1 · lab_contrato', pg_temp.cuenta(u, 'select count(*) from public.lab_contrato'), 1);
  perform pg_temp.igual('1 · lab_contrato_condicion', pg_temp.cuenta(u, 'select count(*) from public.lab_contrato_condicion'), 1);
  perform pg_temp.igual('1 · payroll_cost', pg_temp.cuenta(u, format($q$select count(*) from public.payroll_cost where account_id = %L$q$, pg_temp.i('a0'))), 1);
  perform pg_temp.igual('1 · clock_entries', pg_temp.cuenta(u, format($q$select count(*) from public.clock_entries where account_id = %L$q$, pg_temp.i('a0'))), 1);
  perform pg_temp.igual('1 · vacations', pg_temp.cuenta(u, format($q$select count(*) from public.vacations where account_id = %L$q$, pg_temp.i('a0'))), 1);
  perform pg_temp.igual('1 · payroll_inbox (la de la empresa A)', pg_temp.cuenta(u, 'select count(*) from public.payroll_inbox'), 1);
  perform pg_temp.igual('1 · lab_ficha de a1: la ve', pg_temp.cuenta(u, format($q$select (public.lab_ficha(%L) is not null)::int$q$, pg_temp.i('a1'))), 1);
  if pg_temp.falla(u, format($q$select (public.lab_ficha(%L) is not null)::int$q$, pg_temp.i('b1'))) !~ 'NO_AUTORIZADO' then raise exception 'PRUEBA LSE1a: lab_ficha de b1 no debía verse: %', pg_temp.falla(u, format($q$select (public.lab_ficha(%L) is not null)::int$q$, pg_temp.i('b1'))); end if;
  if pg_temp.falla(u, format($q$select (public.lab_ficha(%L) is not null)::int$q$, pg_temp.i('91'))) !~ 'NO_AUTORIZADO' then raise exception 'PRUEBA LSE1a: lab_ficha del que no tiene empresa no debía verse'; end if;
  if pg_temp.falla(u, format($q$select (public.informe_registro_jornada(%L, %L, %L) is not null)::int$q$, pg_temp.i('b1'), d, d + 30)) !~ 'NO_AUTORIZADO' then raise exception 'PRUEBA LSE1a: el informe de b1 no debía verse'; end if;
  perform pg_temp.igual('1 · informe_registro_jornada de a1: lo ve', pg_temp.cuenta(u, format($q$select (public.informe_registro_jornada(%L, %L, %L) is not null)::int$q$, pg_temp.i('a1'), d, d + 30)), 1);
  perform pg_temp.igual('1 · export_gestoria_mensual: solo a1', pg_temp.cuenta(u, format($q$select count(*) from public.export_gestoria_mensual(%L, %L, %L)$q$, pg_temp.i('a0'), d, d + 30)), 1);
  perform pg_temp.igual('1 · empleados_datos_privados: solo a1', pg_temp.cuenta(u, format($q$select count(*) from public.empleados_datos_privados(%L)$q$, pg_temp.i('a0'))), 1);
  -- Con empresa en la nómina manda la empresa; las sin empresa siguen el criterio de siempre (por local): aquí cuenta la de a1 y la del que no tiene empresa.
  perform pg_temp.igual('1 · fuente_nominas_mes_v1 de la empresa A: la suya y la sin empresa', pg_temp.cuenta(u, format($q$select coalesce(sum(trabajadores), 0) from public.fuente_nominas_mes_v1(%L, %L)$q$, pg_temp.i('c1'), d)), 2);
  -- B3 (revisión): la nómina de B cuenta en B aunque su trabajador no esté en un local enlazado a B.
  perform pg_temp.igual('1 · fuente_nominas_mes_v1 de la empresa B: la de b1', pg_temp.cuenta(current_setting('lse1a.e3')::uuid, format($q$select coalesce(sum(trabajadores), 0) from public.fuente_nominas_mes_v1(%L, %L)$q$, pg_temp.i('c2'), d)), 1);
  if pg_temp.falla(u, format($q$select (public.lab_poner_iban(%L, 'ES9121000418450200051332') is not null)::int$q$, pg_temp.i('b1'))) !~ 'NO_AUTORIZADO' then raise exception 'PRUEBA LSE1a: el IBAN de b1 no debía ponerse'; end if;
  -- El 190: el texto de producción tiene el filtro por empresa (no se corre entero aquí: pide modelos y 111 presentados).
  perform pg_temp.igual('1 · el 190 filtra las nóminas por empresa', (select (pg_get_functiondef('public.conta_impuesto_190_calcular(uuid,integer)'::regprocedure) like '%pc.company_id = p_company%')::int), 1);
end $$;

-- ═══ 2 · Gestor limitado a A no puede crear ni cambiar nada en B ═══
do $$
declare u uuid := current_setting('lse1a.e2')::uuid;
begin
  if pg_temp.falla(u, format($q$insert into public.employees (account_id, location_id, name, company_id) values (%L, %L, 'Intrusa', %L)$q$, pg_temp.i('a0'), pg_temp.i('b1'), pg_temp.i('c2'))) = 'OK' then
    raise exception 'PRUEBA LSE1a: el gestor de A creó un trabajador en B'; end if;
  if pg_temp.falla(u, format($q$insert into public.employees (account_id, location_id, name) values (%L, %L, 'Sin empresa')$q$, pg_temp.i('a0'), pg_temp.i('b1'))) = 'OK' then
    raise exception 'PRUEBA LSE1a: el gestor de A creó un trabajador sin empresa en una cuenta de dos'; end if;
  perform pg_temp.igual('2 · cambiar al de B: 0 filas', pg_temp.cuenta(u, format($q$with x as (update public.employees set name = 'Cambiado' where id = %L returning 1) select count(*) from x$q$, pg_temp.i('b1'))), 0);
  perform pg_temp.igual('2 · cambiar al de A: 1 fila', pg_temp.cuenta(u, format($q$with x as (update public.employees set name = 'Trabajadora de A' where id = %L returning 1) select count(*) from x$q$, pg_temp.i('a1'))), 1);
  perform pg_temp.igual('2 · borrar una nómina de B: 0 filas', pg_temp.cuenta(u, format($q$with x as (delete from public.payroll_cost where employee_id = %L returning 1) select count(*) from x$q$, pg_temp.i('b1'))), 0);
  perform pg_temp.igual('2 · borrar vacaciones de B: 0 filas', pg_temp.cuenta(u, format($q$with x as (delete from public.vacations where employee_id = %L returning 1) select count(*) from x$q$, pg_temp.i('b1'))), 0);
  if pg_temp.falla(u, format($q$select (public.add_manual_clock_entry(%L, 'salida', '2026-10-05 16:00+02', 'prueba', 'prueba', true) is not null)::int$q$, pg_temp.i('b1'))) !~ 'NO_AUTORIZADO' then
    raise exception 'PRUEBA LSE1a: el gestor de A fichó a mano a alguien de B'; end if;
end $$;

-- ═══ 3 · Con todas ve las dos y al que no tiene empresa ═══
do $$
declare u uuid := current_setting('lse1a.e3')::uuid;
begin
  perform pg_temp.igual('3 · con todas: los tres de A0', pg_temp.cuenta(u, format($q$select count(*) from public.employees where account_id = %L$q$, pg_temp.i('a0'))), 3);
  perform pg_temp.igual('3 · con todas: sus tres contratos', pg_temp.cuenta(u, 'select count(*) from public.lab_contrato'), 3);
  perform pg_temp.igual('3 · con todas: el export tiene a los tres', pg_temp.cuenta(u, format($q$select count(*) from public.export_gestoria_mensual(%L, '2026-10-01', '2026-10-31')$q$, pg_temp.i('a0'))), 3);
  perform pg_temp.igual('3 · limitado a A: el que no tiene empresa no se ve', pg_temp.cuenta(current_setting('lse1a.e2')::uuid, format($q$select count(*) from public.employees where id = %L$q$, pg_temp.i('91'))), 0);
end $$;

-- ═══ 4 · Trabajador de A: se ve a sí mismo y no ve a B ═══
do $$
declare u uuid := current_setting('lse1a.e4')::uuid;
begin
  perform pg_temp.igual('4 · el trabajador de A ve lo mismo que antes (a sí mismo)', pg_temp.cuenta(u, format($q$select count(*) from public.employees where account_id = %L$q$, pg_temp.i('a0'))), current_setting('lse1a.antes_trab')::bigint);
  perform pg_temp.igual('4 · y no ve a los de B ni al sin empresa', pg_temp.cuenta(u, format($q$select count(*) from public.employees where id in (%L, %L)$q$, pg_temp.i('b1'), pg_temp.i('91'))), 0);
  perform pg_temp.igual('4 · ve su nómina', pg_temp.cuenta(u, format($q$select count(*) from public.payroll_cost where employee_id = %L$q$, pg_temp.i('a1'))), 1);
  perform pg_temp.igual('4 · y no la de B', pg_temp.cuenta(u, format($q$select count(*) from public.payroll_cost where employee_id = %L$q$, pg_temp.i('b1'))), 0);
end $$;

-- ═══ 5 · Folvy: lo mismo que antes ═══
do $$
declare ua uuid := current_setting('lse1a.e5')::uuid; ue uuid := current_setting('lse1a.e6')::uuid;
begin
  perform pg_temp.igual('5 · el administrador de Folvy ve lo mismo que antes', pg_temp.cuenta(ua, format($q$select count(*) from public.employees where account_id = %L$q$, pg_temp.i('f0'))), current_setting('lse1a.antes_adm')::bigint);
  perform pg_temp.igual('5 · y son los tres de su cuenta', current_setting('lse1a.antes_adm')::bigint, 3);
  perform pg_temp.igual('5 · el encargado del local F1 ve lo mismo que antes', pg_temp.cuenta(ue, format($q$select count(*) from public.employees where account_id = %L$q$, pg_temp.i('f0'))), current_setting('lse1a.antes_enc')::bigint);
  perform pg_temp.igual('5 · el encargado ve los fichajes como antes', pg_temp.cuenta(ue, format($q$select count(*) from public.clock_entries where account_id = %L$q$, pg_temp.i('f0'))), current_setting('lse1a.antes_enc_pc')::bigint);
  perform pg_temp.igual('5 · el administrador de Folvy no ve nada de A0', pg_temp.cuenta(ua, format($q$select count(*) from public.employees where account_id = %L$q$, pg_temp.i('a0'))), 0);
end $$;

-- ═══ 6 · Alta sin empresa ═══
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into public.employees (id, account_id, location_id, name) values (pg_temp.i('f3'), pg_temp.i('f0'), pg_temp.i('b2'), 'Alta nueva en Folvy');
insert into public.employees (id, account_id, location_id, name) values (pg_temp.i('a3'), pg_temp.i('a0'), pg_temp.i('b1'), 'Alta nueva en el despacho');
insert into public.lab_contrato (account_id, employee_id, numero, fecha_alta) values (pg_temp.i('f0'), pg_temp.i('f3'), '1', '2026-12-01');
do $$
begin
  perform pg_temp.igual('6 · cuenta de una empresa: se pone sola', (select count(*) from public.employees where id = pg_temp.i('f3') and company_id = pg_temp.i('c3')), 1);
  perform pg_temp.igual('6 · y su contrato la copia', (select count(*) from public.lab_contrato where employee_id = pg_temp.i('f3') and company_id = pg_temp.i('c3')), 1);
  perform pg_temp.igual('6 · cuenta de dos: queda nula y no falla', (select count(*) from public.employees where id = pg_temp.i('a3') and company_id is null), 1);
end $$;

-- ═══ 7 · Empresa de otra cuenta ═══
do $$
begin
  begin
    insert into public.employees (account_id, location_id, name, company_id) values (pg_temp.i('a0'), pg_temp.i('b1'), 'Mal puesta', pg_temp.i('c4'));
    raise exception 'PRUEBA LSE1a: dejó poner la empresa de otra cuenta';
  exception when sqlstate '22023' then
    if sqlerrm <> 'Esa empresa no es de esta cuenta.' then raise; end if;
    raise notice 'ok · 7 · %', sqlerrm;
  end;
  begin
    update public.employees set company_id = pg_temp.i('c4') where id = pg_temp.i('a1');
    raise exception 'PRUEBA LSE1a: dejó cambiarlo a la empresa de otra cuenta';
  exception when sqlstate '22023' then raise notice 'ok · 7 · al cambiar también'; end;
end $$;

-- ═══ 9 · La nómina sin casar de la empresa A no se asigna a un trabajador de la B ═══
do $$
declare u uuid := current_setting('lse1a.e1')::uuid; r text;
begin
  r := pg_temp.falla(u, format($q$select (public.resolve_payroll_inbox(%L, %L) is not null)::int$q$, pg_temp.i('d1'), pg_temp.i('b1')));
  if r !~ 'otra empresa' then raise exception 'PRUEBA LSE1a: asignó una nómina de A a un trabajador de B (%)', r; end if;
  raise notice 'ok · 9 · %', r;
  r := pg_temp.falla(u, format($q$select (public.resolve_payroll_inbox(%L, %L) is not null)::int$q$, pg_temp.i('d1'), pg_temp.i('a1')));
  if r <> 'OK' then raise exception 'PRUEBA LSE1a: no dejó asignar la nómina de A a un trabajador de A (%)', r; end if;
  raise notice 'ok · 9 · a uno de la misma empresa, sí';
end $$;

-- ═══ Las funciones nuevas no las llama quien no debe ═══
do $$
begin
  perform pg_temp.igual('_acc_ve_empresa: ni public ni anon', (select count(*) from information_schema.routine_privileges where routine_name in ('_acc_ve_empresa','_acc_ve_empresa_de','_lab_empresa_unica') and grantee in ('PUBLIC','anon')), 0);
  perform pg_temp.igual('employees.company_id: anon no la lee', has_column_privilege('anon', 'public.employees', 'company_id', 'select')::int, 0);
  perform pg_temp.igual('employees.company_id: authenticated sí', has_column_privilege('authenticated', 'public.employees', 'company_id', 'select')::int, 1);
end $$;

-- ═══ 11 · Mismo centro y mismo NIF en dos empresas: nada se pisa ═══
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.i('e1'), 'role', 'authenticated')::text, true);
insert into public.locations (id, account_id, name) values (pg_temp.i('b4'), pg_temp.i('a0'), 'Local de B');
update public.locations set name = 'Local de A' where id = pg_temp.i('b1');
insert into public.lab_import_lote (id, account_id, company_id, origen, fichero_nombre, fichero_huella, estado) values
  (pg_temp.i('d2'), pg_temp.i('a0'), pg_temp.i('c1'), 'cegid', 'a.xlsx', repeat('a', 64), 'leido'),
  (pg_temp.i('d3'), pg_temp.i('a0'), pg_temp.i('c2'), 'cegid', 'b.xlsx', repeat('b', 64), 'leido');
insert into public.lab_import_fila (lote_id, account_id, hoja, fila_n, datos, huella)
select l, pg_temp.i('a0'), 'trabajadores', 1, '{"nif": "00000099Z", "nombre": "Persona Repetida", "trabajador": "7", "centro": "Madrid", "en_alta_hoy": "no"}'::jsonb, 'h' || l
  from (values (pg_temp.i('d2')), (pg_temp.i('d3'))) v(l);
select public.lab_confirmar_centro(pg_temp.i('d2'), 'Madrid', pg_temp.i('b1')) is not null as a, public.lab_confirmar_centro(pg_temp.i('d3'), 'Madrid', pg_temp.i('b4')) is not null as b \gset
do $$
declare v jsonb;
begin
  perform pg_temp.igual('11 · el mismo centro «Madrid» en A y en B: dos filas', (select count(*) from public.lab_centro_local where account_id = pg_temp.i('a0') and centro = 'Madrid'), 2);
  perform pg_temp.igual('11 · el de A apunta al local de A', (select count(*) from public.lab_centro_local where company_id = pg_temp.i('c1') and centro = 'Madrid' and location_id = pg_temp.i('b1')), 1);
  perform pg_temp.igual('11 · el de B, al de B', (select count(*) from public.lab_centro_local where company_id = pg_temp.i('c2') and centro = 'Madrid' and location_id = pg_temp.i('b4')), 1);
  v := public.lab_centros_del_lote(pg_temp.i('d2'));
  perform pg_temp.igual('11 · el lote de A ve confirmado el local de A', (v -> 0 -> 'confirmado' ->> 'nombre' = 'Local de A')::int, 1);
  v := public.lab_centros_del_lote(pg_temp.i('d3'));
  perform pg_temp.igual('11 · el lote de B ve confirmado el local de B', (v -> 0 -> 'confirmado' ->> 'nombre' = 'Local de B')::int, 1);
  -- Confirmarlo otra vez cambia SU fila y no la de la otra empresa.
  perform public.lab_confirmar_centro(pg_temp.i('d3'), 'Madrid', pg_temp.i('b1'));
  perform pg_temp.igual('11 · reconfirmar en B no toca la de A', (select count(*) from public.lab_centro_local where centro = 'Madrid' and account_id = pg_temp.i('a0')), 2);
  perform public.lab_confirmar_centro(pg_temp.i('d3'), 'Madrid', pg_temp.i('b4'));
  -- El mismo NIF en dos clientes: dos fichas, y ninguna pisa a la otra.
  perform public.lab_volcar_lote(pg_temp.i('d2'));
  perform public.lab_volcar_lote(pg_temp.i('d3'));
  perform pg_temp.igual('11 · el mismo NIF en A y en B: dos fichas', (select count(*) from public.employees where account_id = pg_temp.i('a0') and dni = '00000099Z'), 2);
  perform pg_temp.igual('11 · una en cada empresa', (select count(distinct company_id) from public.employees where account_id = pg_temp.i('a0') and dni = '00000099Z' and company_id in (pg_temp.i('c1'), pg_temp.i('c2'))), 2);
  perform pg_temp.igual('11 · cada una con su ficha laboral y la empresa copiada', (select count(*) from public.lab_persona p join public.employees e on e.id = p.employee_id
    where e.dni = '00000099Z' and e.account_id = pg_temp.i('a0') and p.company_id = e.company_id and p.company_id is not null), 2);
end $$;

-- (la vuelta atrás PARA si dos empresas tomaron el mismo nombre de centro, a propósito: aquí se quita el de B para poder pasarla)
delete from public.lab_centro_local where company_id = pg_temp.i('c2') and centro = 'Madrid';
-- En la base local (sin Storage) se crea lo mínimo que usa la función; en staging ya existe y no se toca. Todo va dentro del ROLLBACK.
do $$ begin
  if to_regprocedure('storage.foldername(text)') is null then
    create schema if not exists storage;
    execute $f$create function storage.foldername(name text) returns text[] language sql immutable as 'select (string_to_array(name, ''/''))[1:array_length(string_to_array(name, ''/''), 1) - 1]'$f$;
  end if;
end $$;

-- ═══ 12 · Lo que dejó la revisión: PDF, enlace de la Inspección, firma y el propio trabajador ═══
do $$
declare u uuid := current_setting('lse1a.e2')::uuid; d date := current_date;
begin
  perform pg_temp.igual('12 · PDF de a1: lo lee quien lleva A', pg_temp.cuenta(u, format($q$select public._documento_trabajador_puede(%L, false)::int$q$, pg_temp.i('a1') || '/n.pdf')), 1);
  perform pg_temp.igual('12 · PDF de b1: no lo lee quien solo lleva A', pg_temp.cuenta(u, format($q$select public._documento_trabajador_puede(%L, false)::int$q$, pg_temp.i('b1') || '/n.pdf')), 0);
  perform pg_temp.igual('12 · PDF de b1: no lo escribe', pg_temp.cuenta(u, format($q$select public._documento_trabajador_puede(%L, true)::int$q$, pg_temp.i('b1') || '/n.pdf')), 0);
  perform pg_temp.igual('12 · PDF de a1: lo lee el propio trabajador', pg_temp.cuenta(current_setting('lse1a.e4')::uuid, format($q$select public._documento_trabajador_puede(%L, false)::int$q$, pg_temp.i('a1') || '/n.pdf')), 1);
  perform pg_temp.igual('12 · bandeja de nóminas sin fila: no la abre quien tiene límites', pg_temp.cuenta(u, format($q$select public._documento_trabajador_puede(%L, true)::int$q$, '_inbox/' || pg_temp.i('a0') || '/x.pdf')), 0);
  if pg_temp.falla(u, format($q$select (public.crear_enlace_inspeccion(%L, %L, %L, 5) is not null)::int$q$, pg_temp.i('b1'), d, d + 5)) !~ 'NO_AUTORIZADO' then raise exception 'PRUEBA LSE1a: enlace de la Inspección de b1 no debía crearse'; end if;
  perform pg_temp.igual('12 · enlace de la Inspección de a1: sí', pg_temp.cuenta(u, format($q$select (public.crear_enlace_inspeccion(%L, %L, %L, 5) is not null)::int$q$, pg_temp.i('a1'), d, d + 5)), 1);
  if pg_temp.falla(u, format($q$select (public.firma_registro_mes_pedir(%L, true) is not null)::int$q$, pg_temp.i('a0'))) !~ 'NO_AUTORIZADO' then raise exception 'PRUEBA LSE1a: la firma de toda la cuenta no la enciende quien lleva solo A'; end if;
  perform pg_temp.igual('12 · la firma de toda la cuenta, quien lleva todas', pg_temp.cuenta(current_setting('lse1a.e3')::uuid, format($q$select (public.firma_registro_mes_pedir(%L, true) is not null)::int$q$, pg_temp.i('a0'))), 1);
end $$;

-- ═══ 10 · La vuelta atrás ═══
\i supabase/vuelta-atras/20261226T2300_a7r6lw_lse1a_trabajador_por_empresa.down.sql
do $$
begin
  perform pg_temp.igual('10 · sin columna company_id en employees', (select count(*) from information_schema.columns where table_name = 'employees' and column_name = 'company_id'), 0);
  perform pg_temp.igual('10 · sin columna en payroll_cost ni lab_contrato', (select count(*) from information_schema.columns where table_name in ('payroll_cost', 'lab_contrato', 'lab_persona', 'payroll_inbox') and column_name = 'company_id'), 0);
  perform pg_temp.igual('10 · sin _acc_ve_empresa', (select count(*) from pg_proc where proname in ('_acc_ve_empresa', '_acc_ve_empresa_de', '_lab_empresa_unica')), 0);
  perform pg_temp.igual('10 · current_user_ve_persona como antes (sin _acc_ve_empresa)', (select (pg_get_functiondef('public.current_user_ve_persona(uuid,uuid)'::regprocedure) like '%_acc_ve_empresa%')::int), 0);
  perform pg_temp.igual('10 · export_gestoria_mensual como antes', (select (pg_get_functiondef('public.export_gestoria_mensual(uuid,date,date)'::regprocedure) like '%_acc_ve_empresa%')::int), 0);
  perform pg_temp.igual('10 · sin las políticas nuevas', (select count(*) from pg_policies where policyname = 'acc_empresa' or (policyname = 'acc_limite' and tablename in ('employees', 'payroll_cost', 'payroll_inbox'))), 0);
  perform pg_temp.igual('10 · employees: los de antes siguen', (select count(*) from public.employees where account_id in (pg_temp.i('a0'), pg_temp.i('f0'))), 10);
end $$;
rollback;

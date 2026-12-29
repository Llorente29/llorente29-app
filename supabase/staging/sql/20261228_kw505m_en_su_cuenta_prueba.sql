-- supabase/staging/sql/20261228_kw505m_en_su_cuenta_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261228T1900 (LAB3f · los trabajadores de una empresa con su propia cuenta se guardan en ella) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio.
-- Despacho A0: su empresa C1 (9101); C2 (9102), de la cuenta de Sumied B0; C3 (9103), de la cuenta de Folvy G0. e1 administra A0 y B0; e2, solo A0; e3, solo B0.
-- sin usuario: entra como cada persona con set_config('role', 'authenticated') dentro de pg_temp.como, y como el servidor en pg_temp.servidor.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA En su cuenta: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- Ponerla dos veces, quitarla y ponerla: quitada, las funciones y la cuenta quedan como estaban.
select exists (select 1 from public.funcion_respaldo where migracion = '20261228T1900') as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261228T1900_kw505m_cegid_en_su_cuenta.down.sql
\endif
create temp table funciones_antes on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace;
insert into public.accounts (id, name, slug) values ('a175c0b8-2eaf-4285-9688-53042910a86e', 'Cuenta de Locales Inventada', 'prueba-lab3f-esc-l');
insert into public.company (id, account_id, legal_name, tax_id, is_active) values ('3f3f0000-0000-4000-8000-0000000000ca', 'a175c0b8-2eaf-4285-9688-53042910a86e', 'Locales Inventados, S.L.', 'B00000444', true);
insert into public.locations (id, account_id, name) values ('3289d173-e15c-4047-a6be-f2bf9d951ee8', 'a175c0b8-2eaf-4285-9688-53042910a86e', 'Local Inventado'), ('3f3f0000-0000-4000-8000-0000000000cc', 'a175c0b8-2eaf-4285-9688-53042910a86e', 'Local Sin Empresa Inventado');
insert into public.location_company (account_id, location_id, company_id) select 'a175c0b8-2eaf-4285-9688-53042910a86e', '3289d173-e15c-4047-a6be-f2bf9d951ee8', '3f3f0000-0000-4000-8000-0000000000ca'
 where not exists (select 1 from public.location_company where location_id = '3289d173-e15c-4047-a6be-f2bf9d951ee8');
\i supabase/migrations/20261228T1900_kw505m_cegid_en_su_cuenta.sql
\i supabase/migrations/20261228T1900_kw505m_cegid_en_su_cuenta.sql
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'PRUEBA En su cuenta · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;
create function pg_temp.la_cuenta() returns text language sql as $$
  select coalesce(a.product_brand, '-') || ' ' || (select string_agg(coalesce(right(l.company_id::text, 2), '-'), ',' order by l.name) from public.locations l where l.account_id = a.id) from public.accounts a where a.id = 'a175c0b8-2eaf-4285-9688-53042910a86e' $$;
select pg_temp.igual('la cuenta pasa a Sumied, y su local, a su empresa', pg_temp.la_cuenta(), 'sumied ca,-');
\i supabase/vuelta-atras/20261228T1900_kw505m_cegid_en_su_cuenta.down.sql
select pg_temp.igual('y la vuelta atrás la deja como estaba', pg_temp.la_cuenta(), '- -,-');
do $$ begin
  if exists ((select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace except select f, h from funciones_antes)
             union all (select f, h from funciones_antes except select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace)) then
    raise exception 'En su cuenta: la vuelta atrás no lo deja como estaba';
  end if;
end $$;
\i supabase/migrations/20261228T1900_kw505m_cegid_en_su_cuenta.sql

create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('3f3f0000-0000-4000-8000-0000000000' || n)::uuid $$;
create function pg_temp.con(p_claims jsonb, p_role text, p_sql text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims', p_claims::text, true); perform set_config('role', p_role, true);
  begin execute p_sql into r; exception when others then perform set_config('role', 'none', true); perform set_config('request.jwt.claims', '{"role":"service_role"}', true); raise; end;
  perform set_config('role', 'none', true); perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  return r;
end $$;
create function pg_temp.como(p_user text, p_sql text) returns jsonb language sql as $$ select pg_temp.con(jsonb_build_object('sub', pg_temp.i(p_user), 'role', 'authenticated'), 'authenticated', p_sql) $$;
create function pg_temp.servidor(p_sql text) returns jsonb language sql as $$ select pg_temp.con('{"role":"service_role"}', 'service_role', p_sql) $$;
create function pg_temp.falla(p_user text, q text, con text) returns void language plpgsql as $$
begin
  begin perform pg_temp.como(p_user, q);
  exception when others then
    if position(con in sqlerrm) > 0 then raise notice 'ok · rechazado: %', sqlerrm; return; end if;
    raise exception 'FALLA: falló con «%», no con «%»', sqlerrm, con;
  end;
  raise exception 'FALLA: no falló, se esperaba «%»: %', con, q;
end $$;
-- La prueba no depende de la hora ni llama a nadie: solo en esta transacción.
create or replace function public._lab_cegid_hora() returns boolean language sql stable as $$ select true $$;
create or replace function public._lab_cegid_despertar() returns boolean language sql as $$ select true $$;

insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba En Su Cuenta', 'prueba-lab3f-esc', 'sumied'), (pg_temp.i('b0'), 'Cliente de Prueba En Su Cuenta', 'prueba-lab3f-esc-b', 'sumied'), (pg_temp.i('90'), 'Cliente de Folvy de Prueba', 'prueba-lab3f-esc-f', null);
insert into public.company (id, account_id, legal_name, tax_id, is_active) values (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa Inventada, S.L.', 'B00000111', true), (pg_temp.i('c2'), pg_temp.i('b0'), 'Empresa de Otra Cuenta Inventada, S.L.', 'B00000222', true),
  (pg_temp.i('c4'), pg_temp.i('b0'), 'Segunda de Otra Cuenta Inventada, S.L.', 'B00000555', true), (pg_temp.i('c3'), pg_temp.i('90'), 'Empresa de Folvy Inventada, S.L.', 'B00000333', true);
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-lab3f-esc.example' from unnest(array['e1','e2','e3']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Los dos'), (pg_temp.i('e1'), pg_temp.i('b0'), 'admin', true, 'Los dos'), (pg_temp.i('e2'), pg_temp.i('a0'), 'admin', true, 'Solo despacho'), (pg_temp.i('e3'), pg_temp.i('b0'), 'admin', true, 'Solo cliente');
insert into public.conta_despacho_empresa (id, account_id, codigo, company_id) values (pg_temp.i('d1'), pg_temp.i('a0'), '9101', pg_temp.i('c1')), (pg_temp.i('d2'), pg_temp.i('a0'), '9102', pg_temp.i('c2')), (pg_temp.i('d3'), pg_temp.i('a0'), '9103', pg_temp.i('c3'));
insert into public.company_tax_presenter (company_id, account_id, mode, advisor_account_id, advisor_basis, consented_by, consented_by_name, consented_at) values
  (pg_temp.i('c2'), pg_temp.i('b0'), 'advisor', pg_temp.i('a0'), 'social_collaborator', pg_temp.i('e3'), 'Solo cliente', now()), (pg_temp.i('c3'), pg_temp.i('90'), 'advisor', pg_temp.i('a0'), 'social_collaborator', pg_temp.i('e3'), 'Solo cliente', now());
insert into public.account_connector (account_id, connector_id, scope) select pg_temp.i('a0'), c.id, 'account' from public.connector c where c.code = 'erp10_laboral';
-- Con dos cuentas, e1 tiene abierta la del despacho.
insert into public.user_active_account (user_id, account_id) values (pg_temp.i('e1'), pg_temp.i('a0')) on conflict (user_id) do update set account_id = excluded.account_id;

-- ═══ 1 · Qué se lee ═══
select pg_temp.igual('se pide', pg_temp.como('e1', 'select to_jsonb(public.lab_cegid_actualizar())')::text, 'true');
select pg_temp.igual('la de otra cuenta de Sumied se lee; la de Folvy, no', (select string_agg(codigo || ' ' || estado || ' ' || coalesce(left(motivo, 31), '-'), ', ' order by codigo) from public.lab_cegid_empresa where account_id = pg_temp.i('a0')),
  '9101 pendiente -, 9102 pendiente -, 9103 fallo Lleva a sus trabajadores en Fol');

-- ═══ 2 · Cada una, en su cuenta ═══
create function pg_temp.listado(p_que text, p jsonb) returns jsonb language sql as $$ select pg_temp.servidor(format('select public._lab_cegid_listado(%L, %L, %L)', current_setting('p.turno'), p_que, p)) $$;
create function pg_temp.traer(p_codigo text) returns uuid language plpgsql as $$
declare v_lote text; v_res jsonb;
begin
  v_lote := pg_temp.listado('abrir', jsonb_build_object('nombre', 'Conexión con Cegid · Empresa (' || p_codigo || ')', 'huella', encode(sha256(convert_to(p_codigo || clock_timestamp(), 'UTF8')), 'hex'), 'cabeceras', '{"trabajadores":["Empresa","Código","NIF","Nombre","Alta"]}'::jsonb)) ->> 'id';
  perform pg_temp.listado('cargar', jsonb_build_object('lote', v_lote, 'de_nuevo', false, 'filas', jsonb_build_array(jsonb_build_object('fila', 1, 'hoja', 'trabajadores', 'datos', jsonb_build_object('Empresa', p_codigo, 'Código', '1', 'NIF', '00000007F', 'Nombre', 'PERSONA INVENTADA', 'Alta', '2024-03-01')))));
  perform pg_temp.listado('mapear', jsonb_build_object('lote', v_lote, 'mapeo', '{"trabajadores":{"Empresa":"empresa_codigo","Código":"trabajador_codigo","NIF":"nif","Nombre":"nombre","Alta":"alta"}}'::jsonb));
  v_res := pg_temp.listado('ensayar', jsonb_build_object('lote', v_lote, 'filas', 1));
  perform pg_temp.igual(p_codigo || ' se crearía', coalesce(v_res #>> '{acciones,crear}', '0') || ' ' || coalesce((select f.mensajes[1] from public.lab_import_fila f where f.lote_id = v_lote::uuid and f.accion = 'duda'), ''), '1 ');
  perform pg_temp.listado('aplicar', jsonb_build_object('lote', v_lote, 'resumen', v_res));
  perform pg_temp.servidor(format('select to_jsonb(public._lab_cegid_guardar(%L, (select empresa_id from public.lab_cegid_empresa where codigo = %s and account_id = pg_temp.i(''a0'')), ''hecha'', null, %L, ''{"personas":1,"crear":1}'')::text)', current_setting('p.turno'), p_codigo, v_lote));
  return v_lote;
end $$;
select set_config('p.turno', pg_temp.servidor('select public._lab_cegid_tomar()') ->> 'turno', true) is not null as v \gset
select pg_temp.traer('9101') as uno \gset
select pg_temp.igual('ahora, la otra', pg_temp.servidor(format('select public._lab_cegid_tomar(%L)', current_setting('p.turno'))) ->> 'codigo', '9102');
select pg_temp.traer('9102') as dos \gset
select pg_temp.igual('cada trabajador, en la cuenta y la empresa suyas', (select string_agg(right(e.account_id::text, 2) || '·' || right(e.company_id::text, 2) || '·' || right(p.account_id::text, 2) || '·' || right(p.company_id::text, 2), ' ' order by e.account_id)
  from public.employees e join public.lab_persona p on p.employee_id = e.id where e.account_id in (pg_temp.i('a0'), pg_temp.i('b0'))), 'a0·c1·a0·c1 b0·c2·b0·c2');
select pg_temp.igual('la lectura, también', (select string_agg(right(account_id::text, 2), ' ' order by account_id) from public.lab_import_lote where id in (:'uno', :'dos')), 'a0 b0');
select pg_temp.igual('sin cursos ni accesos', (select count(*)::text from public.user_profiles where account_id = pg_temp.i('b0')) || ' ' || (select count(*)::text from public.user_profiles where employee_id is not null and account_id = pg_temp.i('b0')), '2 0');
select pg_temp.igual('no queda ningún ajuste puesto', coalesce(current_setting('lab.cegid_cuenta', true), '') || coalesce(current_setting('lab.cegid_despacho', true), ''), '');
select pg_temp.igual('y se acaba', pg_temp.servidor(format('select public._lab_cegid_tomar(%L)', current_setting('p.turno')))::text, null);

-- ═══ 3 · La vuelta siguiente no la repite, y una borrada se sabe ═══
select pg_temp.igual('otra vuelta', public._lab_cegid_pedir(pg_temp.i('a0'), null, true)::text, 'true');
delete from public.employees where account_id = pg_temp.i('b0');
select set_config('p.turno', pg_temp.servidor('select public._lab_cegid_tomar()') ->> 'turno', true) is not null as v \gset
select pg_temp.servidor(format('select to_jsonb(public._lab_cegid_guardar(%L, %L, ''hecha'', null, %L, ''{"personas":1,"igual":1}'')::text)', current_setting('p.turno'), pg_temp.i('d1'), :'uno')) is null as v \gset
select pg_temp.igual('a quien se borró en la otra cuenta no se le crea sin preguntar', pg_temp.servidor(format('select public._lab_cegid_tomar(%L)', current_setting('p.turno'))) ->> 'borrados', '[1]');

-- ═══ 4 · La pantalla y deshacer ═══
select pg_temp.igual('lo traído de cada una', (select string_agg((x ->> 'codigo') || ' ' || jsonb_array_length(x -> 'traidos'), ', ' order by x ->> 'codigo') from jsonb_array_elements(pg_temp.como('e2', 'select public.lab_cegid_estado()') -> 'empresas') x), '9101 1, 9102 1, 9103 0');
select pg_temp.igual('el cliente ve quién se lo actualiza, y nada más', (select (e ->> 'conexion') || ' ' || (e ->> 'lo_lleva') || ' ' || jsonb_array_length(e -> 'empresas') from pg_temp.como('e3', 'select public.lab_cegid_estado()') e), 'false Despacho de Prueba En Su Cuenta 0');
select pg_temp.igual('y el despacho no se ve a sí mismo', pg_temp.como('e1', 'select public.lab_cegid_estado()') ->> 'lo_lleva', null);
select pg_temp.falla('e2', format('select public.lab_cegid_deshacer(%L)', :'dos'), 'EMPRESA_CON_SU_CUENTA');
select pg_temp.falla('e3', format('select public.lab_cegid_deshacer(%L)', :'uno'), 'NO_AUTORIZADO');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values (pg_temp.i('b0'), pg_temp.i('e1'), 'laboral', '{"personal": 3}', false, array[pg_temp.i('c4')]);
select pg_temp.falla('e1', format('select public.lab_cegid_deshacer(%L)', :'dos'), 'EMPRESA_CON_SU_CUENTA'); -- con límites en la del cliente, tampoco
delete from public.conta_acceso where account_id = pg_temp.i('b0');
select pg_temp.igual('quien administra las dos, sí', pg_temp.como('e1', format('select public.lab_cegid_deshacer(%L)', :'dos')) ->> 'estado', 'deshecho');
select pg_temp.igual('y la del despacho, como siempre', pg_temp.como('e2', format('select public.lab_cegid_deshacer(%L)', :'uno')) ->> 'borradas', '1');
select pg_temp.igual('sin ajuste puesto al acabar', coalesce(current_setting('lab.cegid_cuenta', true), ''), '');
update public.lab_cegid_vuelta set acabada_en = now(), turno = null, turno_en = null where account_id = pg_temp.i('a0');
select public._lab_cegid_pedir(pg_temp.i('a0'), null, true) as v \gset
select pg_temp.igual('lo deshecho no vuelve solo', (select string_agg(estado, ' ' order by codigo) from public.lab_cegid_empresa where account_id = pg_temp.i('a0')), 'deshecha deshecha fallo');
-- Si el cliente retira el permiso, se deja de leer y de escribir en su cuenta.
update public.company_tax_presenter set revoked_at = now(), revoked_by = pg_temp.i('e3') where company_id = pg_temp.i('c2');
update public.lab_cegid_vuelta set acabada_en = now() where account_id = pg_temp.i('a0');
select public._lab_cegid_pedir(pg_temp.i('a0'), pg_temp.i('e1'), false) as v \gset
select pg_temp.igual('sin permiso no se lee', (select estado || ' ' || motivo from public.lab_cegid_empresa where empresa_id = pg_temp.i('d2')), 'fallo Tiene su propia cuenta y no hay permiso vigente para llevarla: sus trabajadores no se traen.');
select pg_temp.igual('ni se le dice que se los traen', pg_temp.como('e3', 'select public.lab_cegid_estado()') ->> 'lo_lleva', null);
-- El ajuste no le abre a nadie una cuenta que no administra.
select set_config('lab.cegid_cuenta', pg_temp.i('b0')::text, true);
select pg_temp.falla('e2', 'select public.lab_cegid_estado()', 'NO_AUTORIZADO');
select set_config('lab.cegid_cuenta', '', true);

rollback;

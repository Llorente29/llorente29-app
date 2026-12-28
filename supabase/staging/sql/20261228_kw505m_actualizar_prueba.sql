-- supabase/staging/sql/20261228_kw505m_actualizar_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261228T1530 (LAB3f · «Actualizar con Cegid») y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio.
-- Despacho A0, empresas C1 (9001) y C2 (9002), C3 sin código: e1 administrador, e2 Laboral de la C1. Despacho B0: e3.
-- sin usuario: entra como cada persona con set_config('role', 'authenticated') dentro de pg_temp.como, y como el servidor en pg_temp.servidor.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA Actualizar: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- Ponerla, quitarla y ponerla dos veces: quitada, las funciones quedan como estaban.
select to_regclass('public.lab_cegid_vuelta') is not null as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261228T1530_kw505m_actualizar_desde_cegid.down.sql
\endif
create temp table funciones_antes on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace;
\i supabase/migrations/20261228T1530_kw505m_actualizar_desde_cegid.sql
\i supabase/vuelta-atras/20261228T1530_kw505m_actualizar_desde_cegid.down.sql
do $$ begin
  if exists ((select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace except select f, h from funciones_antes)
             union all (select f, h from funciones_antes except select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace)) then
    raise exception 'Actualizar: la vuelta atrás no lo deja como estaba';
  end if;
end $$;
\i supabase/migrations/20261228T1530_kw505m_actualizar_desde_cegid.sql
\i supabase/migrations/20261228T1530_kw505m_actualizar_desde_cegid.sql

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
  begin if p_user is null then perform pg_temp.servidor(q); else perform pg_temp.como(p_user, q); end if;
  exception when others then
    if position(con in sqlerrm) > 0 then raise notice 'ok · rechazado: %', sqlerrm; return; end if;
    raise exception 'FALLA: falló con «%», no con «%»', sqlerrm, con;
  end;
  raise exception 'FALLA: no falló, se esperaba «%»: %', con, q;
end $$;
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'PRUEBA Actualizar · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;
-- La prueba no depende de la hora ni llama a nadie: solo en esta transacción.
create temp table llamadas (n serial) on commit drop;
grant insert on llamadas to public; grant usage on sequence llamadas_n_seq to public;
create or replace function public._lab_cegid_hora() returns boolean language sql stable as $$ select true $$;
create or replace function public._lab_cegid_despertar() returns boolean language plpgsql security definer as $$ begin insert into pg_temp.llamadas default values; return true; end $$;

insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba Actualizar', 'prueba-lab3f-act', 'sumied'), (pg_temp.i('b0'), 'Otro Despacho de Prueba Actualizar', 'prueba-lab3f-act-b', 'sumied');
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111', true), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222', true),
  (pg_temp.i('c3'), pg_temp.i('a0'), 'Empresa Sin Código Inventada, S.L.', 'B00000333', true);
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-lab3f-act.example' from unnest(array['e1','e2','e3']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A'), (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Laboral c1'), (pg_temp.i('e3'), pg_temp.i('b0'), 'admin', true, 'Admin B');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values (pg_temp.i('a0'), pg_temp.i('e2'), 'laboral', '{"personal": 3}', false, array[pg_temp.i('c1')]);
insert into public.conta_despacho_empresa (id, account_id, codigo, company_id) values
  (pg_temp.i('d1'), pg_temp.i('a0'), '9001', pg_temp.i('c1')), (pg_temp.i('d2'), pg_temp.i('a0'), '9002', pg_temp.i('c2')), (pg_temp.i('d3'), pg_temp.i('a0'), null, pg_temp.i('c3')), (pg_temp.i('d4'), pg_temp.i('a0'), '9004', null);

-- ═══ 1 · Quién puede ═══
select pg_temp.falla('e2', q, 'NO_AUTORIZADO') from unnest(array['select to_jsonb(public.lab_cegid_actualizar())', 'select public.lab_cegid_estado()', 'select to_jsonb(public.lab_cegid_cada_dia(true))',
  format('select to_jsonb(public.lab_cegid_decidir(%L, 1, true)::text)', pg_temp.i('d1'))]) q;
select pg_temp.falla('e1', q, 'permission denied') from unnest(array['select public._lab_cegid_tomar()', format('select to_jsonb(public._lab_cegid_pedir(%L, null, false))', pg_temp.i('b0')), 'select to_jsonb(count(*)) from public.lab_cegid_empresa',
  'select to_jsonb(count(*)) from public.lab_cegid_vuelta', format('select public._lab_cegid_listado(%L, %L, %L)', pg_temp.i('ff'), 'deshacer', '{}')]) q;
select pg_temp.falla('e1', 'select to_jsonb(public.lab_cegid_actualizar())', 'SIN_CONEXION');
insert into public.account_connector (account_id, connector_id, scope) select a, c.id, 'account' from public.connector c, unnest(array[pg_temp.i('a0'), pg_temp.i('b0')]) a where c.code = 'erp10_laboral';
-- El ajuste que usa el servidor no le sirve a una persona para entrar en otra cuenta (_lab_listado_cuenta).
select set_config('lab.cegid_cuenta', pg_temp.i('b0')::text, true);
select pg_temp.falla('e2', 'select public.lab_cegid_estado()', 'NO_AUTORIZADO');
select set_config('lab.cegid_cuenta', '', true);

-- ═══ 2 · Pedir y el turno ═══
select pg_temp.igual('se pide', pg_temp.como('e1', 'select to_jsonb(public.lab_cegid_actualizar())')::text, 'true');
select pg_temp.igual('pedir otra vez no la reinicia', pg_temp.como('e1', 'select to_jsonb(public.lab_cegid_actualizar())')::text, 'false');
select pg_temp.igual('solo las abiertas y con código', (select string_agg(codigo::text, ',' order by codigo) from public.lab_cegid_empresa where account_id = pg_temp.i('a0')), '9001,9002');
select pg_temp.servidor('select public._lab_cegid_tomar()') as t \gset
select set_config('p.turno', :'t'::jsonb ->> 'turno', true) is not null as v \gset
select pg_temp.igual('la primera', :'t'::jsonb ->> 'codigo', '9001');
select pg_temp.igual('mientras hay turno, nadie más', pg_temp.servidor('select public._lab_cegid_tomar()')::text, null);
select pg_temp.igual('y se dice', pg_temp.servidor('select to_jsonb(public._lab_cegid_ocupado())') #>> '{}', 'Se están actualizando todas las empresas con Cegid. Prueba dentro de unos minutos.');
select pg_temp.falla(null, format('select to_jsonb(public._lab_cegid_latido(%L)::text)', pg_temp.i('ff')), 'TURNO_PERDIDO');
select pg_temp.falla(null, format('select public._lab_cegid_listado(%L, %L, %L)', pg_temp.i('ff'), 'deshacer', '{}'), 'TURNO_PERDIDO');
select pg_temp.falla(null, format('select public._lab_cegid_tomar(%L)', pg_temp.i('ff')), 'TURNO_PERDIDO');

-- ═══ 3 · Traer, por cuenta de quien pulsó ═══
create function pg_temp.listado(p_que text, p jsonb) returns jsonb language sql as $$ select pg_temp.servidor(format('select public._lab_cegid_listado(%L, %L, %L)', current_setting('p.turno'), p_que, p)) $$;
create function pg_temp.guardar(p_empresa text, p_estado text, p_lote uuid, p_cuenta jsonb, p_revisar jsonb) returns void language sql as $$
  select pg_temp.servidor(format('select to_jsonb(public._lab_cegid_guardar(%L, %L, %L, %L, %L, %L, %L)::text)', current_setting('p.turno'), pg_temp.i(p_empresa), p_estado, 'motivo inventado', p_lote, p_cuenta, p_revisar)) $$;
select pg_temp.listado('abrir', jsonb_build_object('nombre', 'Conexión con Cegid · Empresa A (9001)', 'huella', repeat('ab', 32), 'cabeceras', '{"trabajadores":["Empresa","Código","NIF","Nombre","Primer apellido","Alta","Contrato"]}'::jsonb)) ->> 'id' as lote \gset
select pg_temp.listado('cargar', jsonb_build_object('lote', :'lote', 'de_nuevo', false, 'filas', jsonb_build_array(
  jsonb_build_object('fila', 1, 'hoja', 'trabajadores', 'datos', '{"Empresa":"9001","Código":"1","NIF":"00000007F","Nombre":"PERSONA","Primer apellido":"INVENTADA","Alta":"2024-03-01","Contrato":"100"}'::jsonb),
  jsonb_build_object('fila', 2, 'hoja', 'trabajadores', 'datos', '{"Empresa":"9001","Código":"2","NIF":"00000012N","Nombre":"OTRA","Primer apellido":"INVENTADA","Alta":"2024-03-01"}'::jsonb)))) is not null as v \gset
select pg_temp.listado('mapear', jsonb_build_object('lote', :'lote', 'mapeo', '{"trabajadores":{"Empresa":"empresa_codigo","Código":"trabajador_codigo","NIF":"nif","Nombre":"nombre","Primer apellido":"apellido1","Alta":"alta","Contrato":"contrato_codigo"}}'::jsonb)) is not null as v \gset
select pg_temp.listado('ensayar', jsonb_build_object('lote', :'lote', 'filas', 2)) #>> '{acciones,crear}' as crear \gset
select pg_temp.igual('se crearían', :'crear', '2');
select pg_temp.listado('elegir', jsonb_build_object('lote', :'lote', 'fila', (select id from public.lab_import_fila where lote_id = :'lote' and fila_n = 2), 'accion', 'ignorar')) is not null as v \gset
select pg_temp.listado('ensayar', jsonb_build_object('lote', :'lote', 'filas', 2)) as resumen \gset
select pg_temp.igual('se crea una', pg_temp.listado('aplicar', jsonb_build_object('lote', :'lote', 'resumen', :'resumen'::jsonb)) ->> 'creadas', '1');
select pg_temp.igual('a nombre de quien pulsó', (select aplicado_por::text from public.lab_import_lote where id = :'lote'), pg_temp.i('e1')::text);
select pg_temp.igual('sin acceso para nadie', (select count(*)::text from public.user_profiles where account_id = pg_temp.i('a0')), '2');
-- No haber tenido tiempo no gasta un intento.
select pg_temp.guardar('d1', 'otra_vez', null, null, null);
select pg_temp.igual('vuelve a tocarle a la misma', pg_temp.servidor(format('select public._lab_cegid_tomar(%L)', current_setting('p.turno'))) ->> 'codigo', '9001');
select pg_temp.igual('y es su primer intento', (select intentos::text from public.lab_cegid_empresa where empresa_id = pg_temp.i('d1')), '1');
select pg_temp.guardar('d1', 'hecha', :'lote', '{"personas":2,"crear":1,"completar":0,"contratos":1,"revisar":1}', '[{"fila":2,"codigo":2,"que":"sin_contrato","motivo":"Sin contrato."}]');
select pg_temp.igual('el ajuste del servidor no se queda puesto', coalesce(current_setting('lab.cegid_cuenta', true), ''), '');

-- ═══ 4 · Una que falla: tres veces y no más ═══
do $$ declare k int; e jsonb; begin
  for k in 1..3 loop
    e := pg_temp.servidor(format('select public._lab_cegid_tomar(%L)', current_setting('p.turno')));
    perform pg_temp.igual('intento ' || k, e ->> 'codigo', '9002');
    perform pg_temp.guardar('d2', 'fallo', null, null, null);
  end loop;
  perform pg_temp.igual('ya no quedan', pg_temp.servidor(format('select public._lab_cegid_tomar(%L)', current_setting('p.turno')))::text, null);
end $$;
select pg_temp.igual('acaba, con su fallo a la vista', (select v.acabada_en is not null and v.turno is null and e.estado = 'fallo' and e.motivo = 'motivo inventado' from public.lab_cegid_vuelta v join public.lab_cegid_empresa e using (account_id) where e.empresa_id = pg_temp.i('d2'))::text, 'true');

-- ═══ 5 · La pantalla y el sí o el no ═══
select pg_temp.como('e1', 'select public.lab_cegid_estado()') as est \gset
select pg_temp.igual('quién queda por revisar, con su nombre', (:'est'::jsonb #>> '{revisar,0,nombre}') || ' · ' || (:'est'::jsonb #>> '{revisar,0,motivo}'), 'OTRA INVENTADA · Sin contrato.');
select pg_temp.igual('en las tablas nuevas no hay nombres', (select count(*)::text from public.lab_cegid_empresa e where e::text ~* 'inventada|00000012N'), '0');
select pg_temp.igual('lo de otro despacho no se ve', jsonb_array_length(pg_temp.como('e3', 'select public.lab_cegid_estado()') -> 'empresas')::text, '0');
select pg_temp.falla('e3', format('select to_jsonb(public.lab_cegid_decidir(%L, 2, true)::text)', pg_temp.i('d1')), 'NO_ESTA_EN_LA_LISTA');
select pg_temp.falla('e1', format('select to_jsonb(public.lab_cegid_decidir(%L, 1, true)::text)', pg_temp.i('d1')), 'NO_ESTA_EN_LA_LISTA');
select pg_temp.como('e1', format('select to_jsonb(public.lab_cegid_decidir(%L, 2, false)::text)', pg_temp.i('d1'))) is null as v \gset
select pg_temp.como('e1', format('select to_jsonb(public.lab_cegid_decidir(%L, 2, true)::text)', pg_temp.i('d1'))) is null as v \gset
select pg_temp.servidor('select public._lab_cegid_tomar()') as t \gset
select set_config('p.turno', :'t'::jsonb ->> 'turno', true) is not null as v \gset
select pg_temp.igual('se vuelve a mirar solo esa, y manda lo último dicho', concat_ws(' ', :'t'::jsonb ->> 'codigo', :'t'::jsonb ->> 'traer', :'t'::jsonb ->> 'no_traer', :'t'::jsonb ->> 'borrados'), '9001 [2] [] []');
-- Si se dice algo mientras se está leyendo, se vuelve a leer.
select pg_temp.como('e1', format('select to_jsonb(public.lab_cegid_decidir(%L, 2, false)::text)', pg_temp.i('d1'))) is null as v \gset
select pg_temp.guardar('d1', 'hecha', :'lote', '{"personas":2,"crear":0,"revisar":0}', '[]');
select pg_temp.igual('lo que ha entrado se suma, aunque se lea dos veces', (select cuenta ->> 'entran' from public.lab_cegid_empresa where empresa_id = pg_temp.i('d1')), '{"crear": 1, "completar": 0, "contratos": 1}');
select pg_temp.igual('vuelve a la cola', (select estado from public.lab_cegid_empresa where empresa_id = pg_temp.i('d1')), 'pendiente');

-- ═══ 6 · A quien se borró en Sumied no se le vuelve a crear sin preguntar ═══
delete from public.employees where account_id = pg_temp.i('a0');
select pg_temp.igual('se avisa de su código', pg_temp.servidor(format('select public._lab_cegid_tomar(%L)', current_setting('p.turno'))) ->> 'borrados', '[1]');
select pg_temp.guardar('d1', 'hecha', :'lote', '{"personas":2,"crear":0,"revisar":1}', '[{"fila":1,"codigo":1,"que":"borrada","motivo":"x"}]');
select pg_temp.como('e1', format('select to_jsonb(public.lab_cegid_decidir(%L, 1, true)::text)', pg_temp.i('d1'))) is null as v \gset
select pg_temp.igual('diciendo que sí, esta vez se trae', pg_temp.servidor(format('select public._lab_cegid_tomar(%L)', current_setting('p.turno'))) ->> 'borrados', '[]');
select pg_temp.guardar('d1', 'hecha', :'lote', '{"personas":2,"crear":1,"revisar":0}', '[]');
update public.lab_cegid_empresa set estado = 'pendiente' where empresa_id = pg_temp.i('d1');
select pg_temp.igual('si se vuelve a borrar, se vuelve a preguntar', pg_temp.servidor(format('select public._lab_cegid_tomar(%L)', current_setting('p.turno'))) ->> 'borrados', '[1]');
-- Una lista vacía donde había gente no se da por buena.
select pg_temp.guardar('d1', 'sin_nadie', null, null, null);
select pg_temp.igual('Cegid no da a nadie, y antes sí', (select estado || ' ' || (cuenta ->> 'personas') || ' ' || motivo from public.lab_cegid_empresa where empresa_id = pg_temp.i('d1')), 'pendiente 2 Cegid no ha dado ningún trabajador de esta empresa, y antes sí los daba.');
select pg_temp.servidor(format('select public._lab_cegid_tomar(%L)', current_setting('p.turno'))) is not null as v \gset
select pg_temp.guardar('d1', 'hecha', :'lote', '{"personas":2,"crear":0,"revisar":0}', '[]');

-- ═══ 7 · La de la mañana no repite lo que alguien deshizo ═══
select pg_temp.servidor(format('select to_jsonb(public._lab_cegid_soltar(%L)::text)', current_setting('p.turno'))) is null as v \gset
select pg_temp.igual('se puede deshacer con la sesión de siempre', pg_temp.como('e1', format('select public.lab_listado_deshacer(%L)', :'lote')) ->> 'estado', 'deshecho');
update public.lab_import_lote set resumen = jsonb_set(resumen, '{deshecho,at}', to_jsonb(now() + interval '1 minute')) where id = :'lote';
select pg_temp.igual('la pantalla la da por deshecha', pg_temp.como('e1', 'select public.lab_cegid_estado()') #>> '{empresas,0,estado}', 'deshecha');
update public.lab_cegid_vuelta set acabada_en = now() where account_id = pg_temp.i('a0');
select pg_temp.igual('se pide sola', pg_temp.servidor(format('select to_jsonb(public._lab_cegid_pedir(%L, null, true))', pg_temp.i('a0')))::text, 'true');
select pg_temp.igual('y a esa no se vuelve', (select string_agg(codigo || ' ' || estado, ',' order by codigo) from public.lab_cegid_empresa where account_id = pg_temp.i('a0')), '9001 deshecha,9002 pendiente');
select pg_temp.igual('se apaga', pg_temp.como('e1', 'select to_jsonb(public.lab_cegid_cada_dia(false))')::text, 'false');
update public.lab_cegid_vuelta set acabada_en = now() where account_id = pg_temp.i('a0');
select pg_temp.servidor(format('select to_jsonb(public._lab_cegid_pedir(%L, null, false))', pg_temp.i('a0'))) is null as v \gset
select pg_temp.igual('con el botón, sí se vuelve a las dos', (select string_agg(estado, ',') from public.lab_cegid_empresa where account_id = pg_temp.i('a0')), 'pendiente,pendiente');
-- Mientras espera a Cegid, el botón la hace seguir; con las claves mal, se acaba y se dice.
update public.lab_cegid_vuelta set espera_hasta = now() + interval '10 minutes' where account_id = pg_temp.i('a0');
select pg_temp.igual('en espera no se coge', pg_temp.servidor('select public._lab_cegid_tomar()')::text, null);
select pg_temp.igual('pulsar no la reinicia', pg_temp.como('e1', 'select to_jsonb(public.lab_cegid_actualizar())')::text, 'false');
select pg_temp.servidor('select public._lab_cegid_tomar()') ->> 'turno' as turno \gset
select pg_temp.servidor(format('select to_jsonb(public._lab_cegid_parar(%L, %L)::text)', :'turno', 'Faltan las claves.')) is null as v \gset
select pg_temp.igual('se acaba, con el motivo', (select string_agg(distinct e.estado || ' ' || e.motivo, ',') || ' ' || bool_and(v.acabada_en is not null) from public.lab_cegid_empresa e join public.lab_cegid_vuelta v using (account_id) where e.account_id = pg_temp.i('a0')), 'fallo Faltan las claves. true');
select pg_temp.igual('se ha avisado al servidor', (select (count(*) > 0)::text from llamadas), 'true');

rollback;

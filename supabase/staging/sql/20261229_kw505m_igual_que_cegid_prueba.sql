-- supabase/staging/sql/20261229_kw505m_igual_que_cegid_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261229T0800 (LAB3f · «Actualizar con Cegid» deja a los trabajadores igual que en Cegid) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA Igual que en Cegid: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select exists (select 1 from public.funcion_respaldo where firma = 'public._lab_listado_mirar(uuid)' and migracion = '20261229T0800') as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261229T0800_kw505m_igual_que_cegid.down.sql
\endif
create temp table funciones_antes on commit drop as select p.oid::regprocedure::text f, md5(p.prosrc) h from pg_proc p where p.pronamespace = 'public'::regnamespace;
\i supabase/migrations/20261229T0800_kw505m_igual_que_cegid.sql
\i supabase/vuelta-atras/20261229T0800_kw505m_igual_que_cegid.down.sql
do $$ begin
  if exists ((select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace except select f, h from funciones_antes)
             union all (select f, h from funciones_antes except select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace)) then
    raise exception 'Igual que en Cegid: la vuelta atrás no lo deja como estaba';
  end if;
end $$;
\i supabase/migrations/20261229T0800_kw505m_igual_que_cegid.sql

create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'PRUEBA Igual que en Cegid · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('3f3f0000-0000-4000-8000-0000000000' || n)::uuid $$;
create function pg_temp.con(p_claims jsonb, p_role text, p_sql text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims', p_claims::text, true); perform set_config('role', p_role, true);
  begin execute p_sql into r; exception when others then perform set_config('role', 'none', true); perform set_config('request.jwt.claims', '{"role":"service_role"}', true); raise; end;
  perform set_config('role', 'none', true); perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  return r;
end $$;
create function pg_temp.como(p_sql text) returns jsonb language sql as $$ select pg_temp.con(jsonb_build_object('sub', pg_temp.i('e1'), 'role', 'authenticated'), 'authenticated', p_sql) $$;
create function pg_temp.listado(p_que text, p jsonb) returns jsonb language sql as $$
  select pg_temp.con('{"role":"service_role"}', 'service_role', format('select public._lab_cegid_listado(%L, %L, %L)', current_setting('p.turno'), p_que, p)) $$;
-- La prueba no depende de la hora ni llama a nadie: solo en esta transacción.
create or replace function public._lab_cegid_hora() returns boolean language sql stable as $$ select true $$;
create or replace function public._lab_cegid_despertar() returns boolean language sql as $$ select true $$;

insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba Igual', 'prueba-lab3f-igual', 'sumied');
insert into public.company (id, account_id, legal_name, tax_id, is_active) values (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa Inventada, S.L.', 'B00000111', true);
insert into auth.users (id, email) values (pg_temp.i('e1'), 'e1@prueba-lab3f-igual.example');
insert into public.user_profiles (user_id, account_id, role, active, display_name) values (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Administra');
insert into public.conta_despacho_empresa (id, account_id, codigo, company_id) values (pg_temp.i('d1'), pg_temp.i('a0'), '9101', pg_temp.i('c1'));
insert into public.account_connector (account_id, connector_id, scope) select pg_temp.i('a0'), c.id, 'account' from public.connector c where c.code = 'erp10_laboral';

-- Lo que da Cegid: una fila por persona («p») y una por contrato («k»).
create temp table cegid (cod text primary key, p jsonb, k jsonb) on commit drop;
create function pg_temp.pon(p_cod text, p jsonb, k jsonb default null) returns void language sql as $$
  insert into cegid values (p_cod, p, coalesce(k, '[]')) on conflict (cod) do update set p = jsonb_strip_nulls(cegid.p || excluded.p), k = case when $3 is null then cegid.k else excluded.k end $$;
-- Una lectura entera, como la hace el servidor (p_servidor) o como quien sube un listado. Devuelve lo que ha salido de cada persona.
create function pg_temp.leer(p_servidor boolean default true, p_aplicar boolean default true) returns text language plpgsql as $$
declare v_lote text; v_res jsonb; v_filas jsonb; v_n int; v_sale text; v_map jsonb;
begin
  with x as (select row_number() over (order by cod) n, * from cegid),
  f as (select n fila, 'trabajadores' hoja, '{"empresa_codigo":"9101"}'::jsonb || jsonb_build_object('trabajador_codigo', cod) || p datos from x
        union all select n * 1000 + t.o, 'contratos', '{"empresa_codigo":"9101"}'::jsonb || jsonb_strip_nulls(jsonb_build_object('trabajador_codigo', x.cod, 'nif', x.p ->> 'nif')) || t.v from x, jsonb_array_elements(x.k) with ordinality t(v, o))
  select jsonb_agg(to_jsonb(f)), count(*) into v_filas, v_n from f;
  v_map := '{"trabajadores":["empresa_codigo","trabajador_codigo","nif","naf","nombre","apellido1","nacimiento","puesto","domicilio","alta","baja"],"contratos":["empresa_codigo","trabajador_codigo","nif","contrato_codigo","contrato_alta","contrato_fin","contrato_baja","puesto"]}';
  if p_servidor then
    v_lote := pg_temp.listado('abrir', jsonb_build_object('nombre', 'Conexión con Cegid · Empresa Inventada (9101)', 'huella', encode(sha256(convert_to(clock_timestamp()::text, 'UTF8')), 'hex'), 'cabeceras', v_map)) ->> 'id';
    perform pg_temp.listado('cargar', jsonb_build_object('lote', v_lote, 'de_nuevo', false, 'filas', v_filas));
    perform pg_temp.listado('mapear', jsonb_build_object('lote', v_lote, 'mapeo', (select jsonb_object_agg(h.key, (select jsonb_object_agg(c, c) from jsonb_array_elements_text(h.value) c)) from jsonb_each(v_map) h)));
    v_res := pg_temp.listado('ensayar', jsonb_build_object('lote', v_lote, 'filas', v_n));
  else
    v_lote := pg_temp.como(format('select public.lab_listado_abrir(%L, %L, %L)', 'Listado inventado', encode(sha256(convert_to(clock_timestamp()::text, 'UTF8')), 'hex'), v_map)) ->> 'id';
    perform pg_temp.como(format('select to_jsonb(1) from (select public.lab_listado_cargar(%L, %L, false)) x', v_lote, v_filas));
    perform pg_temp.como(format('select to_jsonb(1) from (select public.lab_listado_mapear(%L, %L)) x', v_lote, (select jsonb_object_agg(h.key, (select jsonb_object_agg(c, c) from jsonb_array_elements_text(h.value) c)) from jsonb_each(v_map) h)));
    v_res := pg_temp.como(format('select public.lab_listado_ensayar(%L, %s)', v_lote, v_n));
  end if;
  select string_agg(c.cod || ' ' || (select string_agg(distinct f.accion, '+' order by f.accion) from public.lab_import_fila f where f.lote_id = v_lote::uuid and (f.fila_n = c.n or f.fila_n / 1000 = c.n)), ', ' order by c.cod)
    into v_sale from (select row_number() over (order by cod) n, cod from cegid) c;
  perform set_config('p.lote', v_lote, true);
  if p_aplicar then perform pg_temp.listado('aplicar', jsonb_build_object('lote', v_lote, 'resumen', v_res)); end if;
  return v_sale;
end $$;
-- Cómo queda alguien en Sumied: situación, código, NIF, puesto y sus contratos (alta, fin previsto, baja).
create function pg_temp.queda(p_nombre text) returns text language sql stable as $$
  select concat_ws(' · ', case when e.active then 'alta' else 'baja' end || coalesce(' ' || e.end_date, ''), p.codigo_cegid, e.dni, nullif(e."position", ''),
    (select string_agg(concat_ws('/', k.fecha_alta, coalesce(k.fecha_fin_prevista::text, '-'), coalesce(k.fecha_baja::text, '-')), ' ' order by k.fecha_alta) from public.lab_contrato k where k.employee_id = e.id))
    from public.employees e join public.lab_persona p on p.employee_id = e.id where e.account_id = pg_temp.i('a0') and e.name = p_nombre $$;

select pg_temp.igual('se pide', public._lab_cegid_pedir(pg_temp.i('a0'), pg_temp.i('e1'), false)::text, 'true');
select set_config('p.turno', pg_temp.con('{"role":"service_role"}', 'service_role', 'select public._lab_cegid_tomar()') ->> 'turno', true) is not null as v \gset

-- ═══ 1 · Entran todos ═══
select pg_temp.pon('1', '{"nif":"X0000001R","naf":"280000000192","nombre":"UNO","apellido1":"INVENTADO","nacimiento":"1990-01-01","puesto":"CAMARERO","domicilio":"CL INVENTADA 1","alta":"2024-03-01"}', '[{"contrato_codigo":"100","contrato_alta":"2024-03-01","puesto":"CAMARERO"}]');
select pg_temp.pon('2', '{"nif":"00000002W","naf":"280000000293","nombre":"DOS","apellido1":"INVENTADO","nacimiento":"1990-01-02","puesto":"COCINERO","alta":"2024-03-01"}', '[{"contrato_codigo":"100","contrato_alta":"2024-03-01"}]');
select pg_temp.pon('3', '{"nif":"00000003A","naf":"280000000394","nombre":"TRES","apellido1":"INVENTADO","nacimiento":"1990-01-03","alta":"2023-01-01","baja":"2023-12-31"}', '[{"contrato_codigo":"402","contrato_alta":"2023-01-01","contrato_baja":"2023-12-31"}]');
select pg_temp.pon('4', '{"nif":"00000004G","naf":"280000000495","nombre":"CUATRO","apellido1":"INVENTADO","nacimiento":"1990-01-04","alta":"2024-03-01"}', '[{"contrato_codigo":"100","contrato_alta":"2024-03-01"}]');
select pg_temp.pon('5', '{"nif":"00000005M","naf":"280000000596","nombre":"CINCO","apellido1":"INVENTADO","nacimiento":"1990-01-05","alta":"2024-03-01"}', '[{"contrato_codigo":"402","contrato_alta":"2024-03-01","contrato_fin":"2025-02-28"}]');
select pg_temp.pon('6', '{"nif":"00000006Y","nombre":"SEIS","apellido1":"INVENTADO","nacimiento":"1990-01-06"}'); -- un administrador: ni contrato, ni afiliación, ni alta
select pg_temp.pon('7', '{"nif":"00000007F","naf":"280000000701","nombre":"SIETE","apellido1":"INVENTADO","nacimiento":"1990-01-07","alta":"2024-03-01"}', '[{"contrato_codigo":"100","contrato_alta":"2024-03-01"}]');
select pg_temp.igual('entran los siete, también quien no tiene contrato ni afiliación', pg_temp.leer(), '1 completar+crear, 2 completar+crear, 3 completar+crear, 4 completar+crear, 5 completar+crear, 6 crear, 7 completar+crear');
select pg_temp.igual('la segunda vez no cambia nada', pg_temp.leer(), '1 igual, 2 igual, 3 igual, 4 igual, 5 igual, 6 igual, 7 igual');

-- ═══ 2 · Lo que se decide en Sumied ═══
insert into public.lab_cambio (account_id, employee_id, company_id, tabla, registro_id, campo, antes, despues, fecha_efecto)
select k.account_id, k.employee_id, k.company_id, 'lab_contrato', k.id, x.campo, x.antes, x.despues, date '2025-02-28' from (values
  ('CUATRO INVENTADO', 'baja', '{"active": true}'::jsonb, '{"fecha_baja": "2026-11-30"}'::jsonb), ('CINCO INVENTADO', 'prorroga', '{"fin": "2025-02-28"}', '{"fin": "2099-02-28"}')) x(nombre, campo, antes, despues)
  join public.employees e on e.name = x.nombre and e.account_id = pg_temp.i('a0') join public.lab_contrato k on k.employee_id = e.id;
select set_config('lab.decidiendo', '1', true) as v \gset
update public.employees set active = false, end_date = '2026-11-30' where account_id = pg_temp.i('a0') and name = 'CUATRO INVENTADO';
update public.lab_contrato k set fecha_baja = '2026-11-30' from public.employees e where e.id = k.employee_id and e.account_id = pg_temp.i('a0') and e.name = 'CUATRO INVENTADO';
update public.lab_contrato k set fecha_fin_prevista = '2099-02-28' from public.employees e where e.id = k.employee_id and e.account_id = pg_temp.i('a0') and e.name = 'CINCO INVENTADO';
select set_config('lab.decidiendo', '', true) as v \gset
select pg_temp.igual('se respeta, y no se intenta cada mañana', pg_temp.leer(), '1 igual, 2 igual, 3 igual, 4 igual, 5 igual, 6 igual, 7 igual');

-- ═══ 3 · Cambia Cegid ═══
select pg_temp.pon('1', '{"nif":"00000001R","puesto":"ENCARGADO","domicilio":null}', '[{"contrato_codigo":"100","contrato_alta":"2024-03-01","puesto":"ENCARGADO"}]'); -- de NIE a DNI, otro puesto y sin domicilio
select pg_temp.pon('2', '{"baja":"2026-10-31"}', '[{"contrato_codigo":"100","contrato_alta":"2024-03-01","contrato_baja":"2026-10-31"}]');
delete from cegid where cod = '3'; -- vuelve a entrar, con otro código; lo de antes va en su ficha
select pg_temp.pon('8', '{"nif":"00000003A","naf":"280000000394","nombre":"TRES","apellido1":"INVENTADO","nacimiento":"1990-01-03","alta":"2026-09-01"}', '[{"contrato_codigo":"100","contrato_alta":"2026-09-01"},{"contrato_codigo":"402","contrato_alta":"2023-01-01","contrato_baja":"2023-12-31"}]');
select pg_temp.pon('5', '{"baja":"2025-02-28"}', '[{"contrato_codigo":"402","contrato_alta":"2024-03-01","contrato_fin":"2025-02-28","contrato_baja":"2025-02-28"}]'); -- Cegid aún no tiene la prórroga
select pg_temp.pon('6', '{"nif":"00000006X","puesto":"ADMINISTRADOR"}'); -- un NIF incorrecto no pisa el bueno, pero el resto entra
select pg_temp.pon('7', '{"nif":"00000008P","naf":"280000000802","nombre":"OCHO","nacimiento":"1991-01-01"}'); -- ese código es ahora de otra persona
-- Quien sube un listado lo sigue decidiendo: con las mismas filas, lo distinto no se elige solo.
select pg_temp.leer(false, false) as v \gset
select pg_temp.igual('en un listado subido a mano no se elige nada solo', (select count(*) filter (where (d ->> 'elegida')::boolean) || ' de ' || (count(*) > 0) from public.lab_import_fila f, jsonb_array_elements(f.plan -> 'diferencias') d where f.lote_id = current_setting('p.lote')::uuid), '0 de true');
select pg_temp.igual('y ahí el que ha cambiado de código sigue siendo una duda', (select string_agg(accion, ' ') from public.lab_import_fila where lote_id = current_setting('p.lote')::uuid and hoja = 'trabajadores' and datos ->> 'trabajador_codigo' = '8'), 'duda');
select pg_temp.igual('en la actualización, sí', pg_temp.leer(), '1 completar, 2 completar, 4 igual, 5 igual, 6 completar, 7 duda, 8 completar+igual');
select pg_temp.igual('1: DNI y puesto nuevos, y el domicilio que Cegid ya no trae se queda', pg_temp.queda('UNO INVENTADO') || ' ' || (select p.domicilio from public.lab_persona p where p.codigo_cegid = '1' and p.account_id = pg_temp.i('a0')), 'alta · 1 · 00000001R · ENCARGADO · 2024-03-01/-/- CL INVENTADA 1');
select pg_temp.igual('2: de baja, con su contrato cerrado', pg_temp.queda('DOS INVENTADO'), 'baja 2026-10-31 · 2 · 00000002W · COCINERO · 2024-03-01/-/2026-10-31');
select pg_temp.igual('3: de alta otra vez, con su código nuevo y los dos contratos', pg_temp.queda('TRES INVENTADO'), 'alta · 8 · 00000003A · 2023-01-01/-/2023-12-31 2026-09-01/-/-');
select pg_temp.igual('4: la baja decidida en Sumied se respeta', pg_temp.queda('CUATRO INVENTADO'), 'baja 2026-11-30 · 4 · 00000004G · 2024-03-01/-/2026-11-30');
select pg_temp.igual('5: y la prórroga', pg_temp.queda('CINCO INVENTADO'), 'alta · 5 · 00000005M · 2024-03-01/2099-02-28/-');
select pg_temp.igual('6: el NIF incorrecto no pisa', pg_temp.queda('SEIS INVENTADO'), 'alta · 6 · 00000006Y · ADMINISTRADOR');
select pg_temp.igual('7: no se mezcla con otra persona', pg_temp.queda('SIETE INVENTADO'), 'alta · 7 · 00000007F · 2024-03-01/-/-');
select pg_temp.igual('lo cambiado queda en su historial', (select count(*)::text from public.lab_cambio c join public.employees e on e.id = c.employee_id where e.account_id = pg_temp.i('a0') and e.name = 'UNO INVENTADO' and c.motivo = 'Listado de Cegid' and c.antes is not null and c.antes <> 'null'), '3');
select pg_temp.igual('y la vez siguiente está todo igual', pg_temp.leer(), '1 igual, 2 igual, 4 igual, 5 igual, 6 igual, 7 duda, 8 igual');

-- ═══ 4 · Cegid se corrige ═══
update cegid set p = p - 'baja', k = '[{"contrato_codigo":"100","contrato_alta":"2024-03-01"}]' where cod = '2'; -- la baja era un error
select pg_temp.pon('4', '{"baja":"2026-12-01"}', '[{"contrato_codigo":"100","contrato_alta":"2024-03-01","contrato_baja":"2026-12-01"}]'); -- la baja llega a Cegid, con su fecha
update cegid set p = (p - 'baja') || '{"nif":"00000007F","naf":"280000000701","nombre":"SIETE","nacimiento":"1990-01-07"}' where cod = '7';
select pg_temp.igual('se corrige aquí', pg_temp.leer(), '1 igual, 2 completar, 4 completar, 5 igual, 6 igual, 7 igual, 8 igual');
select pg_temp.igual('2: otra vez de alta, y su contrato abierto', pg_temp.queda('DOS INVENTADO'), 'alta · 2 · 00000002W · COCINERO · 2024-03-01/-/-');
select pg_temp.igual('4: con la fecha de Cegid', pg_temp.queda('CUATRO INVENTADO'), 'baja 2026-12-01 · 4 · 00000004G · 2024-03-01/-/2026-12-01');
update cegid set p = p || '{"alta":"2026-12-10"}', k = k || '[{"contrato_codigo":"100","contrato_alta":"2026-12-10"}]' where cod = '4';
update cegid set p = p - 'baja' where cod = '4';
select pg_temp.leer() as v \gset
select pg_temp.igual('4: vuelve a entrar después de la baja', pg_temp.queda('CUATRO INVENTADO'), 'alta · 4 · 00000004G · 2024-03-01/-/2026-12-01 2026-12-10/-/-');
select pg_temp.igual('y se queda así', pg_temp.leer(), '1 igual, 2 igual, 4 igual, 5 igual, 6 igual, 7 igual, 8 igual');

-- ═══ 5 · Un dato mal puesto en Cegid no mezcla a dos personas ═══
select pg_temp.pon('9', '{"nif":"00000001R","naf":"280000000802","nombre":"NUEVE","apellido1":"INVENTADO","nacimiento":"1992-01-09","alta":"2026-12-01"}'); -- con el NIF de UNO
update cegid set p = (p - 'nif') || '{"naf":"280000000802","nombre":"DIEZ","nacimiento":"1993-01-01"}' where cod = '7';                                       -- el código de SIETE, ahora de alguien sin NIF
create temp table antes5 on commit drop as select pg_temp.queda('UNO INVENTADO') uno, pg_temp.queda('SIETE INVENTADO') siete;
select pg_temp.igual('quedan por revisar', regexp_replace(pg_temp.leer(), '\S+ igual, |, \S+ igual', '', 'g'), '1 duda, 7 duda, 9 duda');
select pg_temp.igual('y nadie cambia', pg_temp.queda('UNO INVENTADO') || pg_temp.queda('SIETE INVENTADO'), (select uno || siete from antes5));
delete from cegid where cod = '9';
update cegid set p = p || '{"nif":"00000007F","naf":"280000000701","nombre":"SIETE","nacimiento":"1990-01-07"}' where cod = '7';
-- Vuelve a entrar con otro código y ya con DNI: es la misma por su afiliación y su nombre.
delete from cegid where cod = '7';
select pg_temp.pon('11', '{"nif":"00000009D","naf":"280000000701","nombre":"SIETE","apellido1":"INVENTADO","nacimiento":"1990-01-07","alta":"2024-03-01"}', '[{"contrato_codigo":"100","contrato_alta":"2024-03-01"}]');
-- Un NIF incorrecto no impide que su baja cierre el contrato.
select pg_temp.pon('6', '{"nif":"00000006X","alta":"2025-01-01"}', '[{"contrato_codigo":"100","contrato_alta":"2025-01-01"}]');
select pg_temp.leer() as v \gset
select pg_temp.igual('SIETE, la misma ficha con lo nuevo', pg_temp.queda('SIETE INVENTADO'), 'alta · 11 · 00000009D · 2024-03-01/-/-');
select pg_temp.pon('6', '{"baja":"2026-06-30"}', '[{"contrato_codigo":"100","contrato_alta":"2025-01-01","contrato_baja":"2026-06-30"}]');
select pg_temp.leer() as v \gset
select pg_temp.igual('SEIS, de baja y con el contrato cerrado', pg_temp.queda('SEIS INVENTADO'), 'baja 2026-06-30 · 6 · 00000006Y · ADMINISTRADOR · 2025-01-01/-/2026-06-30');

-- ═══ 6 · Lo decidido vale mientras Cegid siga con lo de antes; y un inicio corregido ═══
select pg_temp.pon('5', '{"nif":"00000005M"}', '[{"contrato_codigo":"402","contrato_alta":"2024-03-01","contrato_fin":"2099-06-30"}]'); -- Cegid ya tiene la prórroga, y más larga
update cegid set p = p - 'baja' where cod = '5';
select pg_temp.pon('2', '{"puesto":"JEFE DE COCINA"}', '[{"contrato_codigo":"100","contrato_alta":"2024-03-11"}]'); -- el inicio era el 11, no el 1
select pg_temp.leer() as v \gset
select pg_temp.igual('5: manda Cegid', pg_temp.queda('CINCO INVENTADO'), 'alta · 5 · 00000005M · 2024-03-01/2099-06-30/-');
select pg_temp.igual('2: el mismo contrato, con su inicio', pg_temp.queda('DOS INVENTADO'), 'alta · 2 · 00000002W · JEFE DE COCINA · 2024-03-11/-/-');
select pg_temp.pon('5', '{}', '[{"contrato_codigo":"402","contrato_alta":"2024-03-01"}]'); -- a uno temporal le falta el fin
select pg_temp.leer() as v \gset
select pg_temp.igual('5: que falte el fin de uno temporal no lo borra', pg_temp.queda('CINCO INVENTADO'), 'alta · 5 · 00000005M · 2024-03-01/2099-06-30/-');
-- El nombre y el domicilio que alguien escribió por partes no se quedan diciendo otra cosa.
update public.lab_persona p set nombre_pila = 'UNO', apellido1 = 'INVENTADO', tipo_via = 'CL', domicilio = 'INVENTADA', via_numero = '1', documento_tipo = 'nie' from public.employees e where e.id = p.employee_id and e.account_id = pg_temp.i('a0') and e.name = 'UNO INVENTADO';
select pg_temp.pon('1', '{"domicilio":"CL INVENTADA 1"}');
select pg_temp.leer() as v \gset
select pg_temp.igual('el mismo domicilio por partes es el mismo', (select concat_ws('|', tipo_via, domicilio, via_numero, documento_tipo) from public.lab_persona where codigo_cegid = '1' and account_id = pg_temp.i('a0')), 'CL|INVENTADA|1|nif');
select pg_temp.pon('1', '{"domicilio":"AV OTRA INVENTADA 5","nombre":"PRIMERO"}');
select pg_temp.leer() as v \gset
select pg_temp.igual('y otro, entero', (select concat_ws('|', nombre_pila, tipo_via, domicilio, via_numero) from public.lab_persona where codigo_cegid = '1' and account_id = pg_temp.i('a0')), 'PRIMERO|AV OTRA INVENTADA 5');

-- ═══ 7 · Contratos cortos y seguidos, y lo decidido cuando Cegid va por otro lado ═══
create function pg_temp.k(p text) returns jsonb language sql as $$ -- «inicio/final inicio/final»
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('contrato_codigo', '402', 'contrato_alta', split_part(x, '/', 1),
    'contrato_baja', case when split_part(x, '/', 2)::text < current_date::text then nullif(split_part(x, '/', 2), '') end, 'contrato_fin', case when split_part(x, '/', 2) >= current_date::text then split_part(x, '/', 2) end))), '[]') from unnest(string_to_array(p, ' ')) x $$;
create function pg_temp.dia(n int) returns text language sql stable as $$ select ((now() at time zone 'Europe/Madrid')::date + n)::text $$;
create function pg_temp.decide(p_nombre text, p_campo text, p_antes jsonb, p_despues jsonb) returns void language sql as $$
  insert into public.lab_cambio (account_id, employee_id, company_id, tabla, registro_id, campo, antes, despues, fecha_efecto)
  select k.account_id, k.employee_id, k.company_id, 'lab_contrato', k.id, p_campo, p_antes, p_despues, current_date from public.employees e join public.lab_contrato k on k.employee_id = e.id where e.name = p_nombre and e.account_id = pg_temp.i('a0') $$;
select pg_temp.pon('20', jsonb_build_object('nif', '00000010X', 'nombre', 'VEINTE', 'apellido1', 'INVENTADO', 'alta', pg_temp.dia(-60)), pg_temp.k(pg_temp.dia(-60) || '/' || pg_temp.dia(30)));
select pg_temp.pon('21', jsonb_build_object('nif', '00000011B', 'nombre', 'VEINTIUNO', 'apellido1', 'INVENTADO', 'alta', pg_temp.dia(-20)), pg_temp.k(pg_temp.dia(-20) || '/'));
select pg_temp.pon('22', jsonb_build_object('nif', '00000012N', 'nombre', 'VEINTIDOS', 'apellido1', 'INVENTADO', 'alta', pg_temp.dia(-90)), pg_temp.k(pg_temp.dia(-90) || '/' || pg_temp.dia(2)));
select pg_temp.leer() as v \gset
-- 20: baja decidida aquí hace 9 días; Cegid sigue con el fin de dentro de 30.
select pg_temp.decide('VEINTE INVENTADO', 'baja', '{"active": true}', jsonb_build_object('fecha_baja', pg_temp.dia(-9)));
select set_config('lab.decidiendo', '1', true) as v \gset
update public.employees set active = false, end_date = pg_temp.dia(-9)::date where account_id = pg_temp.i('a0') and name = 'VEINTE INVENTADO';
update public.lab_contrato k set fecha_baja = pg_temp.dia(-9)::date from public.employees e where e.id = k.employee_id and e.account_id = pg_temp.i('a0') and e.name = 'VEINTE INVENTADO';
select set_config('lab.decidiendo', '', true) as v \gset
-- 21: Cegid corrige el inicio (un día más tarde, y ya acabado) y añade otro; y aquí se ha hecho a mano uno futuro, que no se toca.
select pg_temp.pon('21', '{}', pg_temp.k(pg_temp.dia(-19) || '/' || pg_temp.dia(-15) || ' ' || pg_temp.dia(-12) || '/'));
insert into public.lab_contrato (account_id, employee_id, numero, clave, fecha_alta, fecha_baja, origen) select e.account_id, e.id, 'A1', '402', pg_temp.dia(4)::date, pg_temp.dia(6)::date, 'sumied' from public.employees e where e.account_id = pg_temp.i('a0') and e.name = 'VEINTIUNO INVENTADO';
select pg_temp.leer() as v \gset
select pg_temp.igual('20: la baja decidida se respeta aunque Cegid tenga un fin futuro', pg_temp.queda('VEINTE INVENTADO'), format('baja %s · 20 · 00000010X · %s/%s/%s', pg_temp.dia(-9), pg_temp.dia(-60), pg_temp.dia(30), pg_temp.dia(-9)));
select pg_temp.igual('21: el corregido es el mismo, el nuevo entra y el hecho a mano se queda', pg_temp.queda('VEINTIUNO INVENTADO'),
  format('alta · 21 · 00000011B · %s/-/%s %s/-/- %s/-/%s', pg_temp.dia(-19), pg_temp.dia(-15), pg_temp.dia(-12), pg_temp.dia(4), pg_temp.dia(6)));
-- 20: Cegid recoge la baja y abre otro contrato, con el alta de siempre. 22: la prórroga decidida aquí es allí otro contrato.
select pg_temp.pon('20', '{}', pg_temp.k(pg_temp.dia(-60) || '/' || pg_temp.dia(-9) || ' ' || pg_temp.dia(-3) || '/'));
update public.lab_contrato k set fecha_fin_prevista = pg_temp.dia(-5)::date from public.employees e where e.id = k.employee_id and e.account_id = pg_temp.i('a0') and e.name = 'VEINTIDOS INVENTADO';
select pg_temp.decide('VEINTIDOS INVENTADO', 'prorroga', jsonb_build_object('fin', pg_temp.dia(-5)), jsonb_build_object('fin', pg_temp.dia(60)));
update public.lab_contrato k set fecha_fin_prevista = pg_temp.dia(60)::date from public.employees e where e.id = k.employee_id and e.account_id = pg_temp.i('a0') and e.name = 'VEINTIDOS INVENTADO';
select pg_temp.pon('22', '{}', pg_temp.k(pg_temp.dia(-90) || '/' || pg_temp.dia(-5) || ' ' || pg_temp.dia(-4) || '/'));
select pg_temp.leer() as v \gset
select pg_temp.igual('20: vuelve a estar de alta con el nuevo', pg_temp.queda('VEINTE INVENTADO'), format('alta · 20 · 00000010X · %s/%s/%s %s/-/-', pg_temp.dia(-60), pg_temp.dia(30), pg_temp.dia(-9), pg_temp.dia(-3)));
select pg_temp.igual('22: el de antes acabó y sigue con el otro', pg_temp.queda('VEINTIDOS INVENTADO'), format('alta · 22 · 00000012N · %s/%s/%s %s/-/-', pg_temp.dia(-90), pg_temp.dia(60), pg_temp.dia(-5), pg_temp.dia(-4)));
select pg_temp.igual('no queda ningún ajuste puesto', coalesce(current_setting('lab.decidiendo', true), ''), '');
select pg_temp.igual('y al final, todo igual', pg_temp.leer(), '1 igual, 11 igual, 2 igual, 20 igual, 21 igual, 22 igual, 4 igual, 5 igual, 6 igual, 8 igual');
select pg_temp.igual('nadie repetido y ningún acceso', (select count(*) || ' ' || count(distinct dni) from public.employees where account_id = pg_temp.i('a0')) || ' ' || (select count(*) from public.user_profiles where account_id = pg_temp.i('a0') and employee_id is not null), '10 10 0');

rollback;

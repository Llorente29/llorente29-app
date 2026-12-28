-- supabase/staging/sql/20261227_casogr_lab3b_listados_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T0700 (LAB3b · traer trabajadores con un listado de Cegid de varias empresas) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta.
-- Despacho A0 (marca): empresa A (código 0012), empresa B (código 7) y un cliente sin abrir (código 300). Despacho B0 (marca). Restaurante F0 (sin marca).
-- e1 administrador de A0 · e2 laboral con límites en A0 · e3 administrador de B0 · e4 administrador de F0 · e5 administrador de A0 con perfil limitado.
-- sin usuario: entra como cada persona con set_config('role', 'authenticated') dentro de pg_temp.como.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA LAB3b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select exists (select 1 from pg_proc where proname = 'lab_listado_abrir' and pronamespace = 'public'::regnamespace) as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261227T0700_casogr_lab3b_importador_listados.down.sql
\endif
\i supabase/migrations/20261227T0700_casogr_lab3b_importador_listados.sql
\i supabase/vuelta-atras/20261227T0700_casogr_lab3b_importador_listados.down.sql
\i supabase/migrations/20261227T0700_casogr_lab3b_importador_listados.sql

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('1ab30000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba LAB3b', 'prueba-lab3b', 'sumied'),
  (pg_temp.i('b0'), 'Otro Despacho de Prueba LAB3b', 'prueba-lab3b-b', 'sumied'), (pg_temp.i('f0'), 'Restaurante de Prueba LAB3b', 'prueba-lab3b-f', null);
insert into public.company (id, account_id, legal_name, tax_id) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111'), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222'),
  (pg_temp.i('c3'), pg_temp.i('b0'), 'Empresa del Otro Despacho, S.L.', 'B00000333'), (pg_temp.i('c4'), pg_temp.i('f0'), 'Restaurante Inventado, S.L.', 'B00000444');
insert into public.party (id, account_id, name, tax_id) values (pg_temp.i('d1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111'),
  (pg_temp.i('d2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222'), (pg_temp.i('d3'), pg_temp.i('a0'), 'Cliente Sin Abrir Inventado', 'B00000555');
delete from public.conta_despacho_empresa where account_id in (pg_temp.i('a0'), pg_temp.i('b0'));
insert into public.conta_despacho_empresa (account_id, codigo, company_id, party_id) values (pg_temp.i('a0'), '0012', pg_temp.i('c1'), pg_temp.i('d1')),
  (pg_temp.i('a0'), '7', pg_temp.i('c2'), pg_temp.i('d2')), (pg_temp.i('a0'), '300', null, pg_temp.i('d3')), (pg_temp.i('b0'), '12', pg_temp.i('c3'), null);
insert into public.locations (id, account_id, company_id, name) values (pg_temp.i('91'), pg_temp.i('a0'), pg_temp.i('c1'), 'Centro A'),
  (pg_temp.i('92'), pg_temp.i('f0'), null, 'Local F');
insert into public.lab_centro_local (account_id, company_id, centro, location_id) values (pg_temp.i('a0'), pg_temp.i('c1'), 'OBRADOR', pg_temp.i('91'));
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-lab3b.example' from unnest(array['e1','e2','e3','e4','e5']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A'), (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Laboral'),
  (pg_temp.i('e3'), pg_temp.i('b0'), 'admin', true, 'Admin B'), (pg_temp.i('e4'), pg_temp.i('f0'), 'admin', true, 'Admin F'), (pg_temp.i('e5'), pg_temp.i('a0'), 'admin', true, 'Admin limitado');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'laboral', '{"personal": 3}', true, '{}'), (pg_temp.i('a0'), pg_temp.i('e5'), 'laboral', '{"personal": 3}', true, '{}');
-- Un itinerario de bienvenida para todos los puestos, para ver que a nadie del despacho se le asigna.
insert into public.training_path (id, account_id, name, active) values (pg_temp.i('71'), null, 'Bienvenida inventada', true);

create function pg_temp.como(p_user text, p_sql text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.i(p_user), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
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
  if a is distinct from b then raise exception 'PRUEBA LAB3b · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;
-- Todo lo que puede cambiar un listado, y lo que no puede cambiar nunca.
create function pg_temp.fichas() returns text language sql as $$
  select md5(concat((select string_agg((to_jsonb(t) - 'updated_at')::text, '' order by t.id) from public.employees t), (select string_agg((to_jsonb(t) - 'updated_at')::text, '' order by t.employee_id) from public.lab_persona t),
    (select string_agg((to_jsonb(t) - 'updated_at')::text, '' order by t.id) from public.lab_contrato t), (select string_agg(to_jsonb(t)::text, '' order by t.id) from public.lab_contrato_condicion t))) $$;
create function pg_temp.intocable() returns text language sql as $$
  select md5(concat((select string_agg(t::text, '' order by t.id) from public.conta_linea t), (select string_agg(t::text, '' order by t::text) from public.conta_tarifa t),
    (select string_agg(t::text, '' order by t::text) from public.conta_servicio t), (select string_agg(t::text, '' order by t::text) from public.user_profiles t),
    (select string_agg(t::text, '' order by t::text) from public.employee_kiosk_pin t), (select string_agg(t::text, '' order by t::text) from public.employee_notifications t),
    (select count(*) from auth.users), (select string_agg(t::text, '' order by t::text) from public.course_assignment t), (select string_agg(t::text, '' order by t::text) from public.training_path_progress t),
    (select string_agg(t::text, '' order by t::text) from public.training_notice t), (select string_agg(t::text, '' order by t::text) from public.conta_acceso t))) $$;
create function pg_temp.fila(n int, p jsonb, p_hoja text default 'trabajadores') returns jsonb language sql as $$ select jsonb_build_object('fila', n, 'hoja', p_hoja, 'datos', p) $$;
create function pg_temp.accion(p_lote uuid, n int, p_hoja text default 'trabajadores') returns text language sql as $$
  select accion from public.lab_import_fila where lote_id = p_lote and fila_n = n and hoja = p_hoja $$;
create function pg_temp.msg(p_lote uuid, n int) returns text language sql as $$ select array_to_string(mensajes, ' ') from public.lab_import_fila where lote_id = p_lote and fila_n = n and hoja = 'trabajadores' $$;
-- Abre, carga, dice las columnas y ensaya. Las columnas se llaman como sea: aquí, a propósito, de manera rara.
create function pg_temp.traer(p_user text, p_huella text, p_filas jsonb, p_contratos boolean default false) returns uuid language plpgsql as $$
declare v uuid;
  cab jsonb := '["Cód. Emp.","Cód. Trab.","Quién","D.N.I.","Desde","Hasta","Centro","SS","Cuenta","Tipo ctto","Horas","Otra cosa"]';
  map jsonb := '{"Cód. Emp.":"empresa_codigo","Cód. Trab.":"trabajador_codigo","Quién":"nombre","D.N.I.":"nif","Desde":"alta","Hasta":"baja","Centro":"centro","SS":"naf","Cuenta":"iban","Tipo ctto":"contrato_codigo","Horas":"horas_semana","Otra cosa":""}';
begin
  v := (pg_temp.como(p_user, format('select public.lab_listado_abrir(%L, %L, %L)', 'listado.xlsx', md5(p_huella) || md5(p_huella),
        jsonb_build_object('trabajadores', cab) || case when p_contratos then '{"contratos":["E","T","N","Ini","Fin real","Tipo"]}'::jsonb else '{}'::jsonb end)) ->> 'id')::uuid;
  perform pg_temp.como(p_user, format('select public.lab_listado_cargar(%L, %L)', v, p_filas));
  perform pg_temp.como(p_user, format('select public.lab_listado_mapear(%L, %L)', v, jsonb_build_object('trabajadores', map)
        || case when p_contratos then '{"contratos":{"E":"empresa_codigo","T":"trabajador_codigo","N":"contrato_numero","Ini":"contrato_alta","Fin real":"contrato_baja","Tipo":"contrato_codigo"}}'::jsonb else '{}'::jsonb end));
  return v;
end $$;
create function pg_temp.ensayar(p_user text, v uuid) returns jsonb language sql as $$ select pg_temp.como(p_user, format('select public.lab_listado_ensayar(%L)', v)) $$;
create function pg_temp.aplicar(p_user text, v uuid, r jsonb) returns jsonb language sql as $$ select pg_temp.como(p_user, format('select public.lab_listado_aplicar(%L, %L)', v, r)) $$;

select pg_temp.intocable() as intocable, pg_temp.fichas() as inicial \gset
select set_config('lab3b.intocable', :'intocable', true), set_config('lab3b.inicial', :'inicial', true);

-- ═══ 1 · Quién puede ═══
do $$
declare q text := format('select public.lab_listado_abrir(%L, %L, %L)', 'x.xlsx', repeat('a', 64), '{"trabajadores":["E","T","N"]}');
begin
  perform pg_temp.falla('e2', q, 'NO_AUTORIZADO');
  perform pg_temp.falla('e5', q, 'NO_AUTORIZADO');
  perform pg_temp.falla('e4', q, 'SOLO_DESPACHOS');
  perform pg_temp.falla('e1', format('select public.lab_listado_abrir(%L, %L, %L)', 'x', repeat('a', 64), '{"trabajadores":["E","E"]}'), 'CABECERAS_MAL_FORMADAS');
  perform pg_temp.falla('e1', format('select public.lab_listado_abrir(%L, %L, %L)', 'x', 'zz', '{"trabajadores":["E"]}'), 'FICHERO_SIN_NOMBRE_O_HUELLA');
end $$;

-- ═══ 2 · Un fichero con dos empresas, una sin abrir, ceros, repetidos y dudas ═══
do $$
declare v uuid; r jsonb; t jsonb; v2 uuid; e public.employees; n int; x text; v_antes text;
  filas jsonb := jsonb_build_array(
    pg_temp.fila(3, '{"Cód. Emp.":"12","Cód. Trab.":"1","Quién":"Ana Inventada","D.N.I.":"00000000-T","Desde":"01/03/2024","Centro":"Obrador","SS":"280000000097","Cuenta":"ES00 9999","Tipo ctto":"100","Horas":"30","Otra cosa":"azul"}'),
    pg_temp.fila(4, '{"Cód. Emp.":"0012","Cód. Trab.":"2","Quién":"Beto Inventado","D.N.I.":"12345678Z","Desde":"45292","Hasta":"2025-06-30","Centro":"Tienda"}'),
    pg_temp.fila(5, '{"Cód. Emp.":"7.0","Cód. Trab.":"0001","Quién":"Ana Inventada","D.N.I.":"T","Desde":"2025-01-01"}'),
    pg_temp.fila(6, '{"Cód. Emp.":"300","Cód. Trab.":"5","Quién":"Caro Inventada","Desde":"2025-01-01"}'),
    pg_temp.fila(7, '{"Cód. Emp.":"999","Cód. Trab.":"5","Quién":"Dani Inventado"}'),
    pg_temp.fila(8, '{"Cód. Emp.":"12","Cód. Trab.":"1","Quién":"Ana Inventada","D.N.I.":"00000000-T","Desde":"01/03/2024","Centro":"Obrador","SS":"280000000097","Cuenta":"ES00 9999","Tipo ctto":"100","Horas":"30","Otra cosa":"azul"}'),
    pg_temp.fila(9, '{"Quién":"TOTAL 6"}'),
    pg_temp.fila(10, '{"Cód. Emp.":"7","Cód. Trab.":"20","Quién":"Eva Inventada","D.N.I.":"11111111H","Desde":"2025-01-01"}'),
    pg_temp.fila(11, '{"Cód. Emp.":"7","Cód. Trab.":"21","Quién":"Eva Inventada","D.N.I.":"11111111H","Desde":"2026-01-01"}'),
    pg_temp.fila(12, '{"Cód. Emp.":"7","Cód. Trab.":"30","Quién":"Fran Inventado","D.N.I.":"22222222J","Desde":"2024-01-01","Hasta":"2024-12-31"}'),
    pg_temp.fila(13, '{"Cód. Emp.":"7","Cód. Trab.":"30","Quién":"Fran Inventado","D.N.I.":"22222222J","Desde":"2025-02-01","Tipo ctto":"999 RARO"}'),
    pg_temp.fila(14, '{"Cód. Emp.":"7","Cód. Trab.":"40","Quién":"Gema Inventada","D.N.I.":"33333333P","Desde":"31/02/2025"}'),
    pg_temp.fila(15, '{"Cód. Emp.":"7","Cód. Trab.":"41","Quién":"Hugo Uno","D.N.I.":"12345678Z","Desde":"2025-01-01"}'),
    pg_temp.fila(16, '{"Cód. Emp.":"7","Cód. Trab.":"41","Quién":"Hugo Dos","D.N.I.":"00000000T","Desde":"2025-03-01"}'));
begin
  v := pg_temp.traer('e1', 'uno', filas);
  perform pg_temp.igual('2 · el lote no es de ninguna empresa', (select company_id::text || formato from public.lab_import_lote where id = v), null);
  v_antes := pg_temp.fichas();
  r := pg_temp.ensayar('e1', v);
  perform pg_temp.igual('2 · ensayar no escribe en fichas', pg_temp.fichas(), v_antes);
  perform pg_temp.igual('2 · resumen', r ->> 'acciones', jsonb_build_object('crear', 5, 'completar', 1, 'igual', 0, 'espera_empresa', 1, 'duda', 5, 'ignorar', 2)::text);
  perform pg_temp.igual('2 · suma las filas', (select sum(value::int) from jsonb_each_text(r -> 'acciones'))::text, r ->> 'filas');
  perform pg_temp.igual('2 · acciones', (select string_agg(fila_n || accion, ' ' order by fila_n) from public.lab_import_fila where lote_id = v),
    '3crear 4crear 5crear 6espera_empresa 7duda 8ignorar 9ignorar 10duda 11duda 12completar 13crear 14crear 15duda 16duda');
  if pg_temp.msg(v, 3) not like '%IBAN%no se guarda%' or pg_temp.msg(v, 5) not like '%NIF T no es correcto%' or pg_temp.msg(v, 14) not like '%31/02/2025%' or pg_temp.msg(v, 13) not like '%999%catálogo%' then
    raise exception 'PRUEBA LAB3b · avisos: % | % | % | %', pg_temp.msg(v, 3), pg_temp.msg(v, 5), pg_temp.msg(v, 14), pg_temp.msg(v, 13);
  end if;
  perform pg_temp.igual('2 · centro sin casar', r #>> '{centros_sin_casar,0,centro}', 'Tienda');
  -- Con otro resumen, se niega.
  perform pg_temp.falla('e1', format('select public.lab_listado_aplicar(%L, %L)', v, r || '{"huella":"otra"}'), 'RESUMEN_CAMBIADO');
  perform pg_temp.falla('e1', format('select public.lab_listado_aplicar(%L, %L)', v, '{}'), 'RESUMEN_CAMBIADO');
  -- Otra cuenta y un limitado: ni lo ven ni lo tocan.
  perform pg_temp.falla('e3', format('select public.lab_listado_ensayar(%L)', v), 'NO_AUTORIZADO');
  perform pg_temp.falla('e2', format('select public.lab_listado_aplicar(%L, %L)', v, r), 'NO_AUTORIZADO');
  perform pg_temp.igual('2 · otra cuenta no ve sus filas', pg_temp.como('e3', 'select to_jsonb(count(*)) from public.lab_import_fila')::text, '0');
  perform pg_temp.igual('2 · un limitado no ve sus filas', pg_temp.como('e2', 'select to_jsonb(count(*)) from public.lab_import_fila')::text, '0');
  perform pg_temp.igual('2 · el administrador las ve', pg_temp.como('e1', 'select to_jsonb(count(*)) from public.lab_import_fila')::text, '14');
  perform pg_temp.falla('e1', 'update public.lab_import_fila set accion = null returning to_jsonb(1)', 'permission denied');
  -- El importador del paquete no reconoce un listado.
  perform pg_temp.falla('e1', format('select public.lab_volcar_lote(%L)', v), 'LOTE_NO_LEIDO');
  perform pg_temp.falla('e1', format('select public.lab_import_cargar_filas(%L, %L, 1, %L)', v, 'trabajadores', '[{"a":"b"}]'), 'LOTE_NO_LEIDO');

  t := pg_temp.aplicar('e1', v, r);
  perform pg_temp.igual('2 · creadas', concat_ws('/', t ->> 'creadas', t ->> 'empresas', t ->> 'completadas', t ->> 'esperan', t ->> 'dudas'), '5/2/1/1/5');
  select x1.* into e from public.employees x1 join public.lab_persona p on p.employee_id = x1.id where p.company_id = pg_temp.i('c1') and p.codigo_cegid = '1';
  perform pg_temp.igual('2 · Ana en A', concat_ws('/', e.name, e.dni, e.company_id = pg_temp.i('c1'), e.location_id = pg_temp.i('91'), e.active, e.start_date, e.weekly_hours, e.salary, e.account_id = pg_temp.i('a0')), 'Ana Inventada/00000000T/t/t/t/2024-03-01/30/t');
  perform pg_temp.igual('2 · su IBAN malo no se guarda', (select iban from public.lab_persona where employee_id = e.id), null);
  select x1.* into e from public.employees x1 where x1.name = 'Beto Inventado';
  perform pg_temp.igual('2 · Beto, de baja y sin jornada inventada', concat_ws('/', e.active, e.end_date, e.start_date, coalesce(e.weekly_hours::text, 'nula'), coalesce(e.contracted_hours_week::text, 'nula'), coalesce(e.salary::text, 'nulo'), coalesce(e.location_id::text, 'sin centro')), 'f/2025-06-30/2024-01-01/nula/nula/nulo/sin centro');
  perform pg_temp.igual('2 · su contrato, cerrado', (select fecha_baja::text from public.lab_contrato where employee_id = e.id), '2025-06-30');
  perform pg_temp.igual('2 · Fran, dos contratos', (select string_agg(concat_ws(' ', k.numero, k.fecha_alta, coalesce(k.fecha_baja::text, '-'), coalesce(k.clave, '-')), ' | ' order by k.fecha_alta) from public.lab_contrato k join public.employees x1 on x1.id = k.employee_id where x1.name = 'Fran Inventado'), 's/n 2 2024-01-01 2024-12-31 - | s/n 2025-02-01 - 999');
  perform pg_temp.igual('2 · Gema, sin fecha y sin contrato', (select count(*)::text from public.lab_contrato k join public.employees x1 on x1.id = k.employee_id where x1.name = 'Gema Inventada'), '0');
  perform pg_temp.igual('2 · nadie con acceso, cuota, curso ni aviso', pg_temp.intocable(), current_setting('lab3b.intocable'));

  -- Otra vez: nada que hacer.
  v_antes := pg_temp.fichas();
  r := pg_temp.ensayar('e1', v);
  perform pg_temp.igual('2 · otra vez, 0 cambios', concat_ws('/', r #>> '{acciones,crear}', r #>> '{acciones,completar}', r #>> '{acciones,igual}'), '0/0/6');
  perform pg_temp.aplicar('e1', v, r);
  perform pg_temp.igual('2 · aplicar otra vez no cambia nada', pg_temp.fichas(), v_antes);
  -- El mismo fichero abre el mismo lote. Otro fichero con lo mismo, 0 cambios, y se acuerda de las columnas.
  perform pg_temp.igual('2 · mismo fichero, mismo lote', pg_temp.traer('e1', 'uno', filas)::text, v::text);
  t := pg_temp.como('e1', format('select public.lab_listado_abrir(%L, %L, %L)', 'b.xlsx', md5('dos') || md5('dos'), (select cabeceras from public.lab_import_lote where id = v)));
  perform pg_temp.igual('2 · recuerda las columnas', concat_ws('/', t ->> 'recordado', t #>> '{mapeo,trabajadores,Quién}'), 'true/nombre');
  v2 := pg_temp.traer('e1', 'dos', filas);
  r := pg_temp.ensayar('e1', v2);
  perform pg_temp.igual('2 · otro fichero igual, 0 cambios', concat_ws('/', r #>> '{acciones,crear}', r #>> '{acciones,completar}', r #>> '{acciones,igual}'), '0/0/6');
  t := pg_temp.como('e1', format('select public.lab_listado_deshacer(%L)', v2));
  perform pg_temp.igual('2 · sin traer a nadie, se descarta', (t ->> 'estado') || (select count(*) from public.lab_import_fila where lote_id = v2), 'descartado0');

  -- Se abre la empresa que faltaba: se vuelve a ensayar, sin subir nada.
  perform pg_temp.igual('2 · nadie espera a una ya abierta', pg_temp.como('e1', 'select to_jsonb(count(*)) from public.lab_listado_esperan()')::text, '0');
  insert into public.company (id, account_id, legal_name, tax_id) values (pg_temp.i('c5'), pg_temp.i('a0'), 'Cliente Sin Abrir Inventado', 'B00000555');
  update public.conta_despacho_empresa set company_id = pg_temp.i('c5') where account_id = pg_temp.i('a0') and codigo = '300';
  perform pg_temp.igual('2 · ya hay quien espera', pg_temp.como('e1', 'select to_jsonb(x) from public.lab_listado_esperan() x') ->> 'trabajadores', '1');
  perform pg_temp.igual('2 · a otro no se le dice', pg_temp.como('e3', 'select to_jsonb(count(*)) from public.lab_listado_esperan()')::text, '0');
  r := pg_temp.ensayar('e1', v); t := pg_temp.aplicar('e1', v, r);
  perform pg_temp.igual('2 · entra la que esperaba', t ->> 'creadas', '1');

  -- Deshacer todo: como al principio.
  t := pg_temp.como('e1', format('select public.lab_listado_deshacer(%L)', v));
  perform pg_temp.igual('2 · deshacer', concat_ws('/', t ->> 'borradas', jsonb_array_length(t -> 'sin_deshacer')), '6/0');
  perform pg_temp.igual('2 · todo como al principio', pg_temp.fichas(), current_setting('lab3b.inicial'));
  perform pg_temp.igual('2 · y lo intocable', pg_temp.intocable(), current_setting('lab3b.intocable'));
end $$;

-- ═══ 3 · Fichas que ya están: rellenar, no pisar, elegir ═══
insert into public.employees (id, account_id, company_id, name, dni, active, start_date, phone) values
  (pg_temp.i('11'), pg_temp.i('a0'), pg_temp.i('c1'), 'Ana Con Otro Nombre', '00000000T', true, '2024-03-01', ''),
  (pg_temp.i('12'), pg_temp.i('a0'), pg_temp.i('c1'), 'Beto Inventado', '12345678Z', true, '2023-01-01', '600000000'),
  (pg_temp.i('13'), pg_temp.i('a0'), pg_temp.i('c1'), 'Iris Inventada', '', true, null, ''),
  (pg_temp.i('14'), pg_temp.i('a0'), pg_temp.i('c1'), 'Juan Inventado', '33333333P', true, '2020-01-01', '');
insert into public.lab_persona (employee_id, account_id, codigo_cegid) values (pg_temp.i('12'), pg_temp.i('a0'), '0002'), (pg_temp.i('14'), pg_temp.i('a0'), '4');
insert into public.lab_contrato (id, account_id, employee_id, numero, fecha_alta) values (pg_temp.i('22'), pg_temp.i('a0'), pg_temp.i('12'), '1', '2023-01-01');
do $$
declare v uuid; r jsonb; t jsonb; v_antes text := pg_temp.fichas();
  filas jsonb := jsonb_build_array(
    pg_temp.fila(1, '{"Cód. Emp.":"12","Cód. Trab.":"1","Quién":"Ana Inventada","D.N.I.":"0T","Desde":"01/03/2024","Tipo ctto":"100"}'),
    pg_temp.fila(2, '{"Cód. Emp.":"12","Cód. Trab.":"2","Quién":"BETO INVENTADO","D.N.I.":"12345678Z","Desde":"2024-05-01","Hasta":"2025-01-31"}'),
    pg_temp.fila(3, '{"Cód. Emp.":"12","Cód. Trab.":"3","Quién":"Iris Inventada","D.N.I.":"11111111H","Desde":"2025-01-01"}'),
    pg_temp.fila(4, '{"Cód. Emp.":"12","Cód. Trab.":"9","Quién":"Juan Inventado","D.N.I.":"33333333P","Desde":"2020-01-01"}'),
    pg_temp.fila(5, '{"Cód. Emp.":"12","Cód. Trab.":"4","Quién":"Karla Inventada","D.N.I.":"22222222J","Desde":"2020-01-01"}'));
begin
  filas := jsonb_set(filas, '{0,datos,D.N.I.}', '"00000000T"');
  v := pg_temp.traer('e1', 'tres', filas);
  r := pg_temp.ensayar('e1', v);
  perform pg_temp.igual('3 · acciones', (select string_agg(fila_n || accion, ' ' order by fila_n) from public.lab_import_fila where lote_id = v), '1completar 2igual 3duda 4duda 5duda');
  perform pg_temp.igual('3 · diferencias de Beto', (select string_agg(x ->> 'campo', ' ' order by x ->> 'campo') from public.lab_import_fila f, jsonb_array_elements(f.plan -> 'diferencias') x where f.lote_id = v and f.fila_n = 2),
    'employees.situacion employees.start_date lab_contrato.nuevo');
  -- Se elige: Beto está de baja y su alta es la de Cegid; Iris es otra persona.
  perform pg_temp.como('e1', format('select public.lab_listado_elegir(%L, %L, null, %L)', v, (select id from public.lab_import_fila where lote_id = v and fila_n = 2), '{employees.situacion,employees.start_date}'));
  perform pg_temp.como('e1', format('select public.lab_listado_elegir(%L, %L, %L)', v, (select id from public.lab_import_fila where lote_id = v and fila_n = 3), 'crear'));
  perform pg_temp.falla('e1', format('select public.lab_listado_aplicar(%L, %L)', v, r), 'RESUMEN_CAMBIADO');
  r := pg_temp.ensayar('e1', v); t := pg_temp.aplicar('e1', v, r);
  perform pg_temp.igual('3 · hechas', concat_ws('/', t ->> 'creadas', t ->> 'completadas', t ->> 'dudas'), '1/2/2');
  perform pg_temp.igual('3 · Ana conserva su nombre y gana su código y contrato', (select concat_ws('/', e.name, p.codigo_cegid, k.clave, k.fecha_alta) from public.employees e join public.lab_persona p on p.employee_id = e.id join public.lab_contrato k on k.employee_id = e.id where e.id = pg_temp.i('11')), 'Ana Con Otro Nombre/1/100/2024-03-01');
  perform pg_temp.igual('3 · Beto, de baja', (select concat_ws('/', active, end_date, start_date, phone) from public.employees where id = pg_temp.i('12')), 'f/2025-01-31/2024-05-01/600000000');
  perform pg_temp.igual('3 · con un solo contrato', (select count(*)::text from public.lab_contrato where employee_id = pg_temp.i('12')), '1');
  perform pg_temp.igual('3 · queda en su historial', (select string_agg(campo, ' ' order by campo) from public.lab_cambio where employee_id = pg_temp.i('12')), 'active start_date');
  t := pg_temp.como('e1', format('select public.lab_listado_deshacer(%L)', v));
  perform pg_temp.igual('3 · deshacer', concat_ws('/', t ->> 'borradas', jsonb_array_length(t -> 'sin_deshacer')), '1/0');
  perform pg_temp.igual('3 · todo como estaba', pg_temp.fichas(), v_antes);

  -- Deshacer con la ficha tocada y con un fichaje: se dice y se deja.
  v := pg_temp.traer('e1', 'cuatro', jsonb_build_array(
    pg_temp.fila(1, '{"Cód. Emp.":"7","Cód. Trab.":"1","Quién":"Lola Inventada","Desde":"2025-01-01"}'), pg_temp.fila(2, '{"Cód. Emp.":"7","Cód. Trab.":"2","Quién":"Manu Inventado","Desde":"2025-01-01"}'),
    pg_temp.fila(3, '{"Cód. Emp.":"7","Cód. Trab.":"3","Quién":"Noa Inventada","Desde":"2025-01-01"}'), pg_temp.fila(4, '{"Cód. Emp.":"12","Cód. Trab.":"1","Quién":"Ana Con Otro Nombre","D.N.I.":"00000000T","Desde":"2024-03-01","SS":"280000000097"}')));
  perform pg_temp.aplicar('e1', v, pg_temp.ensayar('e1', v));
  update public.employees set phone = '611111111' where name = 'Lola Inventada';
  insert into public.clock_entries (account_id, employee_id, type, datetime, real_datetime) select account_id, id, 'entrada', '2026-11-02 09:00+01', '2026-11-02 09:00+01' from public.employees where name = 'Manu Inventado';
  update public.lab_persona set naf = '280000000194' where employee_id = pg_temp.i('11');
  t := pg_temp.como('e1', format('select public.lab_listado_deshacer(%L)', v));
  perform pg_temp.igual('3 · se quita solo la que nadie ha tocado', t ->> 'borradas', '1');
  perform pg_temp.igual('3 · las otras se dicen', (select string_agg((x ->> 'nombre') || ': ' || (x ->> 'porque'), ' ' order by x ->> 'nombre') from jsonb_array_elements(t -> 'sin_deshacer') x), 'Ana Con Otro Nombre: Se ha cambiado después. Lola Inventada: Se ha cambiado después. Manu Inventado: Ya se ha usado (clock_entries).');
  perform pg_temp.igual('3 · siguen sus contratos', (select count(*)::text from public.lab_contrato k join public.employees e on e.id = k.employee_id where e.name in ('Lola Inventada', 'Manu Inventado')), '2');
end $$;

-- ═══ 4 · Listado de contratos aparte, centro puesto después y permisos del despacho ═══
do $$
declare v uuid; r jsonb; e uuid;
begin
  v := pg_temp.traer('e1', 'cinco', jsonb_build_array(pg_temp.fila(1, '{"Cód. Emp.":"12","Cód. Trab.":"50","Quién":"Olga Inventada","Desde":"2025-01-01"}'),
    pg_temp.fila(1, '{"E":"12","T":"50","N":"1","Ini":"2023-01-01","Fin real":"2023-12-31","Tipo":"402"}', 'contratos'), pg_temp.fila(2, '{"E":"12","T":"50","N":"2","Ini":"2025-01-01","Tipo":"100"}', 'contratos'),
    pg_temp.fila(3, '{"E":"12","T":"77","N":"1","Ini":"2025-01-01"}', 'contratos')), true);
  r := pg_temp.ensayar('e1', v);
  perform pg_temp.igual('4 · contratos', (select string_agg(hoja || fila_n || accion, ' ' order by hoja desc, fila_n) from public.lab_import_fila where lote_id = v), 'trabajadores1crear contratos1completar contratos2completar contratos3duda');
  perform pg_temp.aplicar('e1', v, r);
  r := pg_temp.ensayar('e1', v);
  perform pg_temp.igual('4 · otra vez, 0 cambios', concat_ws('/', r #>> '{acciones,crear}', r #>> '{acciones,completar}', r #>> '{acciones,igual}', r #>> '{acciones,duda}'), '0/0/3/1');
  select id into e from public.employees where name = 'Olga Inventada';
  perform pg_temp.igual('4 · sus dos contratos', (select string_agg(concat_ws(' ', fecha_alta, coalesce(fecha_baja::text, '-'), clave), ' | ' order by fecha_alta) from public.lab_contrato where employee_id = e), '2023-01-01 2023-12-31 402 | 2025-01-01 - 100');
  -- Un contrato que entró sin número lo recibe de otro listado, sin duplicarse.
  v := pg_temp.traer('e1', 'cinco bis', jsonb_build_array(pg_temp.fila(1, '{"Cód. Emp.":"12","Cód. Trab.":"51","Quién":"Pepa Inventada","Desde":"2025-01-01"}')));
  perform pg_temp.aplicar('e1', v, pg_temp.ensayar('e1', v));
  v := pg_temp.traer('e1', 'cinco ter', jsonb_build_array(pg_temp.fila(1, '{"E":"12","T":"51","N":"1","Ini":"2023-01-01","Fin real":"2023-12-31"}', 'contratos'), pg_temp.fila(2, '{"E":"12","T":"51","N":"2","Ini":"2025-01-01"}', 'contratos')), true);
  perform pg_temp.aplicar('e1', v, pg_temp.ensayar('e1', v));
  perform pg_temp.igual('4 · el número llega después', (select string_agg(numero || ' ' || fecha_alta, ' | ' order by fecha_alta) from public.lab_contrato k join public.employees x on x.id = k.employee_id where x.name = 'Pepa Inventada'), '1 2023-01-01 | 2 2025-01-01');
  -- Los dos avisos de alta (trg_assign_onboarding_training_on_employee_insert y trg_assign_onboarding_training_on_employee_update).
  -- Ponerle centro y puesto después: sigue sin cursos. Un centro de otra empresa, no.
  update public.employees set location_id = pg_temp.i('91') where id = e;
  update public.employees set position = 'Dependienta' where id = e;
  perform pg_temp.igual('4 · sin cursos al ponerle centro y puesto', (select count(*)::text from public.training_path_progress where employee_id = e), '0');
  -- En Folvy, los cursos de bienvenida siguen igual.
  insert into public.employees (id, account_id, location_id, name) values (pg_temp.i('31'), pg_temp.i('f0'), pg_temp.i('92'), 'Camarera Inventada');
  perform pg_temp.igual('4 · en Folvy, su itinerario', (select count(distinct path_id)::text from public.training_path_progress where employee_id = pg_temp.i('31') and path_id = pg_temp.i('71')), '1');
  perform pg_temp.igual('4 · el despacho sigue siendo solo de Sumied', public._acc_trabaja_en_folvy(pg_temp.i('e2'))::text, 'false');
  begin
    insert into public.lab_persona (employee_id, account_id, codigo_cegid) values (pg_temp.i('13'), pg_temp.i('a0'), '0050');
    raise exception 'FALLA: dos personas con el mismo código en una empresa';
  exception when unique_violation then raise notice 'ok · el código no se repite en una empresa'; end;
end $$;

-- ═══ 4b · Sin códigos: la empresa y el trabajador, por su NIF ═══
do $$
declare v uuid; r jsonb; n int;
  cab jsonb := '{"trabajadores":["NIF empresa","Emp","NIF","Código","Nombre","Alta"]}';
  map jsonb := '{"trabajadores":{"NIF empresa":"empresa_nif","Emp":"empresa_codigo","NIF":"nif","Código":"trabajador_codigo","Nombre":"nombre","Alta":"alta"}}';
begin
  insert into public.company (id, account_id, legal_name, tax_id) values (pg_temp.i('c6'), pg_temp.i('a0'), 'Empresa Sin Código Inventada', 'B00000666');
  insert into public.conta_despacho_empresa (account_id, codigo, company_id) values (pg_temp.i('a0'), null, pg_temp.i('c6')) on conflict do nothing;
  update public.conta_despacho_empresa set codigo = null where account_id = pg_temp.i('a0') and company_id = pg_temp.i('c6');
  v := (pg_temp.como('e1', format('select public.lab_listado_abrir(%L, %L, %L, %L)', 'x', md5('nif') || md5('nif'), cab, 'conexion')) ->> 'id')::uuid;
  perform pg_temp.falla('e1', format('select public.lab_listado_mapear(%L, %L)', v, '{"trabajadores":{"Nombre":"nombre","Emp":"empresa_codigo"}}'), 'FALTA_POR_DECIR: trabajadores · Código del trabajador o NIF del trabajador');
  perform pg_temp.como('e1', format('select public.lab_listado_mapear(%L, %L)', v, map));
  perform pg_temp.como('e1', format('select public.lab_listado_cargar(%L, %L)', v, jsonb_build_array(
    pg_temp.fila(1, '{"NIF empresa":"B-00000666","NIF":"12345678Z","Nombre":"Quique Inventado"}'),
    pg_temp.fila(2, '{"NIF empresa":"B00000222","NIF":"33333333P","Nombre":"Rita Inventada","Alta":"2025-01-01"}'),
    pg_temp.fila(3, '{"Emp":"7","NIF":"33333333P","Código":"0088","Nombre":"Rita Inventada","Alta":"2024-01-01"}'),
    pg_temp.fila(4, '{"NIF empresa":"B00000666","Nombre":"Sin Nada"}'), pg_temp.fila(5, '{"NIF":"12345678Z","Nombre":"Sin Empresa"}'),
    pg_temp.fila(6, '{"Emp":"44","NIF empresa":"B00000222","NIF":"22222222J","Nombre":"Con Otro Código"}'),
    pg_temp.fila(7, '{"Emp":"45","NIF empresa":"B00000666","NIF":"22222222J","Nombre":"Sara Inventada"}'))));
  r := pg_temp.ensayar('e1', v);
  perform pg_temp.igual('4b · por NIF', (select string_agg(fila_n || accion, ' ' order by fila_n) from public.lab_import_fila where lote_id = v), '1crear 2crear 3completar 4duda 5duda 6duda 7crear');
  perform pg_temp.aplicar('e1', v, r);
  perform pg_temp.igual('4b · Quique, sin fecha y sin contrato', (select concat_ws('/', coalesce(e.start_date::text, 'sin fecha'), e.company_id = pg_temp.i('c6'), (select count(*) from public.lab_contrato k where k.employee_id = e.id)) from public.employees e where e.name = 'Quique Inventado'), 'sin fecha/t/0');
  perform pg_temp.igual('4b · Rita, una ficha y dos contratos', (select count(distinct e.id) || '/' || count(k.id) from public.employees e left join public.lab_contrato k on k.employee_id = e.id where e.name = 'Rita Inventada'), '1/2');
  r := pg_temp.ensayar('e1', v);
  perform pg_temp.igual('4b · otra vez, 0 cambios', concat_ws('/', r #>> '{acciones,crear}', r #>> '{acciones,completar}'), '0/0');
  -- El código llega después: la misma ficha.
  v := (pg_temp.como('e1', format('select public.lab_listado_abrir(%L, %L, %L)', 'y', md5('nif2') || md5('nif2'), cab)) ->> 'id')::uuid;
  perform pg_temp.como('e1', format('select public.lab_listado_mapear(%L, %L)', v, map));
  perform pg_temp.como('e1', format('select public.lab_listado_cargar(%L, %L)', v, jsonb_build_array(pg_temp.fila(1, '{"NIF empresa":"B00000666","NIF":"12345678Z","Código":"9","Nombre":"Quique Inventado","Alta":"2025-01-01"}'))));
  perform pg_temp.aplicar('e1', v, pg_temp.ensayar('e1', v));
  perform pg_temp.igual('4b · el código llega después', (select string_agg(concat_ws('/', p.codigo_cegid, e.start_date, (select count(*) from public.lab_contrato k where k.employee_id = e.id)), ' ') from public.employees e join public.lab_persona p on p.employee_id = e.id where e.name = 'Quique Inventado'), '9/2025-01-01/1');
end $$;

-- ═══ 4c · Lo raro que puede traer un fichero (revisión independiente) ═══
do $$
declare q text;
begin
  perform pg_temp.igual('4c · códigos', (select string_agg(coalesce(public._lab_cod(c), '-'), ' ' order by n) from unnest(array['0012', '12.0', '12,00', '1.000', '12.000', '1.000,00', '000', 'A-07', '1.5', '']) with ordinality x(c, n)), '12 12 12 1000 12000 1000 0 A-07 1.5 -');
  perform pg_temp.igual('4c · fechas', (select string_agg(coalesce(public._lab_listado_fecha(c)::text, '-'), ' ' order by n) from unnest(array['01/03/2024', '1-3-2024', '2024-03-01T00:00:00', '20240301', '01032024', '45352', '00/00/0000', '31/12/9999', '2024', '010324', '32/01/2024', 'ayer']) with ordinality x(c, n)),
    '2024-03-01 2024-03-01 2024-03-01 2024-03-01 2024-03-01 2024-03-01 - - - - - -');
  perform pg_temp.igual('4c · números', concat_ws(' ', public._lab_listado_num('18.000 €', true), public._lab_listado_num('1.234.567', true), public._lab_listado_num('18.000,50', true), public._lab_listado_num('18000', true), public._lab_listado_num('0.500', false), public._lab_listado_num('37,5 h', false), coalesce(public._lab_listado_num('medio', false)::text, '-')), '18000 1234567 18000.50 18000 0.500 37.5 -');
  -- Una fecha «vacía» no es una fecha ni un aviso.
  perform pg_temp.igual('4c · sin fecha', public._lab_listado_leer('{"a":"00/00/0000","b":"31/12/9999","c":"-","d":"ayer"}', '{"a":"baja","b":"contrato_fin","c":"nacimiento","d":"alta"}')::text, '{"alta": "ayer"}');
end $$;
do $$
declare v uuid; r jsonb; ana uuid; bea uuid; n int;
begin
  -- Un total, o una fila sin empresa, con hoja de contratos: se dice en su fila y el resto sigue. El mismo número de contrato con dos fechas, y otro NIF en la otra hoja: dudas.
  insert into public.employees (id, account_id, company_id, name, dni) values (pg_temp.i('41'), pg_temp.i('a0'), pg_temp.i('c1'), 'Fina Inventada', '');
  insert into public.lab_persona (employee_id, account_id, codigo_cegid) values (pg_temp.i('41'), pg_temp.i('a0'), '61');
  v := pg_temp.traer('e1', 'raro 1', jsonb_build_array(
    pg_temp.fila(1, '{"Quién":"TOTAL"}'), pg_temp.fila(2, '{"Cód. Emp.":"12","Quién":"Sin Código"}'),
    pg_temp.fila(3, '{"Cód. Emp.":"12","Cód. Trab.":"60","Quién":"Ana Editada","Desde":"2025-01-01","Hasta":"00/00/0000"}'),
    pg_temp.fila(4, '{"Cód. Emp.":"12","Cód. Trab.":"61","Quién":"Fina Inventada","Desde":"2025-01-01"}'),
    pg_temp.fila(5, '{"Cód. Emp.":"12","Cód. Trab.":"62","Quién":"Gil Inventado","Desde":"2025-01-01"}'),
    pg_temp.fila(1, '{"E":"12","T":"62","N":"1","Ini":"2024-01-01"}', 'contratos'), pg_temp.fila(2, '{"E":"12","T":"62","N":"01","Ini":"2025-01-01"}', 'contratos')), true);
  perform pg_temp.falla('e1', format('select public.lab_listado_ensayar(%L, 8)', v), 'FALTAN_FILAS');
  r := pg_temp.como('e1', format('select public.lab_listado_ensayar(%L, 7)', v));
  perform pg_temp.igual('4c · un total no para nada', (select string_agg(left(hoja, 1) || fila_n || accion, ' ' order by hoja desc, fila_n) from public.lab_import_fila where lote_id = v), 't1ignorar t2duda t3crear t4completar t5crear c1duda c2duda');
  perform pg_temp.aplicar('e1', v, r);
  select id into ana from public.employees where name = 'Ana Editada';
  perform pg_temp.igual('4c · 00/00/0000 no es una baja', (select concat_ws('/', active, end_date) from public.employees where id = ana), 't');
  -- Deshacer mira a quién trajo cada fila, aunque después se aparte o ya no case.
  update public.employees set phone = '600111222' where id = ana;
  update public.employees set company_id = pg_temp.i('c2') where name = 'Gil Inventado';
  perform pg_temp.como('e1', format('select public.lab_listado_elegir(%L, %L, %L)', v, (select id from public.lab_import_fila where lote_id = v and hoja = 'trabajadores' and fila_n = 3), 'ignorar'));
  perform pg_temp.como('e1', format('select public.lab_listado_elegir(%L, %L, %L)', v, (select id from public.lab_import_fila where lote_id = v and hoja = 'trabajadores' and fila_n = 4), 'ignorar'));
  perform pg_temp.ensayar('e1', v);
  perform pg_temp.igual('4c · quien cambió de empresa no se crea otra vez', pg_temp.accion(v, 5), 'duda');
  r := pg_temp.como('e1', format('select public.lab_listado_deshacer(%L)', v));
  perform pg_temp.igual('4c · la editada se queda y se dice', concat_ws('/', (select count(*) from public.employees where id = ana), (select string_agg(x ->> 'nombre', ',' order by x ->> 'nombre') from jsonb_array_elements(r -> 'sin_deshacer') x)), '1/Ana Editada,Gil Inventado');
  perform pg_temp.igual('4c · a la ficha previa se le quita su contrato', (select count(*)::text from public.lab_contrato where employee_id = pg_temp.i('41')), '0');
  perform pg_temp.igual('4c · solo quedan las filas de quien no se ha deshecho', (select string_agg(fila_n::text, ' ' order by fila_n) from public.lab_import_fila where lote_id = v), '3 5');
end $$;
do $$
declare v uuid; r jsonb; e uuid;
begin
  -- La misma ficha por su código y por su NIF; un código con el NIF de otra ficha; dos con el mismo nombre; otro NIF en la otra hoja.
  insert into public.employees (id, account_id, company_id, name, dni) values (pg_temp.i('42'), pg_temp.i('a0'), pg_temp.i('c2'), 'Hugo Inventado', '11111111H'), (pg_temp.i('43'), pg_temp.i('a0'), pg_temp.i('c2'), 'Ines Inventada', '');
  insert into public.lab_persona (employee_id, account_id, codigo_cegid) values (pg_temp.i('42'), pg_temp.i('a0'), '71'), (pg_temp.i('43'), pg_temp.i('a0'), '72');
  v := pg_temp.traer('e1', 'raro 2', jsonb_build_array(
    pg_temp.fila(1, '{"Cód. Emp.":"7","Cód. Trab.":"71","Quién":"Hugo Inventado","Desde":"2025-01-01"}'), pg_temp.fila(2, '{"Cód. Emp.":"7","D.N.I.":"11111111H","Quién":"Hugo Inventado","Desde":"2025-01-01"}'),
    pg_temp.fila(3, '{"Cód. Emp.":"7","Cód. Trab.":"74","Quién":"Juana Inventada"}'), pg_temp.fila(4, '{"Cód. Emp.":"7","Cód. Trab.":"75","Quién":"JUANA INVENTADA"}'),
    pg_temp.fila(5, '{"Cód. Emp.":"7","Cód. Trab.":"1.000","Quién":"Kiko Inventado"}'), pg_temp.fila(6, '{"Cód. Emp.":"7","Cód. Trab.":"1","Quién":"Luz Inventada"}')));
  r := pg_temp.ensayar('e1', v);
  perform pg_temp.igual('4c · la misma ficha por dos caminos (y el 1.000 no es el 1, que ya está)', (select string_agg(fila_n || accion, ' ' order by fila_n) from public.lab_import_fila where lote_id = v), '1duda 2duda 3crear 4crear 5crear 6igual');
  perform pg_temp.igual('4c · el mismo nombre, se avisa', (pg_temp.msg(v, 3) like '%mismo nombre%' and pg_temp.msg(v, 4) like '%mismo nombre%' and pg_temp.msg(v, 5) not like '%mismo nombre%')::text, 'true');
  v := pg_temp.traer('e1', 'raro 3', jsonb_build_array(pg_temp.fila(1, '{"Cód. Emp.":"7","Cód. Trab.":"72","D.N.I.":"11111111H","Quién":"Ines Inventada"}')));
  perform pg_temp.ensayar('e1', v);
  perform pg_temp.igual('4c · ese NIF es de otra ficha', pg_temp.accion(v, 1), 'duda');

  -- Un código, una persona: se dice con su nombre, y al cambiar de empresa no choca.
  begin update public.lab_persona set codigo_cegid = '071' where employee_id = pg_temp.i('43'); raise exception 'FALLA: dos personas con el mismo código';
  exception when unique_violation then perform pg_temp.igual('4c · código de otra persona', sqlerrm, 'El código de Cegid 071 ya es de Hugo Inventado en esa empresa.'); end;
  insert into public.employees (id, account_id, company_id, name, dni) values (pg_temp.i('44'), pg_temp.i('a0'), pg_temp.i('c1'), 'Marta Inventada', '');
  insert into public.lab_persona (employee_id, account_id, codigo_cegid) values (pg_temp.i('44'), pg_temp.i('a0'), '71');
  update public.employees set company_id = pg_temp.i('c2') where id = pg_temp.i('44');
  perform pg_temp.igual('4c · cambiar de empresa', (select concat_ws('/', company_id = pg_temp.i('c2'), coalesce(codigo_cegid, 'sin código'), (select count(*) from public.lab_cambio h where h.employee_id = p.employee_id and h.campo = 'codigo_cegid')) from public.lab_persona p where employee_id = pg_temp.i('44')), 't/sin código/1');

  -- El centro, por empresa. Si ya tenía otro, se enseña y se elige.
  insert into public.locations (id, account_id, company_id, name) values (pg_temp.i('93'), pg_temp.i('a0'), pg_temp.i('c1'), 'Centro A2');
  update public.employees set location_id = pg_temp.i('91') where id = pg_temp.i('41');
  v := pg_temp.traer('e1', 'raro 4', jsonb_build_array(pg_temp.fila(1, '{"Cód. Emp.":"12","Cód. Trab.":"61","Quién":"Fina Inventada","Centro":"Tienda 9"}')));
  perform pg_temp.ensayar('e1', v);
  perform pg_temp.falla('e1', format('select public.lab_listado_centro(%L, %L, %L, %L)', v, pg_temp.i('c2'), 'Tienda 9', pg_temp.i('93')), 'CENTRO_DE_OTRA_EMPRESA');
  perform pg_temp.falla('e2', format('select public.lab_listado_centro(%L, %L, %L, %L)', v, pg_temp.i('c1'), 'Tienda 9', pg_temp.i('93')), 'NO_AUTORIZADO');
  perform pg_temp.como('e1', format('select public.lab_listado_centro(%L, %L, %L, %L)', v, pg_temp.i('c1'), 'Tienda 9', pg_temp.i('93')));
  perform pg_temp.ensayar('e1', v);
  perform pg_temp.igual('4c · otro centro, se enseña', (select plan #>> '{diferencias,0,hay}' || ' → ' || (plan #>> '{diferencias,0,viene}') from public.lab_import_fila where lote_id = v), 'Centro A → Centro A2');
  perform pg_temp.como('e1', format('select public.lab_listado_elegir(%L, %L, null, %L)', v, (select id from public.lab_import_fila where lote_id = v), '{employees.location_id}'));
  perform pg_temp.aplicar('e1', v, pg_temp.ensayar('e1', v));
  perform pg_temp.igual('4c · y si se elige, se cambia', (select location_id::text from public.employees where id = pg_temp.i('41')), pg_temp.i('93')::text);

  -- Traer dos veces el mismo listado (el número del contrato llega después) no impide deshacerlo.
  v := pg_temp.traer('e1', 'raro 5', jsonb_build_array(pg_temp.fila(1, '{"Cód. Emp.":"12","Cód. Trab.":"80","Quién":"Nora Inventada","Desde":"2025-01-01"}')), true);
  perform pg_temp.aplicar('e1', v, pg_temp.ensayar('e1', v));
  perform pg_temp.como('e1', format('select public.lab_listado_cargar(%L, %L)', v, jsonb_build_array(pg_temp.fila(1, '{"E":"12","T":"80","N":"5","Ini":"2025-01-01"}', 'contratos'))));
  perform pg_temp.aplicar('e1', v, pg_temp.ensayar('e1', v));
  perform pg_temp.igual('4c · su contrato ya tiene número', (select string_agg(k.numero, ',') from public.lab_contrato k join public.employees x on x.id = k.employee_id where x.name = 'Nora Inventada'), '5');
  r := pg_temp.como('e1', format('select public.lab_listado_deshacer(%L)', v));
  perform pg_temp.igual('4c · deshacer lo traído en dos veces', concat_ws('/', r ->> 'borradas', jsonb_array_length(r -> 'sin_deshacer')), '1/0');

  -- Una empresa nombrada en un listado se puede borrar.
  insert into public.company (id, account_id, legal_name, tax_id) values (pg_temp.i('c8'), pg_temp.i('a0'), 'Empresa Que Se Borra Inventada', 'B00000888');
  update public.lab_import_fila set company_id = pg_temp.i('c8') where id = (select id from public.lab_import_fila where account_id = pg_temp.i('a0') limit 1);
  delete from public.conta_despacho_empresa where company_id = pg_temp.i('c8');
  delete from public.company where id = pg_temp.i('c8');
  perform pg_temp.igual('4c · la empresa se borra', (select count(*)::text from public.company where id = pg_temp.i('c8')), '0');
end $$;

-- ═══ 5 · Dos mil filas ═══
-- Los segundos dependen de la máquina (27/12: traer 2.000, 4 s en local y 16 s en staging), así que el límite es el que importa: que quepa con
-- margen en los 55 s que tiene la función. Las búsquedas que comparaban todo con todo tardaban de 25 a 50 s en local, y aquí más de 100.
create function pg_temp.medir(p_huella text, p_desde int, p_filas int) returns numeric[] language plpgsql as $$
declare v uuid; r jsonb; t0 timestamptz; v_seg numeric[] := '{}'; g int;
begin
  v := pg_temp.traer('e1', p_huella, jsonb_build_array(pg_temp.fila(1, '{"Quién":"TOTAL"}')));
  for g in 0 .. (p_filas - 1) / 500 loop
    perform pg_temp.como('e1', format('select public.lab_listado_cargar(%L, %L)', v, (
      select jsonb_agg(pg_temp.fila(1 + n, jsonb_build_object('Cód. Emp.', case when n % 2 = 0 then '12' else '7' end, 'Cód. Trab.', p_desde + n, 'Quién', 'Persona Inventada ' || n, 'D.N.I.', 'INVENTADO' || (p_desde + n), 'Desde', '2025-01-01', 'Tipo ctto', '100')))
        from generate_series(g * 500 + 1, least((g + 1) * 500, p_filas)) n)));
  end loop;
  t0 := clock_timestamp(); r := pg_temp.ensayar('e1', v); v_seg := v_seg || extract(epoch from clock_timestamp() - t0)::numeric;
  t0 := clock_timestamp(); perform pg_temp.aplicar('e1', v, r); v_seg := v_seg || extract(epoch from clock_timestamp() - t0)::numeric;
  t0 := clock_timestamp(); r := pg_temp.ensayar('e1', v); v_seg := v_seg || extract(epoch from clock_timestamp() - t0)::numeric;
  perform pg_temp.igual('5 · ya estaban todas', r #>> '{acciones,igual}', p_filas::text);
  t0 := clock_timestamp(); r := pg_temp.como('e1', format('select public.lab_listado_deshacer(%L)', v)); v_seg := v_seg || extract(epoch from clock_timestamp() - t0)::numeric;
  perform pg_temp.igual('5 · deshechas', r ->> 'borradas', p_filas::text);
  return v_seg;
end $$;
do $$
declare b numeric[]; k int; v_que text[] := array['ensayar', 'traer', 'ensayar lo ya traído', 'deshacer'];
begin
  -- Con tantos clientes en Despacho como un despacho de verdad.
  insert into public.conta_despacho_empresa (account_id, codigo, party_id) select pg_temp.i('a0'), (5000 + n)::text, null from generate_series(1, 400) n;
  b := pg_temp.medir('seis', 10000, 2000);
  for k in 1 .. 4 loop
    raise notice '% 2.000 filas: % s', v_que[k], round(b[k], 1);
    if b[k] > 40 then raise exception 'PRUEBA LAB3b · % 2.000 filas tarda % s y la función tiene 55', v_que[k], round(b[k], 1); end if;
  end loop;
end $$;
rollback;

-- supabase/staging/sql/20261227_ficha_datos_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T1900 (ver y cambiar en la ficha todo lo del alta) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA FICHA: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select to_regprocedure('public._lab_iban_valido(text)') is null as falta_lab3b \gset
\if :falta_lab3b
\i supabase/migrations/20261227T0700_casogr_lab3b_importador_listados.sql
\endif
-- ALT1a, ALT1b y ALT1c tienen que estar. Se pasa la de la ficha, su vuelta atrás y otra vez la de la ficha.
select to_regprocedure('public.lab_alta_guardar(jsonb)') is null as falta_alt1a \gset
\if :falta_alt1a
\i supabase/migrations/20261227T0800_alt1a_alta_completa_base.sql
\endif
select not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'lab_contrato_condicion' and column_name = 'pagas_anuales') as falta_alt1b \gset
\if :falta_alt1b
\i supabase/migrations/20261227T1200_alt1b_pagas_y_previsible.sql
\endif
select not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'lab_persona' and column_name = 'tipo_via') as falta_alt1c \gset
\if :falta_alt1c
\i supabase/migrations/20261227T1600_f8k2xg_alt1c_datos_de_cegid.sql
\endif
\i supabase/migrations/20261227T1900_cn99hr_ficha_datos.sql
\i supabase/vuelta-atras/20261227T1900_cn99hr_ficha_datos.down.sql
\i supabase/migrations/20261227T1900_cn99hr_ficha_datos.sql

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('1c1c0000-0000-4000-8000-0000000000' || n)::uuid $$;
-- Un NIF con su letra, a partir de un número
create function pg_temp.nif(n int) returns text language sql immutable as $$ select lpad(n::text, 8, '0') || substr('TRWAGMYFPDXBNJZSQVHLCKE', (n % 23) + 1, 1) $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba ALT1c', 'prueba-alt1c', 'sumied'),
  (pg_temp.i('b0'), 'Otro Despacho de Prueba ALT1c', 'prueba-alt1c-b', 'sumied'), (pg_temp.i('f0'), 'Restaurante de Prueba ALT1c', 'prueba-alt1c-f', null);
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111', true), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222', true),
  (pg_temp.i('c3'), pg_temp.i('b0'), 'Empresa del Otro Despacho, S.L.', 'B00000333', true), (pg_temp.i('c4'), pg_temp.i('f0'), 'Restaurante Inventado, S.L.', 'B00000444', true),
  (pg_temp.i('c5'), pg_temp.i('a0'), 'Empresa Apagada Inventada, S.L.', 'B00000555', false);
insert into public.locations (id, account_id, company_id, name) values (pg_temp.i('91'), pg_temp.i('a0'), pg_temp.i('c1'), 'Centro de c1'),
  (pg_temp.i('92'), pg_temp.i('a0'), pg_temp.i('c2'), 'Centro de c2'), (pg_temp.i('93'), pg_temp.i('b0'), pg_temp.i('c3'), 'Centro de otro despacho');
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-alt1c.example' from unnest(array['e1','e2','e3','e4','e6','e7']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A'), (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Laboral c1'),
  (pg_temp.i('e3'), pg_temp.i('b0'), 'admin', true, 'Admin B'), (pg_temp.i('e4'), pg_temp.i('f0'), 'admin', true, 'Admin F'),
  (pg_temp.i('e6'), pg_temp.i('a0'), 'worker', true, 'Laboral lee'), (pg_temp.i('e7'), pg_temp.i('a0'), 'worker', true, 'Trabajador');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'laboral', '{"personal": 3}', false, array[pg_temp.i('c1')]),
  (pg_temp.i('a0'), pg_temp.i('e6'), 'laboral', '{"personal": 1}', false, array[pg_temp.i('c1')]);
insert into public.lab_convenio (account_id, codigo, horas_anuales, horas_dia) values (pg_temp.i('a0'), 'HOST', 1800, 8);
insert into public.lab_convenio_tabla (account_id, convenio_codigo, categoria, categoria_nombre, concepto_codigo, concepto_nombre, importe) values (pg_temp.i('a0'), 'HOST', 'C1', 'Camarero', '001', 'Salario base', 1180), (pg_temp.i('a0'), 'HOST', 'C2', 'Cocinero', '001', 'Salario base', 1200);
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
  if a is distinct from b then raise exception 'PRUEBA FICHA · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;
-- Lo que un alta no puede tocar nunca.
create function pg_temp.intocable() returns text language sql as $$
  select md5(concat((select string_agg(t::text, '' order by t.id) from public.conta_linea t), (select string_agg(t::text, '' order by t::text) from public.conta_tarifa t),
    (select string_agg(t::text, '' order by t::text) from public.conta_servicio t), (select string_agg(t::text, '' order by t::text) from public.user_profiles t),
    (select string_agg(t::text, '' order by t::text) from public.employee_kiosk_pin t), (select string_agg(t::text, '' order by t::text) from public.employee_notifications t),
    (select count(*) from auth.users), (select string_agg(t::text, '' order by t::text) from public.course_assignment t), (select string_agg(t::text, '' order by t::text) from public.training_path_progress t),
    (select string_agg(t::text, '' order by t::text) from public.training_notice t), (select string_agg(t::text, '' order by t::text) from public.conta_acceso t))) $$;
-- Un alta mínima con lo que se le quiera cambiar
create function pg_temp.min(p_nif text, p_extra jsonb default '{}', p_empresa text default 'c1') returns jsonb language sql as $$
  select jsonb_build_object('empresa', pg_temp.i(p_empresa), 'nombre', 'Persona Inventada', 'nif', p_nif,
    'contrato', jsonb_build_object('clave', '100', 'fecha_alta', (current_date + 30)::text), 'condicion', jsonb_build_object('jornada', 'completa')) || p_extra $$;
create function pg_temp.alta(p_user text, p jsonb) returns jsonb language sql as $$ select pg_temp.como(p_user, format('select public.lab_alta_guardar(%L)', p)) $$;

-- Las dos claves de contrato que usa la prueba (si staging no tiene el catálogo; dentro de la transacción, se deshace).
insert into public.lab_catalogo_fuente (catalogo, nombre, organismo, documento, url, version, consultado)
  values ('contrato', 'Claves de contrato (inventada)', 'Prueba', 'Prueba', 'https://example.invalid', '0', date '2026-12-27') on conflict do nothing;
insert into public.lab_catalogo (catalogo, codigo, calle, oficial) values
  ('contrato', '100', 'Indefinido', 'INDEFINIDO TIEMPO COMPLETO – ORDINARIO'),
  ('contrato', '402', 'Eventual', 'DURACIÓN DETERMINADA TIEMPO COMPLETO – EVENTUAL POR CIRCUNSTANCIAS DE LA PRODUCCIÓN') on conflict do nothing;
insert into public.lab_catalogo_fuente (catalogo, nombre, organismo, documento, url, version, consultado)
  values ('contrato', 'Claves de contrato (inventada)', 'Prueba', 'Prueba', 'https://example.invalid', '0', date '2026-12-27'),
         ('colectivo_trabajador', 'Colectivos (inventado)', 'Prueba', 'Prueba', 'https://example.invalid', '0', date '2026-12-27') on conflict do nothing;
insert into public.lab_catalogo (catalogo, codigo, calle, oficial) values
  ('contrato', '100', 'Indefinido', 'INDEFINIDO TIEMPO COMPLETO – ORDINARIO'),
  ('colectivo_trabajador', '951', 'Consejero', 'Consejero Administrador con contrato de trabajo') on conflict do nothing;

-- Un permiso de Laboral para quien no administra, con su empresa limitada (e2: c1 · e6: c1, sin permiso de Laboral).
insert into public.lab_permiso (account_id, user_id) values (pg_temp.i('a0'), pg_temp.i('e2'));
create function pg_temp.g(p_user text, p_emp uuid, p jsonb) returns jsonb language sql as $$ select pg_temp.como(p_user, format('select public.lab_ficha_guardar(%L, %L)', p_emp, p)) $$;
create function pg_temp.d(p_user text, p_emp uuid) returns jsonb language sql as $$ select pg_temp.como(p_user, format('select public.lab_ficha_datos(%L)', p_emp)) $$;
do $$
declare r jsonb; v_emp uuid; v_emp2 uuid; n int; v_hoy date := (now() at time zone 'Europe/Madrid')::date;
begin
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(4001), jsonb_build_object('condicion', jsonb_build_object('jornada', 'completa', 'convenio_codigo', 'HOST', 'categoria', 'C1'),
        'salario', jsonb_build_object('importe', '1200', 'periodicidad', 'mes'),
        'irpf', jsonb_build_object('situacion_familiar', 3))));
  perform pg_temp.igual('alta', r ->> 'ok', 'true');
  v_emp := (r ->> 'employee_id')::uuid;
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(4002), '{}', 'c2'));
  v_emp2 := (r ->> 'employee_id')::uuid;
  -- Un empleado que ya llevaba meses: lo que cambie abre otra condición.
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(4003), jsonb_build_object('contrato', jsonb_build_object('clave', '100', 'fecha_alta', (v_hoy - 200)::text),
        'salario', jsonb_build_object('importe', '1100', 'periodicidad', 'mes'), 'irpf', jsonb_build_object('situacion_familiar', 3))));

  -- Quién puede
  perform pg_temp.falla('e6', format('select public.lab_ficha_datos(%L)', v_emp), 'NO_AUTORIZADO');
  perform pg_temp.falla('e7', format('select public.lab_ficha_guardar(%L, %L)', v_emp, '{"persona":{"phone":"1"}}'), 'NO_AUTORIZADO');
  perform pg_temp.falla('e3', format('select public.lab_ficha_datos(%L)', v_emp), 'NO_AUTORIZADO');
  perform pg_temp.falla('e2', format('select public.lab_ficha_datos(%L)', v_emp2), 'NO_AUTORIZADO');
  perform pg_temp.igual('c1 la lee quien lleva c1', (pg_temp.d('e2', v_emp) -> 'persona' ->> 'dni'), pg_temp.nif(4001));

  -- Lo que no se puede
  perform pg_temp.falla('e1', format('select public.lab_ficha_guardar(%L, %L)', v_emp, '{"persona":{"codigo_cegid":"9"}}'), 'CAMPO_NO_PERMITIDO');
  perform pg_temp.falla('e1', format('select public.lab_ficha_guardar(%L, %L)', v_emp, '{"contrato":{"fecha_baja":"2027-01-01"}}'), 'CAMPO_NO_PERMITIDO');
  r := pg_temp.g('e1', v_emp, jsonb_build_object('persona', jsonb_build_object('dni', '00000000A', 'iban', 'ES00 mal')));
  perform pg_temp.igual('NIF e IBAN malos: no guarda', r ->> 'ok', 'false');
  perform pg_temp.igual('dos fallos', jsonb_array_length(r -> 'faltan')::text, '2');
  r := pg_temp.g('e1', v_emp, jsonb_build_object('persona', jsonb_build_object('dni', pg_temp.nif(4003))));
  perform pg_temp.igual('NIF de otra persona', r ->> 'ok', 'false');

  -- La persona, con historial (el IBAN, tapado)
  r := pg_temp.g('e2', v_emp, '{"persona":{"name":"Nombre Cambiado","phone":"600000000","tipo_via":"Calle","estado_civil":"casado","iban":"ES91 2100 0418 4502 0005 1332","autonomo":false}}');
  perform pg_temp.igual('persona ok', r ->> 'ok', 'true');
  perform pg_temp.igual('nombre', (select name from public.employees where id = v_emp), 'Nombre Cambiado');
  perform pg_temp.igual('historial tapado', (select despues #>> '{}' from public.lab_cambio where employee_id = v_emp and campo = 'iban'), '…1332');
  perform pg_temp.igual('quién', (select quien::text from public.lab_cambio where employee_id = v_emp and campo = 'name'), pg_temp.i('e2')::text);
  r := pg_temp.g('e2', v_emp, '{"persona":{"name":"Nombre Cambiado"}}');
  perform pg_temp.igual('lo mismo no cambia nada', r ->> 'cambiados', '[]');

  -- Contrato y condición aún sin empezar: se corrigen en su sitio
  r := pg_temp.g('e1', v_emp, jsonb_build_object('contrato', jsonb_build_object('fecha_alta', (v_hoy + 40)::text, 'funciones', 'Sala'),
        'condicion', jsonb_build_object('categoria', 'C2', 'pagas_anuales', 14, 'horario', '{"1":{"m":["09:00","13:00"]}}'::jsonb, 'bonificaciones', '[{"texto":"Inventada"}]'::jsonb, 'puesto', 'Cocina')));
  perform pg_temp.igual('contrato ok', r ->> 'ok', 'true');
  perform pg_temp.igual('una sola condición', (select count(*)::text from public.lab_contrato_condicion c join public.lab_contrato k on k.id = c.contrato_id where k.employee_id = v_emp), '1');
  perform pg_temp.igual('se mueve con el alta', (select string_agg(distinct vigente_desde::text, ',') from public.lab_persona_concepto where employee_id = v_emp), (v_hoy + 40)::text);
  perform pg_temp.igual('ficha del empleado', (select start_date::text || position from public.employees where id = v_emp), (v_hoy + 40)::text || 'Cocina');
  perform pg_temp.falla('e1', format('select public.lab_ficha_guardar(%L, %L)', v_emp, '{"condicion":{"categoria":"NO"}}'), 'CATEGORIA_DESCONOCIDA');
  r := pg_temp.g('e1', v_emp, '{"condicion":{"horario":{"8":{}}}}');
  perform pg_temp.igual('horario malo', r ->> 'ok', 'false');

  -- Quien ya llevaba meses: lo de antes no se pisa
  select id into v_emp from public.employees where dni = pg_temp.nif(4003);
  r := pg_temp.g('e1', v_emp, jsonb_build_object('condicion', jsonb_build_object('horas_semana', 38), 'modelo_145', jsonb_build_object('pension_compensatoria', 100),
        'conceptos', jsonb_build_array(jsonb_build_object('codigo', 'SALARIO_BASE', 'nombre', 'Salario base', 'importe', '1300', 'periodicidad', 'mes'))));
  perform pg_temp.igual('cambios ok', r ->> 'ok', 'true');
  perform pg_temp.igual('dos condiciones', (select count(*)::text from public.lab_contrato_condicion c join public.lab_contrato k on k.id = c.contrato_id where k.employee_id = v_emp), '2');
  perform pg_temp.igual('dos 145', (select count(*)::text from public.lab_modelo_145 where employee_id = v_emp), '2');
  perform pg_temp.igual('salario nuevo', (select sum(importe)::text from public.lab_persona_concepto where employee_id = v_emp and vigente_hasta is null), '1300');
  perform pg_temp.igual('salario de antes, cerrado ayer', (select vigente_hasta::text from public.lab_persona_concepto where employee_id = v_emp and importe = 1100), (v_hoy - 1)::text);
  r := pg_temp.g('e1', v_emp, jsonb_build_object('contrato', jsonb_build_object('fecha_alta', (v_hoy + 90)::text)));
  perform pg_temp.igual('alta que pisaría la historia', r ->> 'ok', 'false');
  r := pg_temp.g('e1', v_emp, '{"conceptos":[{"codigo":"SALARIO_BASE","nombre":"Salario base","importe":"-500"}]}');
  perform pg_temp.igual('salario negativo', r ->> 'ok', 'false');
  r := pg_temp.g('e1', v_emp, '{"condicion":{"horas_semana":-900}}');
  perform pg_temp.igual('horas negativas', r ->> 'ok', 'false');
  r := pg_temp.g('e1', v_emp, '{"persona":{"iban":"ES91-2100-0418-4502-0005-1332"}}');
  perform pg_temp.igual('IBAN sin guiones', (select iban from public.lab_persona where employee_id = v_emp), 'ES9121000418450200051332');
  update public.lab_modelo_145 set firmado_at = now() where employee_id = v_emp;
  select count(*) into n from public.lab_modelo_145 where employee_id = v_emp;
  r := pg_temp.g('e1', v_emp, '{"modelo_145":{"pension_compensatoria":200}}');
  perform pg_temp.igual('firmado no se retoca', (select count(*)::text from public.lab_modelo_145 where employee_id = v_emp), (n + 1)::text);
  insert into public.lab_permiso (account_id, user_id) values (pg_temp.i('a0'), pg_temp.i('e6'));
  perform pg_temp.falla('e6', format('select public.lab_ficha_guardar(%L, %L)', v_emp, '{"persona":{"phone":"1"}}'), 'NO_AUTORIZADO');
  perform pg_temp.igual('historial de vuelta en la lectura', (jsonb_array_length(pg_temp.d('e1', v_emp) -> 'historial') > 3)::text, 'true');

  raise notice 'PRUEBA FICHA: TODO BIEN';
end $$;
rollback;

-- supabase/staging/sql/20261227_alt1a_alta_completa_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T0800 (ALT1a · guardar un alta entera de una vez) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta.
-- Despacho A0 (marca): empresas c1 y c2. Despacho B0 (marca): empresa c3. Restaurante F0 (sin marca): empresa c4.
-- e1 administrador de A0 · e2 laboral SOLO de c1 (nivel 3) · e3 administrador de B0 · e4 administrador de F0 · e6 laboral de c1 solo para leer (nivel 1)
-- e7 trabajador de A0 (sin perfil de Laboral).
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA ALT1a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select to_regprocedure('public._lab_iban_valido(text)') is null as falta_lab3b \gset
\if :falta_lab3b
\i supabase/migrations/20261227T0700_casogr_lab3b_importador_listados.sql
\endif
select exists (select 1 from pg_proc where proname = 'lab_alta_guardar' and pronamespace = 'public'::regnamespace) as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261227T0800_alt1a_alta_completa_base.down.sql
\endif
\i supabase/migrations/20261227T0800_alt1a_alta_completa_base.sql
\i supabase/vuelta-atras/20261227T0800_alt1a_alta_completa_base.down.sql
\i supabase/migrations/20261227T0800_alt1a_alta_completa_base.sql

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('1a1a0000-0000-4000-8000-0000000000' || n)::uuid $$;
-- Un NIF con su letra, a partir de un número
create function pg_temp.nif(n int) returns text language sql immutable as $$ select lpad(n::text, 8, '0') || substr('TRWAGMYFPDXBNJZSQVHLCKE', (n % 23) + 1, 1) $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba ALT1a', 'prueba-alt1a', 'sumied'),
  (pg_temp.i('b0'), 'Otro Despacho de Prueba ALT1a', 'prueba-alt1a-b', 'sumied'), (pg_temp.i('f0'), 'Restaurante de Prueba ALT1a', 'prueba-alt1a-f', null);
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111', true), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222', true),
  (pg_temp.i('c3'), pg_temp.i('b0'), 'Empresa del Otro Despacho, S.L.', 'B00000333', true), (pg_temp.i('c4'), pg_temp.i('f0'), 'Restaurante Inventado, S.L.', 'B00000444', true),
  (pg_temp.i('c5'), pg_temp.i('a0'), 'Empresa Apagada Inventada, S.L.', 'B00000555', false);
insert into public.locations (id, account_id, company_id, name) values (pg_temp.i('91'), pg_temp.i('a0'), pg_temp.i('c1'), 'Centro de c1'),
  (pg_temp.i('92'), pg_temp.i('a0'), pg_temp.i('c2'), 'Centro de c2'), (pg_temp.i('93'), pg_temp.i('b0'), pg_temp.i('c3'), 'Centro de otro despacho');
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-alt1a.example' from unnest(array['e1','e2','e3','e4','e6','e7']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A'), (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Laboral c1'),
  (pg_temp.i('e3'), pg_temp.i('b0'), 'admin', true, 'Admin B'), (pg_temp.i('e4'), pg_temp.i('f0'), 'admin', true, 'Admin F'),
  (pg_temp.i('e6'), pg_temp.i('a0'), 'worker', true, 'Laboral lee'), (pg_temp.i('e7'), pg_temp.i('a0'), 'worker', true, 'Trabajador');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'laboral', '{"personal": 3}', false, array[pg_temp.i('c1')]),
  (pg_temp.i('a0'), pg_temp.i('e6'), 'laboral', '{"personal": 1}', false, array[pg_temp.i('c1')]);
insert into public.lab_convenio (account_id, codigo, horas_anuales, horas_dia) values (pg_temp.i('a0'), 'HOST', 1800, 8);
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
  if a is distinct from b then raise exception 'PRUEBA ALT1a · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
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

do $$
declare
  v_intocable text := pg_temp.intocable();
  r jsonb; v_emp uuid; n_antes int; n int;
begin
  -- 0 · Los NIF y los IBAN
  perform pg_temp.igual('0 · NIF bueno', public._lab_nif_valido('12345678Z')::text, 'true');
  perform pg_temp.igual('0 · NIF con espacios y minúsculas', public._lab_nif_valido(' 12.345.678-z ')::text, 'true');
  perform pg_temp.igual('0 · NIF con la letra mala', public._lab_nif_valido('12345678A')::text, 'false');
  perform pg_temp.igual('0 · NIE bueno', public._lab_nif_valido('X1234567L')::text, 'true');
  perform pg_temp.igual('0 · NIF corto', public._lab_nif_valido('1234Z')::text, 'false');
  perform pg_temp.igual('0 · IBAN bueno', public._lab_iban_valido('ES91 2100 0418 4502 0005 1332')::text, 'true');
  perform pg_temp.igual('0 · IBAN malo', public._lab_iban_valido('ES91 2100 0418 4502 0005 1333')::text, 'false');

  -- 1 · Alta mínima
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1001)));
  perform pg_temp.igual('1 · mínima, ok', r ->> 'ok', 'true');
  v_emp := (r ->> 'employee_id')::uuid;
  perform pg_temp.igual('1 · empresa de la ficha', (select company_id::text from public.employees where id = v_emp), pg_temp.i('c1')::text);
  perform pg_temp.igual('1 · de alta', (select active::text from public.employees where id = v_emp), 'true');
  perform pg_temp.igual('1 · lab_persona', (select count(*)::text from public.lab_persona where employee_id = v_emp), '1');
  perform pg_temp.igual('1 · contrato 1 de Sumied', (select numero || origen from public.lab_contrato where employee_id = v_emp), '1sumied');
  perform pg_temp.igual('1 · condición desde el alta', (select vigente_desde::text from public.lab_contrato_condicion where contrato_id = (r ->> 'contrato_id')::uuid), (current_date + 30)::text);
  perform pg_temp.igual('1 · sin fecha de baja en la ficha', (select coalesce(end_date::text, 'vacía') from public.employees where id = v_emp), 'vacía');
  perform pg_temp.igual('1 · sin salario', (select count(*)::text from public.lab_persona_concepto where employee_id = v_emp), '0');
  perform pg_temp.igual('1 · sin 145', (select count(*)::text from public.lab_modelo_145 where employee_id = v_emp), '0');
  perform pg_temp.igual('1 · una línea en lab_cambio', (select count(*)::text from public.lab_cambio where employee_id = v_emp and campo = 'alta'), '1');
  perform pg_temp.igual('1 · falta: IBAN y 145', (r #>> '{falta,pago,0,campo}') || (r #>> '{falta,irpf,0,campo}'), 'ibanmodelo_145');
  perform pg_temp.igual('1 · falta suma', (r #>> '{falta,total}'), (jsonb_array_length(r #> '{falta,seguridad_social}') + jsonb_array_length(r #> '{falta,sepe}') + jsonb_array_length(r #> '{falta,nomina}')
     + jsonb_array_length(r #> '{falta,irpf}') + jsonb_array_length(r #> '{falta,pago}'))::text);
  perform pg_temp.igual('1 · la misma falta por su función', (pg_temp.como('e1', format('select public.lab_alta_falta(%L)', v_emp))) ->> 'total', r #>> '{falta,total}');
  perform pg_temp.igual('1 · falta con alta futura: avisa', (r -> 'avisos' @> '[{"codigo":"alta_futura"}]')::text, 'true');
  perform pg_temp.igual('1 · lo que no se toca', pg_temp.intocable(), v_intocable);

  -- 2 · Alta entera
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1002), jsonb_build_object('nacimiento', '1990-05-17', 'sexo', 'M', 'nacionalidad', '724', 'naf', '281234567840',
      'domicilio', 'Calle Inventada 1', 'cp', '28001', 'poblacion', 'Madrid', 'provincia', 'Madrid', 'telefono', '600000000', 'correo', 'persona@ejemplo.invalid',
      'nivel_formativo', '2', 'iban', 'ES91 2100 0418 4502 0005 1332', 'centro', pg_temp.i('91'),
      'contrato', jsonb_build_object('clave', '100', 'fecha_alta', '2027-02-01', 'prueba_dias', 60),
      'condicion', jsonb_build_object('jornada', 'completa', 'horas_completa', 40, 'grupo_cotizacion', '7', 'cno', '5110', 'categoria', 'Camarero', 'puesto', 'Camarero',
         'convenio_codigo', 'HOST', 'cuenta_cotizacion', '28/1234567/89'),
      'salario', jsonb_build_object('importe', 1200.50, 'periodicidad', 'mes'),
      'irpf', jsonb_build_object('situacion_familiar', 3))));
  perform pg_temp.igual('2 · entera, ok', r ->> 'ok', 'true');
  v_emp := (r ->> 'employee_id')::uuid;
  perform pg_temp.igual('2 · IBAN guardado', (select iban from public.lab_persona where employee_id = v_emp), 'ES9121000418450200051332');
  perform pg_temp.igual('2 · centro', (select location_id::text from public.employees where id = v_emp), pg_temp.i('91')::text);
  perform pg_temp.igual('2 · horas', (select horas_semana::text from public.lab_contrato_condicion where contrato_id = (r ->> 'contrato_id')::uuid), '40');
  perform pg_temp.igual('2 · salario pactado', (select importe::text || origen from public.lab_persona_concepto where employee_id = v_emp), '1200.50pactado');
  perform pg_temp.igual('2 · 145', (select situacion_familiar::text from public.lab_modelo_145 where employee_id = v_emp), '3');
  perform pg_temp.igual('2 · prueba en las dos fichas', (select periodo_prueba_dias::text from public.lab_contrato where employee_id = v_emp) || (select trial_period_days::text from public.employees where id = v_emp), '6060');
  perform pg_temp.igual('2 · falta menos (sin IBAN, 145 ni salario)', (r #>> '{falta,pago}'), '[]');
  perform pg_temp.igual('2 · lo que no se toca', pg_temp.intocable(), v_intocable);

  -- 3 · Sin NIF, con NIF malo, sin nada: no guarda y dice qué falta
  select count(*) into n_antes from public.employees;
  r := pg_temp.alta('e1', pg_temp.min(null) - 'nif');
  perform pg_temp.igual('3 · sin NIF', r ->> 'ok', 'false');
  perform pg_temp.igual('3 · dice el campo', r #>> '{faltan,0,campo}', 'nif');
  r := pg_temp.alta('e1', pg_temp.min('12345678A'));
  perform pg_temp.igual('3 · NIF malo', r #>> '{faltan,0,campo}', 'nif');
  r := pg_temp.alta('e1', '{}'::jsonb || jsonb_build_object('empresa', pg_temp.i('c1')));
  perform pg_temp.igual('3 · vacía: faltan', (select string_agg(f ->> 'campo', ',' order by f ->> 'campo') from jsonb_array_elements(r -> 'faltan') f), 'clave,fecha_alta,jornada,nif,nombre');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1003), '{"nombre": ""}'));
  perform pg_temp.igual('3 · sin nombre', r #>> '{faltan,0,campo}', 'nombre');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1003), '{"contrato": {"clave": "999", "fecha_alta": "2027-02-01"}}'));
  perform pg_temp.igual('3 · clave que no existe', r #>> '{faltan,0,campo}', 'clave');
  perform pg_temp.igual('3 · no creó nada', (select count(*)::text from public.employees), n_antes::text);

  -- 4 · Imposibles
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1004), '{"contrato": {"clave": "402", "fecha_alta": "2027-02-01", "fecha_fin": "2027-01-15"}}'));
  perform pg_temp.igual('4 · fin antes que alta', r #>> '{faltan,0,campo}', 'fecha_fin');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1004), '{"contrato": {"clave": "100", "fecha_alta": "2027-02-01", "fecha_fin": "2027-12-01"}}'));
  perform pg_temp.igual('4 · fin en un indefinido', r #>> '{faltan,0,campo}', 'fecha_fin');
  perform pg_temp.igual('4 · no creó nada', (select count(*)::text from public.employees), n_antes::text);

  -- 5 · Repetida: mismo NIF y misma empresa, de alta
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1001)));
  perform pg_temp.igual('5 · repetida', r ->> 'ok', 'false');
  perform pg_temp.igual('5 · dice que está', r ->> 'repetido', 'true');
  perform pg_temp.igual('5 · con su ficha', (select dni from public.employees where id = (r ->> 'employee_id')::uuid), pg_temp.nif(1001));
  perform pg_temp.igual('5 · con el NIF escrito de otra manera', pg_temp.alta('e1', pg_temp.min(' ' || lower(pg_temp.nif(1001)) || ' ')) ->> 'repetido', 'true');

  -- 6 · Reingreso en la misma ficha
  select id into v_emp from public.employees where dni = pg_temp.nif(1001) and company_id = pg_temp.i('c1');
  insert into public.lab_persona_concepto (account_id, employee_id, contrato_id, concepto_codigo, importe, origen, vigente_desde)
    select account_id, employee_id, id, 'SALARIO_BASE', 1000, 'pactado', fecha_alta from public.lab_contrato where employee_id = v_emp;
  update public.employees set active = false, end_date = current_date + 40, termination_reason = 'Baja voluntaria' where id = v_emp;
  -- El contrato 1 se queda SIN fecha de baja a propósito: el reingreso lo cierra.
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1001), jsonb_build_object('contrato', jsonb_build_object('clave', '100', 'fecha_alta', (current_date + 60)::text))));
  perform pg_temp.igual('6 · de baja: lo ofrece, no lo hace', (r ->> 'ok') || (r ->> 'reingreso_posible'), 'falsetrue');
  perform pg_temp.igual('6 · sin contrato nuevo todavía', (select count(*)::text from public.lab_contrato where employee_id = v_emp), '1');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1001), jsonb_build_object('reingreso', true, 'contrato', jsonb_build_object('clave', '100', 'fecha_alta', (current_date + 10)::text))));
  perform pg_temp.igual('6 · antes de la baja anterior: no', r #>> '{faltan,0,campo}', 'fecha_alta');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1001), jsonb_build_object('reingreso', true, 'iban', 'ES91 2100 0418 4502 0005 1332', 'telefono', '611111111',
        'salario', jsonb_build_object('importe', 1500), 'contrato', jsonb_build_object('clave', '100', 'fecha_alta', (current_date + 60)::text))));
  perform pg_temp.igual('6 · reingreso, ok', r ->> 'ok', 'true');
  perform pg_temp.igual('6 · reingreso, marcado', r ->> 'reingreso', 'true');
  perform pg_temp.igual('6 · la misma ficha', r ->> 'employee_id', v_emp::text);
  perform pg_temp.igual('6 · contrato 2', r ->> 'numero', '2');
  perform pg_temp.igual('6 · dos contratos', (select count(*)::text from public.lab_contrato where employee_id = v_emp), '2');
  perform pg_temp.igual('6 · el anterior, cerrado con la fecha de baja de la ficha', (select fecha_baja::text from public.lab_contrato where employee_id = v_emp and numero = '1'), (current_date + 40)::text);
  perform pg_temp.igual('6 · sin dos contratos abiertos', (select count(*)::text from public.lab_contrato where employee_id = v_emp and fecha_baja is null), '1');
  perform pg_temp.igual('6 · el salario viejo, cerrado: solo vale el nuevo', (select string_agg(importe::text, ',' order by importe) from public.lab_persona_concepto where employee_id = v_emp and vigente_hasta is null), '1500');
  perform pg_temp.igual('6 · otra vez de alta, sin fecha de baja', (select active::text || coalesce(end_date::text, '') from public.employees where id = v_emp), 'true');
  perform pg_temp.igual('6 · el IBAN nuevo se guarda', (select iban from public.lab_persona where employee_id = v_emp), 'ES9121000418450200051332');
  perform pg_temp.igual('6 · el teléfono nuevo se guarda', (select phone from public.employees where id = v_emp), '611111111');
  perform pg_temp.igual('6 · una sola ficha con ese NIF', (select count(*)::text from public.employees where dni = pg_temp.nif(1001) and company_id = pg_temp.i('c1')), '1');
  perform pg_temp.igual('6 · el historial lo dice, con lo de antes', (select (antes ->> 'termination_reason') from public.lab_cambio where employee_id = v_emp and campo = 'reingreso'), 'Baja voluntaria');

  -- 7 · El mismo NIF en otra empresa del despacho: es normal
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1001), '{}', 'c2'));
  perform pg_temp.igual('7 · otra empresa, ok', r ->> 'ok', 'true');
  perform pg_temp.igual('7 · otra ficha', (r ->> 'employee_id' <> v_emp::text)::text, 'true');

  -- 8 · Permisos
  perform pg_temp.igual('8 · laboral de c1 en c1', pg_temp.alta('e2', pg_temp.min(pg_temp.nif(1005))) ->> 'ok', 'true');
  perform pg_temp.falla('e2', format('select public.lab_alta_guardar(%L)', pg_temp.min(pg_temp.nif(1006), '{}', 'c2')), 'NO_AUTORIZADO');
  perform pg_temp.falla('e6', format('select public.lab_alta_guardar(%L)', pg_temp.min(pg_temp.nif(1007))), 'NO_AUTORIZADO');
  perform pg_temp.falla('e7', format('select public.lab_alta_guardar(%L)', pg_temp.min(pg_temp.nif(1008))), 'NO_AUTORIZADO');
  perform pg_temp.falla('e3', format('select public.lab_alta_guardar(%L)', pg_temp.min(pg_temp.nif(1009))), 'EMPRESA_AJENA');
  perform pg_temp.falla('e4', format('select public.lab_alta_guardar(%L)', pg_temp.min(pg_temp.nif(1010), '{}', 'c4')), 'SOLO_DESPACHOS');
  perform pg_temp.falla('e1', format('select public.lab_alta_guardar(%L)', pg_temp.min(pg_temp.nif(1011), '{}', 'c5')), 'EMPRESA_INACTIVA');
  perform pg_temp.falla('e2', format('select public.lab_alta_falta(%L)', (select id from public.employees where company_id = pg_temp.i('c2') limit 1)), 'NO_AUTORIZADO');
  perform pg_temp.igual('8 · lee la falta de los suyos', ((pg_temp.como('e6', format('select public.lab_alta_falta(%L)', v_emp)) ->> 'total') is not null)::text, 'true');
  perform pg_temp.igual('8 · sin datos: faltan, no revienta', pg_temp.como('e1', 'select public.lab_alta_guardar(null)') #>> '{faltan,0,campo}', 'empresa');
  perform pg_temp.falla('e1', 'select public.lab_alta_guardar(''[]''::jsonb)', 'DATOS_MAL_FORMADOS');
  -- Sin sesión
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true);
  begin perform public.lab_alta_guardar(pg_temp.min(pg_temp.nif(1012))); raise exception 'FALLA: anon pudo dar de alta';
  exception when insufficient_privilege then raise notice 'ok · anon rechazado'; end;
  perform set_config('role', 'none', true); perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- 9 · Centro
  perform pg_temp.falla('e1', format('select public.lab_alta_guardar(%L)', pg_temp.min(pg_temp.nif(1013), jsonb_build_object('centro', pg_temp.i('92')))), 'CENTRO_AJENO');
  perform pg_temp.falla('e1', format('select public.lab_alta_guardar(%L)', pg_temp.min(pg_temp.nif(1013), jsonb_build_object('centro', pg_temp.i('93')))), 'CENTRO_AJENO');

  -- 10 · Fecha futura
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1014), jsonb_build_object('contrato', jsonb_build_object('clave', '100', 'fecha_alta', (current_date + 20)::text))));
  perform pg_temp.igual('10 · futura, ok', r ->> 'ok', 'true');
  perform pg_temp.igual('10 · futura, avisa', (r -> 'avisos' @> '[{"codigo":"alta_futura"}]')::text, 'true');
  perform pg_temp.igual('10 · futura, fecha de inicio', (select start_date::text from public.employees where id = (r ->> 'employee_id')::uuid), (current_date + 20)::text);
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1015), jsonb_build_object('contrato', jsonb_build_object('clave', '100', 'fecha_alta', (current_date + 120)::text))));
  perform pg_temp.igual('10 · a 120 días, avisa de la Seguridad Social', (r -> 'avisos' @> '[{"codigo":"ss_demasiado_pronto"}]')::text, 'true');

  -- 11 · Jornada parcial
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1016), '{"contrato": {"clave": "200", "fecha_alta": "2027-02-01"}, "condicion": {"jornada": "parcial", "horas_semana": 20, "horas_completa": 40}}'));
  perform pg_temp.igual('11 · parcial, ok', r ->> 'ok', 'true');
  perform pg_temp.igual('11 · coeficiente', (select coef_parcial::text from public.lab_contrato_condicion where contrato_id = (r ->> 'contrato_id')::uuid), '0.5000');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1017), '{"contrato": {"clave": "200", "fecha_alta": "2027-02-01"}, "condicion": {"jornada": "parcial", "coef_parcial": 0.25, "horas_completa": 40}}'));
  perform pg_temp.igual('11 · horas desde el coeficiente', (select horas_semana::text from public.lab_contrato_condicion where contrato_id = (r ->> 'contrato_id')::uuid), '10.00');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1018), '{"contrato": {"clave": "200", "fecha_alta": "2027-02-01"}, "condicion": {"jornada": "parcial", "horas_semana": 20}}'));
  perform pg_temp.igual('11 · parcial sin las horas de la completa', r #>> '{faltan,0,campo}', 'horas_completa');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1018), '{"condicion": {"jornada": "parcial", "horas_semana": 50, "horas_completa": 40}}'));
  perform pg_temp.igual('11 · parcial con más horas que la completa', r #>> '{faltan,0,campo}', 'horas_semana');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1018), '{"contrato": {"clave": "100", "fecha_alta": "2027-02-01"}, "condicion": {"jornada": "parcial", "horas_semana": 20, "horas_completa": 40}}'));
  perform pg_temp.igual('11 · clave de completa con jornada parcial: avisa', (r -> 'avisos' @> '[{"codigo":"clave_completa"}]')::text, 'true');

  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1028), '{"contrato": {"clave": "200", "fecha_alta": "2027-02-01"}, "condicion": {"jornada": "parcial", "horas_semana": 20, "convenio_codigo": "HOST"}}'));
  perform pg_temp.igual('11 · parcial con convenio de 8 horas al día: coeficiente 0,5', (select coef_parcial::text from public.lab_contrato_condicion where contrato_id = (r ->> 'contrato_id')::uuid), '0.5000');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1029), '{"condicion": {"jornada": "completa", "convenio_codigo": "HOST"}}'));
  perform pg_temp.igual('11 · completa con convenio: 40 horas', (select horas_semana::text from public.lab_contrato_condicion where contrato_id = (r ->> 'contrato_id')::uuid), '40.00');

  -- 11b · Basura que no se guarda
  select count(*) into n_antes from public.employees;
  perform pg_temp.igual('11b · horas negativas', pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1030), '{"condicion": {"jornada": "completa", "horas_semana": -5}}')) #>> '{faltan,0,campo}', 'horas_semana');
  perform pg_temp.igual('11b · NaN', pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1030), '{"salario": {"importe": "NaN"}}')) #>> '{faltan,0,campo}', 'salario');
  perform pg_temp.igual('11b · infinity', pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1030), '{"contrato": {"clave": "100", "fecha_alta": "infinity"}}')) #>> '{faltan,0,campo}', 'fecha_alta');
  perform pg_temp.igual('11b · fecha con otro formato', pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1030), '{"contrato": {"clave": "100", "fecha_alta": "01/02/2027"}}')) #>> '{faltan,0,campo}', 'fecha_alta');
  perform pg_temp.igual('11b · nacimiento después del alta', pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1030), '{"nacimiento": "2090-01-01"}')) #>> '{faltan,0,campo}', 'nacimiento');
  perform pg_temp.igual('11b · 145 con un importe vacío: no revienta', pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1030), '{"irpf": {"pension_compensatoria": "", "situacion_familiar": 3}}')) ->> 'ok', 'true');
  perform pg_temp.igual('11b · 145 con hijos que no son lista', pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1031), '{"irpf": {"hijos": "basura"}}')) #>> '{faltan,0,campo}', 'hijos');
  perform pg_temp.igual('11b · solo se creó la del 145 bueno', (select count(*)::text from public.employees), (n_antes + 1)::text);

  -- 12 · Avisos de contrato
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1032), '{"contrato": {"clave": "402", "fecha_alta": "2027-01-01", "fecha_fin": "2027-06-30"}}'));
  perform pg_temp.igual('12 · 6 meses justos: sin aviso', (r -> 'avisos' @> '[{"codigo":"produccion_6_meses"}]')::text, 'false');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1033), '{"contrato": {"clave": "402", "fecha_alta": "2027-01-01", "fecha_fin": "2027-07-01"}}'));
  perform pg_temp.igual('12 · 6 meses y un día: avisa', (r -> 'avisos' @> '[{"codigo":"produccion_6_meses"}]')::text, 'true');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1019), '{"contrato": {"clave": "100", "fecha_alta": "2027-02-01", "prueba_dias": 300}}'));
  perform pg_temp.igual('12 · prueba de más (indefinido)', (r -> 'avisos' @> '[{"codigo":"prueba_excede"}]')::text, 'true');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1020), '{"contrato": {"clave": "100", "fecha_alta": "2027-02-01", "prueba_dias": 40}, "condicion": {"jornada": "completa", "grupo_cotizacion": "1"}}'));
  perform pg_temp.igual('12 · 40 días de prueba a un titulado: bien', (r -> 'avisos' @> '[{"codigo":"prueba_excede"}]')::text, 'false');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1021), '{"contrato": {"clave": "402", "fecha_alta": "2027-02-01", "fecha_fin": "2027-12-01", "prueba_dias": 45}}'));
  perform pg_temp.igual('12 · temporal de 10 meses: prueba de 45 días pasa de 1 mes', (r -> 'avisos' @> '[{"codigo":"prueba_excede"}]')::text, 'true');
  perform pg_temp.igual('12 · producción por encima de 6 meses', (r -> 'avisos' @> '[{"codigo":"produccion_6_meses"}]')::text, 'true');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1022), '{"contrato": {"clave": "402", "fecha_alta": "2027-02-01", "fecha_fin": "2028-06-01"}}'));
  perform pg_temp.igual('12 · producción por encima de 12 meses', (r -> 'avisos' @> '[{"codigo":"produccion_excede"}]')::text, 'true');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1023), '{"contrato": {"clave": "402", "fecha_alta": "2027-02-01", "fecha_fin": "2027-04-01", "prueba_dias": 30}}'));
  perform pg_temp.igual('12 · temporal de 2 meses y 30 días de prueba: avisa la proporción', (r -> 'avisos' @> '[{"codigo":"prueba_temporal_proporcion"}]')::text, 'true');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1024), '{"contrato": {"clave": "420", "fecha_alta": "2027-02-01", "fecha_fin": "2027-03-01"}}'));
  perform pg_temp.igual('12 · prácticas de un mes', (r -> 'avisos' @> '[{"codigo":"formativo_corto"}]')::text, 'true');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1025), '{"contrato": {"clave": "420", "fecha_alta": "2027-02-01"}}'));
  perform pg_temp.igual('12 · formativo sin fin', (r -> 'avisos' @> '[{"codigo":"formativo_sin_fin"}]')::text, 'true');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1026), '{"iban": "ES91 2100 0418 4502 0005 1333"}'));
  perform pg_temp.igual('12 · IBAN malo avisa y no se guarda', (r -> 'avisos' @> '[{"codigo":"iban_malo"}]')::text || (select coalesce(iban, 'vacío') from public.lab_persona where employee_id = (r ->> 'employee_id')::uuid), 'truevacío');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(1027), jsonb_build_object('contrato', jsonb_build_object('clave', '100', 'fecha_alta', (current_date - 30)::text))));
  perform pg_temp.igual('12 · alta pasada: la Seguridad Social ya debía estar', (r -> 'avisos' @> '[{"codigo":"ss_ya_empezo"}]')::text, 'true');
  perform pg_temp.igual('12 · alta de hace 30 días: el SEPE ya debía estar', (r -> 'avisos' @> '[{"codigo":"sepe_vencido"}]')::text, 'true');

  -- 13 · Reglas
  perform pg_temp.igual('13 · reglas del día', (select (count(*) >= 14)::text from public.lab_regla_en(date '2027-02-01')), 'true');
  perform pg_temp.igual('13 · todas sin contrastar o con estado', (select count(*)::text from public.lab_regla where estado not in ('publicado', 'proyecto', 'sin_contrastar')), '0');
  perform pg_temp.igual('13 · la prueba de temporales no vale antes del RDL', (select count(*)::text from public.lab_regla_en(date '2026-11-18') where clave = 'prueba_temporal_max_meses'), '0');
  perform pg_temp.igual('13 · y sí después', (select count(*)::text from public.lab_regla_en(date '2026-11-19') where clave = 'prueba_temporal_max_meses'), '1');
  begin
    insert into public.lab_regla (clave, ambito, valor, unidad, desde, norma, consultado, estado) values ('prueba_max_meses', '{"titulado": true}', 5, 'meses', date '2026-01-01', 'x', current_date, 'proyecto');
    raise exception 'FALLA: dos valores a la vez';
  exception when exclusion_violation then raise notice 'ok · sin dos valores a la vez'; end;
  insert into public.lab_regla (clave, ambito, valor, unidad, desde, hasta, norma, consultado, estado) values ('prueba_max_meses', '{"titulado": true}', 5, 'meses', date '1990-01-01', date '1999-12-31', 'x', current_date, 'proyecto');
  perform pg_temp.igual('13 · un valor de otras fechas sí cabe', (select count(*)::text from public.lab_regla where clave = 'prueba_max_meses' and ambito = '{"titulado": true}'), '2');
  perform pg_temp.falla('e1', 'insert into public.lab_regla (clave, valor, unidad, desde, norma, consultado, estado) values (''x'', 1, ''x'', current_date, ''x'', current_date, ''proyecto'') returning to_jsonb(lab_regla.*)', 'permission denied');
  perform pg_temp.igual('13 · cualquiera con sesión las lee', (pg_temp.como('e7', 'select to_jsonb((select count(*) from public.lab_regla) > 0)'))::text, 'true');

  -- 14 · Nada de usuarios, cursos ni cuotas
  perform pg_temp.igual('14 · usuarios, PIN, perfiles, cursos y cuotas sin cambios', pg_temp.intocable(), v_intocable);
  perform pg_temp.igual('14 · ninguna ficha nueva con cursos', (select count(*)::text from public.training_path_progress p join public.employees e on e.id = p.employee_id where e.account_id = pg_temp.i('a0')), '0');
end $$;

-- La regla de prueba de arriba no es de la siembra: se quita, o la vuelta atrás se para (a propósito).
delete from public.lab_regla where norma = 'x';
-- La vuelta atrás deja la base como estaba: sin las funciones ni la tabla.
\i supabase/vuelta-atras/20261227T0800_alt1a_alta_completa_base.down.sql
select (to_regclass('public.lab_regla') is null and to_regprocedure('public.lab_alta_guardar(jsonb)') is null and to_regprocedure('public.lab_alta_falta(uuid)') is null) as quitado \gset
\if :quitado
\echo ok · vuelta atrás: fuera lo nuevo
\else
\echo FALLA: la vuelta atrás no quitó todo
select 1/0;
\endif
rollback;

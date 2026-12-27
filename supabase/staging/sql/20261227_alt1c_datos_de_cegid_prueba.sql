-- supabase/staging/sql/20261227_alt1c_datos_de_cegid_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T1600 (ALT1c · dónde guardar lo que Cegid sí tiene) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA ALT1c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select to_regprocedure('public._lab_iban_valido(text)') is null as falta_lab3b \gset
\if :falta_lab3b
\i supabase/migrations/20261227T0700_casogr_lab3b_importador_listados.sql
\endif
-- La ALT1a y la ALT1b tienen que estar. Se pasa la ALT1c, su vuelta atrás y otra vez la ALT1c.
select to_regprocedure('public.lab_alta_guardar(jsonb)') is null as falta_alt1a \gset
\if :falta_alt1a
\i supabase/migrations/20261227T0800_alt1a_alta_completa_base.sql
\endif
select not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'lab_contrato_condicion' and column_name = 'pagas_anuales') as falta_alt1b \gset
\if :falta_alt1b
\i supabase/migrations/20261227T1200_alt1b_pagas_y_previsible.sql
\endif
\i supabase/migrations/20261227T1600_f8k2xg_alt1c_datos_de_cegid.sql
\i supabase/vuelta-atras/20261227T1600_f8k2xg_alt1c_datos_de_cegid.down.sql
\i supabase/migrations/20261227T1600_f8k2xg_alt1c_datos_de_cegid.sql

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
  if a is distinct from b then raise exception 'PRUEBA ALT1c · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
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
do $$
declare
  r jsonb; v_antes text := pg_temp.intocable(); v_emp uuid; v_con uuid; q jsonb; v_todo jsonb;
  v_fotos text := 'data:image/jpeg;base64,AAAA';
begin
  v_todo := jsonb_build_object(
    'via', jsonb_build_object('tipo', 'Calle', 'numero', '12', 'escalera', 'B', 'piso', '3', 'puerta', 'A', 'municipio', '28079'),
    'nombre_pila', 'Persona', 'apellido1', 'Inventada', 'apellido2', 'Ficticia', 'documento_tipo', 'nif', 'no_residente', false,
    'codigo_trabajador', '0013', 'telefono_fijo', '900000000', 'estado_civil', 'soltero', 'estudios', 'Ejemplo', 'profesion', 'Ejemplo', 'autonomo', false, 'foto', v_fotos,
    'cobro', jsonb_build_object('iban2', 'ES9121000418450200051332', 'iban3', 'ES00 mal', 'fijo_principal', '500', 'cuenta_contable', '46500001'),
    'contrato', jsonb_build_object('clave', '100', 'fecha_alta', (current_date + 30)::text, 'oficina_empleo', 'Ejemplo', 'sepe_emitido_el', '2027-01-02',
      'sepe_presentado_el', '2027-01-03', 'sepe_identificador', 'E-00-0000000', 'funciones', 'Sala', 'antiguedad_tope', '2030-01-01', 'antiguedad_pct', '5', 'antiguedad_solo_trabajado', true),
    'condicion', jsonb_build_object('jornada', 'completa', 'convenio_codigo', 'HOST', 'categoria', 'C1', 'pagas', 14, 'ocupacion_at', 'a', 'tipo_contratacion', 'normal',
      'colectivo', '951', 'pluriempleo', false, 'guarda_legal', true, 'cotizacion_especial', false, 'hijo_autonomo', false, 'irpf_min_pct', '2', 'irpf_max_pct', '30',
      'horario', '{"1":{"m":["09:00","13:00"],"t":["16:00","20:00"]}}'::jsonb, 'bonificaciones', '[{"texto":"Bonificación inventada","desde":"2027-01-01"}]'::jsonb),
    'salario', jsonb_build_object('importe', '1200', 'periodicidad', 'mes', 'origen', 'convenio'),
    'conceptos', '[{"nombre":"Mejora voluntaria","importe":"180","periodicidad":"mes"}]'::jsonb,
    'irpf', jsonb_build_object('situacion_familiar', 3, 'ejercicio', '2027', 'ceuta_melilla_palma', 'la_palma', 'rentas_irregulares', '10', 'otros_gastos', '20', 'prevision_retribucion', '20000'));

  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(3001), v_todo));
  perform pg_temp.igual('1 · entero, ok', r ->> 'ok', 'true');
  v_emp := (r ->> 'employee_id')::uuid; v_con := (r ->> 'contrato_id')::uuid;
  perform pg_temp.igual('1 · persona', (select concat_ws('|', tipo_via, via_numero, via_escalera, via_piso, via_puerta, municipio_codigo, nombre_pila, apellido1, apellido2,
      documento_tipo, no_residente, telefono_fijo, estado_civil, estudios, profesion, autonomo, codigo_cegid, iban2, coalesce(iban3, '-'), iban_fijo_principal, cuenta_contable)
      from public.lab_persona where employee_id = v_emp),
    'Calle|12|B|3|A|28079|Persona|Inventada|Ficticia|nif|f|900000000|soltero|Ejemplo|Ejemplo|f|0013|ES9121000418450200051332|-|500|46500001');
  perform pg_temp.igual('1 · foto', (select photo from public.employees where id = v_emp), v_fotos);
  perform pg_temp.igual('1 · iban3 malo avisa', (r -> 'avisos' @> '[{"codigo":"iban3_malo"}]')::text, 'true');
  perform pg_temp.igual('1 · contrato', (select concat_ws('|', oficina_empleo, sepe_emitido_el, sepe_presentado_el, sepe_identificador, funciones, antiguedad_tope, antiguedad_pct, antiguedad_solo_trabajado)
      from public.lab_contrato where id = v_con), 'Ejemplo|2027-01-02|2027-01-03|E-00-0000000|Sala|2030-01-01|5|t');
  perform pg_temp.igual('1 · condición', (select concat_ws('|', ocupacion_at, tipo_contratacion, colectivo, pluriempleo, guarda_legal, cotizacion_especial, hijo_autonomo, irpf_min_pct, irpf_max_pct,
      horario #>> '{1,t,1}', bonificaciones #>> '{0,texto}') from public.lab_contrato_condicion where contrato_id = v_con), 'a|normal|951|f|t|f|f|2|30|20:00|Bonificación inventada');
  perform pg_temp.igual('1 · conceptos', (select string_agg(concepto_codigo || ':' || importe::int || ':' || origen, ',' order by concepto_codigo) from public.lab_persona_concepto where contrato_id = v_con),
    'PACTADO_1:180:pactado,SALARIO_BASE:1200:convenio');
  perform pg_temp.igual('1 · 145', (select concat_ws('|', ejercicio, ceuta_melilla_palma, rentas_irregulares, otros_gastos, prevision_retribucion) from public.lab_modelo_145 where employee_id = v_emp),
    '2027|la_palma|10|20|20000');

  -- 2 · Lo mal escrito no guarda nada
  for q in select * from jsonb_array_elements('[{"estado_civil":"x"},{"condicion":{"jornada":"completa","ocupacion_at":"z"}},{"condicion":{"jornada":"completa","colectivo":"000"}},
      {"condicion":{"jornada":"completa","irpf_min_pct":"30","irpf_max_pct":"10"}},{"condicion":{"jornada":"completa","horario":{"1":{"m":["9","13:00"]}}}},
      {"condicion":{"jornada":"completa","bonificaciones":[{"desde":"2027-01-01"}]}},{"conceptos":[{"nombre":"x","importe":"-1"}]},{"cobro":{"fijo_principal":"-2"}},
      {"foto":"http://example.invalid/a.jpg"},{"autonomo":"quizá"}]') loop
    r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(3002), q));
    perform pg_temp.igual('2 · no guarda ' || q::text, r ->> 'ok', 'false');
  end loop;
  perform pg_temp.igual('2 · nadie con ese NIF', (select count(*)::text from public.employees where dni = pg_temp.nif(3002)), '0');

  -- 3 · El código de otra persona de la misma empresa: no se guarda nada del alta
  perform pg_temp.falla('e1', format('select public.lab_alta_guardar(%L)', pg_temp.min(pg_temp.nif(3003), '{"codigo_trabajador":"0013"}')), 'código de Cegid');
  perform pg_temp.igual('3 · tampoco quedó la ficha', (select count(*)::text from public.employees where dni = pg_temp.nif(3003)), '0');

  -- 4 · La mínima sigue igual: nada de lo nuevo
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(3004)));
  perform pg_temp.igual('4 · mínima, ok', r ->> 'ok', 'true');
  perform pg_temp.igual('4 · sin datos nuevos', (select count(*)::text from public.lab_contrato_condicion where contrato_id = (r ->> 'contrato_id')::uuid
      and ocupacion_at is null and horario is null and pluriempleo is null and bonificaciones = '[]'), '1');

  -- 5 · Cambiar la categoría copia todo (pagas, horario, lo nuevo)
  update public.lab_contrato_condicion set vigente_desde = current_date - 10 where contrato_id = v_con;
  perform pg_temp.como('e1', format('select public.lab_poner_categoria(%L, %L)', v_con, 'C2'));
  perform pg_temp.igual('5 · la nueva lo lleva todo', (select concat_ws('|', categoria, pagas_anuales, ocupacion_at, horario #>> '{1,m,0}', irpf_max_pct)
      from public.lab_contrato_condicion where contrato_id = v_con and vigente_hasta is null), 'C2|14|a|09:00|30');

  -- 5b · Reingreso con mudanza: la dirección va en bloque, el código se conserva y el cambio de cuenta queda apuntado
  update public.employees set active = false, end_date = current_date + 40 where id = v_emp;
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(3001), jsonb_build_object('reingreso', true, 'domicilio', 'Avenida Nueva', 'via', jsonb_build_object('tipo', 'Avenida', 'numero', '99'),
        'codigo_trabajador', '77', 'cobro', jsonb_build_object('iban2', 'ES7921000813610123456789'),
        'contrato', jsonb_build_object('clave', '100', 'fecha_alta', ' ' || (current_date + 60)::text || ' ', 'sepe_emitido_el', ' 2027-03-01 '))));
  perform pg_temp.igual('5b · reingreso, ok', r ->> 'ok', 'true');
  perform pg_temp.igual('5b · dirección en bloque', (select concat_ws('|', tipo_via, via_numero, coalesce(via_escalera, '-'), coalesce(via_piso, '-'), coalesce(municipio_codigo, '-'), codigo_cegid, apellido1)
      from public.lab_persona where employee_id = v_emp), 'Avenida|99|-|-|-|0013|Inventada');
  perform pg_temp.igual('5b · avisa del código', (r -> 'avisos' @> '[{"codigo":"codigo_distinto"}]')::text, 'true');
  perform pg_temp.igual('5b · fecha con espacios', (select sepe_emitido_el::text from public.lab_contrato where id = (r ->> 'contrato_id')::uuid), '2027-03-01');
  perform pg_temp.igual('5b · cuenta apuntada', (select count(*)::text from public.lab_cambio where employee_id = v_emp and campo = 'iban2'), '1');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(3006), '{"conceptos":[{"codigo":"SALARIO_BASE","nombre":"x","importe":"1"}]}'));
  perform pg_temp.igual('5c · concepto repetido, no guarda', r ->> 'ok', 'false');

  -- 6 · Permisos: las internas no se llaman, y quien no puede con la empresa no guarda
  perform pg_temp.falla('e1', 'select public._lab_alta_extra_faltan(''{}''::jsonb)', 'permission denied');
  perform pg_temp.falla('e1', format('select public._lab_alta_ampliar(%L,%L,%L,%L,''{}''::jsonb)', pg_temp.i('a0'), v_emp, v_con, v_con), 'permission denied');
  perform pg_temp.falla('e6', format('select public.lab_alta_guardar(%L)', pg_temp.min(pg_temp.nif(3005))), 'NO_AUTORIZADO');
  perform pg_temp.falla('e3', format('select public.lab_alta_guardar(%L)', pg_temp.min(pg_temp.nif(3005))), 'EMPRESA_AJENA');
  perform pg_temp.igual('7 · lo que no se toca (usuarios, perfiles, cursos, cuotas)', pg_temp.intocable(), v_antes);
end $$;
rollback;

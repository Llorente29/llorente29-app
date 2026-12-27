-- supabase/staging/sql/20261227_alt1b_pagas_previsible_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T1200 (ALT1b · pagas en «Qué falta» y aviso del temporal previsible) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta.
-- Despacho A0 (marca): empresas c1 y c2. Despacho B0 (marca): empresa c3. Restaurante F0 (sin marca): empresa c4.
-- e1 administrador de A0 · e2 laboral SOLO de c1 (nivel 3) · e3 administrador de B0 · e4 administrador de F0 · e6 laboral de c1 solo para leer (nivel 1)
-- e7 trabajador de A0 (sin perfil de Laboral).
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA ALT1b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select to_regprocedure('public._lab_iban_valido(text)') is null as falta_lab3b \gset
\if :falta_lab3b
\i supabase/migrations/20261227T0700_casogr_lab3b_importador_listados.sql
\endif
-- La ALT1a tiene que estar. Se pasa la ALT1b, su vuelta atrás y otra vez la ALT1b.
select to_regprocedure('public.lab_alta_guardar(jsonb)') is null as falta_alt1a \gset
\if :falta_alt1a
\i supabase/migrations/20261227T0800_alt1a_alta_completa_base.sql
\endif
\i supabase/migrations/20261227T1200_alt1b_pagas_y_previsible.sql
\i supabase/vuelta-atras/20261227T1200_alt1b_pagas_y_previsible.down.sql
\i supabase/migrations/20261227T1200_alt1b_pagas_y_previsible.sql

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('1b1b0000-0000-4000-8000-0000000000' || n)::uuid $$;
-- Un NIF con su letra, a partir de un número
create function pg_temp.nif(n int) returns text language sql immutable as $$ select lpad(n::text, 8, '0') || substr('TRWAGMYFPDXBNJZSQVHLCKE', (n % 23) + 1, 1) $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba ALT1b', 'prueba-alt1b', 'sumied'),
  (pg_temp.i('b0'), 'Otro Despacho de Prueba ALT1b', 'prueba-alt1b-b', 'sumied'), (pg_temp.i('f0'), 'Restaurante de Prueba ALT1b', 'prueba-alt1b-f', null);
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111', true), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222', true),
  (pg_temp.i('c3'), pg_temp.i('b0'), 'Empresa del Otro Despacho, S.L.', 'B00000333', true), (pg_temp.i('c4'), pg_temp.i('f0'), 'Restaurante Inventado, S.L.', 'B00000444', true),
  (pg_temp.i('c5'), pg_temp.i('a0'), 'Empresa Apagada Inventada, S.L.', 'B00000555', false);
insert into public.locations (id, account_id, company_id, name) values (pg_temp.i('91'), pg_temp.i('a0'), pg_temp.i('c1'), 'Centro de c1'),
  (pg_temp.i('92'), pg_temp.i('a0'), pg_temp.i('c2'), 'Centro de c2'), (pg_temp.i('93'), pg_temp.i('b0'), pg_temp.i('c3'), 'Centro de otro despacho');
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-alt1b.example' from unnest(array['e1','e2','e3','e4','e6','e7']) n;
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
  if a is distinct from b then raise exception 'PRUEBA ALT1b · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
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
do $$
declare r jsonb; v_antes text := pg_temp.intocable();
begin
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(2001)));
  perform pg_temp.igual('1 · mínima, ok', r ->> 'ok', 'true');
  perform pg_temp.igual('1 · falta las pagas', (r #> '{falta,nomina}' @> '[{"campo":"pagas"}]')::text, 'true');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(2002), '{"condicion":{"jornada":"completa","pagas":14,"pagas_prorrateadas":false}}'));
  perform pg_temp.igual('2 · ok', r ->> 'ok', 'true');
  perform pg_temp.igual('2 · ya no falta pagas', (r #> '{falta,nomina}' @> '[{"campo":"pagas"}]')::text, 'false');
  perform pg_temp.igual('2 · guardadas', (select pagas_anuales || ':' || pagas_prorrateadas from public.lab_contrato_condicion where contrato_id = (r ->> 'contrato_id')::uuid), '14:false');
  perform pg_temp.igual('2 · _lab_alta_falta_de y lab_alta_falta dan lo mismo', public._lab_alta_falta_de((r ->> 'employee_id')::uuid)::text,
    (pg_temp.como('e1', format('select public.lab_alta_falta(%L)', (r ->> 'employee_id')::uuid)))::text);
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(2003), '{"condicion":{"jornada":"completa","pagas":20}}'));
  perform pg_temp.igual('3 · 20 pagas, no guarda', (r ->> 'ok') || (r #>> '{faltan,0,campo}'), 'falsepagas');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(2003), '{"condicion":{"jornada":"completa","pagas":"x"}}'));
  perform pg_temp.igual('3 · pagas «x», no guarda', (r ->> 'ok') || (r #>> '{faltan,0,campo}'), 'falsepagas');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(2004), jsonb_build_object('contrato', jsonb_build_object('clave', '402', 'fecha_alta', (current_date + 30)::text, 'fecha_fin', (current_date + 129)::text, 'motivo_temporal', 'previsible'))));
  perform pg_temp.igual('4 · ok', r ->> 'ok', 'true');
  perform pg_temp.igual('4 · 100 días: avisa', (r -> 'avisos' @> '[{"codigo":"previsible_90_dias"}]')::text, 'true');
  perform pg_temp.igual('4 · motivo guardado', (select motivo_temporal from public.lab_contrato where id = (r ->> 'contrato_id')::uuid), 'previsible');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(2005), jsonb_build_object('contrato', jsonb_build_object('clave', '402', 'fecha_alta', (current_date + 30)::text, 'fecha_fin', (current_date + 89)::text, 'motivo_temporal', 'previsible'))));
  perform pg_temp.igual('4 · 60 días: no avisa de pasarse', (r -> 'avisos' @> '[{"codigo":"previsible_90_dias"}]')::text, 'false');
  perform pg_temp.igual('4 · 60 días: recuerda la suma', (r -> 'avisos' @> '[{"codigo":"previsible_90_suma"}]')::text, 'true');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(2006), jsonb_build_object('contrato', jsonb_build_object('clave', '402', 'fecha_alta', (current_date + 30)::text, 'fecha_fin', (current_date + 129)::text, 'motivo_temporal', 'imprevisible'))));
  perform pg_temp.igual('4 · imprevisible: sin aviso de 90', (r -> 'avisos' @> '[{"codigo":"previsible_90_dias"}]')::text, 'false');
  r := pg_temp.alta('e1', pg_temp.min(pg_temp.nif(2007), jsonb_build_object('contrato', jsonb_build_object('clave', '402', 'fecha_alta', (current_date + 30)::text, 'fecha_fin', (current_date + 129)::text, 'motivo_temporal', 'raro'))));
  perform pg_temp.igual('4 · motivo raro, no guarda', (r ->> 'ok') || (r #>> '{faltan,0,campo}'), 'falsemotivo_temporal');
  perform pg_temp.igual('5 · lo que no se toca (usuarios, perfiles, cursos, cuotas)', pg_temp.intocable(), v_antes);
  perform pg_temp.falla('e4', format('select public.lab_alta_guardar(%L)', pg_temp.min(pg_temp.nif(2008), '{}', 'c4')), 'SOLO_DESPACHOS');
end $$;
rollback;

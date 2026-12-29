-- supabase/staging/sql/20261228_l9wv1n_equivalencias_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261228T0800 (equivalencia de categorías) y de su vuelta atrás. En una transacción con ROLLBACK. Todo inventado (T11).
-- Despacho A0, empresas C1 y C2: e1 administrador · e3 laboral solo de C1 · e4 laboral, solo ver · e5 trabajador. Despacho B0: e6. Cuenta F0: e7.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA EQUIV: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('1c2e0000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba EQUIV', 'prueba-equiv', 'sumied'), (pg_temp.i('b0'), 'Otro Despacho de Prueba EQUIV', 'prueba-equiv-b', 'sumied'),
  (pg_temp.i('f0'), 'Cuenta sin Marca de Prueba EQUIV', 'prueba-equiv-f', null);
insert into public.company (id, account_id, legal_name, tax_id, is_active, fiscal_city, fiscal_postal_code) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa Inventada Uno, S.L.', 'B00000111', true, 'Madrid', '28001'), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa Inventada Dos, S.L.', 'B00000222', true, 'Madrid', '28001'),
  (pg_temp.i('c3'), pg_temp.i('b0'), 'Empresa Inventada Tres, S.L.', 'B00000333', true, 'Madrid', '28001'), (pg_temp.i('c4'), pg_temp.i('f0'), 'Empresa Inventada Cuatro, S.L.', 'B00000444', true, 'Madrid', '28001');
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-equiv.example' from unnest(array['e1','e3','e4','e5','e6','e7']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A'), (pg_temp.i('e3'), pg_temp.i('a0'), 'worker', true, 'Laboral una'), (pg_temp.i('e4'), pg_temp.i('a0'), 'worker', true, 'Laboral lee'),
  (pg_temp.i('e5'), pg_temp.i('a0'), 'worker', true, 'Trabajador'), (pg_temp.i('e6'), pg_temp.i('b0'), 'admin', true, 'Admin B'), (pg_temp.i('e7'), pg_temp.i('f0'), 'admin', true, 'Admin F');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e3'), 'laboral', '{"personal": 3}', false, array[pg_temp.i('c1')]), (pg_temp.i('a0'), pg_temp.i('e4'), 'laboral', '{"personal": 1}', true, '{}');
insert into public.locations (id, account_id, company_id, name) values (pg_temp.i('d1'), pg_temp.i('a0'), pg_temp.i('c1'), 'Centro Inventado Uno'), (pg_temp.i('d2'), pg_temp.i('a0'), pg_temp.i('c2'), 'Centro Inventado Dos');

-- Personas de A0 (p1 a p6) y de F0 (p8, p9), con el convenio 900 en su contrato salvo p5, que no dice ninguno. p6, sin categoría. p4, a media jornada.
insert into public.employees (id, account_id, company_id, name, active, start_date, birth_date)
select pg_temp.i(n), pg_temp.i(a), pg_temp.i(c), 'Persona Inventada ' || n, true, '2024-01-01', '1990-01-01'
  from (values ('01', 'a0', 'c1'), ('02', 'a0', 'c1'), ('03', 'a0', 'c1'), ('04', 'a0', 'c1'), ('05', 'a0', 'c1'), ('06', 'a0', 'c2'), ('08', 'f0', 'c4'), ('09', 'f0', 'c4')) t(n, a, c);
update public.employees set location_id = pg_temp.i('d1') where id = pg_temp.i('05');
insert into public.lab_persona (employee_id, account_id, irpf_cegid_pct) select e.id, e.account_id, 12.5 from public.employees e where e.account_id in (pg_temp.i('a0'), pg_temp.i('f0'));
insert into public.lab_contrato (id, account_id, company_id, employee_id, numero, clave, fecha_alta, origen)
select pg_temp.i('1' || right(e.id::text, 1)), e.account_id, e.company_id, e.id, '1', '100', '2024-01-01', 'sumied' from public.employees e where e.account_id in (pg_temp.i('a0'), pg_temp.i('f0'));
insert into public.lab_contrato_condicion (account_id, contrato_id, vigente_desde, grupo_cotizacion, jornada, coef_parcial, pagas_anuales, pagas_prorrateadas, cuenta_cotizacion, convenio_codigo, categoria)
select k.account_id, k.id, k.fecha_alta, '5', case t.n when '04' then 'parcial' else 'completa' end, case t.n when '04' then 0.5 end, 14, true, '0111 28 0000001 01', case when t.n <> '05' then '900' end, t.cat
  from (values ('01', '10'), ('02', '10'), ('03', '20'), ('04', '20'), ('05', '10'), ('06', null), ('08', '10'), ('09', null)) t(n, cat) join public.lab_contrato k on k.employee_id = pg_temp.i(t.n);
insert into public.lab_persona_concepto (account_id, employee_id, contrato_id, concepto_codigo, importe, periodicidad, origen, vigente_desde)
select k.account_id, k.employee_id, k.id, 'salario_base', t.importe, 'paga', 'pactado', k.fecha_alta from (values ('02', 1250), ('03', 1400), ('08', 1300)) t(n, importe) join public.lab_contrato k on k.employee_id = pg_temp.i(t.n);

-- Lo que trajo Cegid, en A0 y en F0: dos categorías y dos conceptos, con su fecha de revisión.
insert into public.lab_convenio (account_id, codigo, nombre, codigo_oficial, horas_anuales, horas_dia, vacaciones, paga_13, paga_14, datos)
select pg_temp.i(a), '900', 'CONVENIO INVENTADO', '28999999999999', 1780, 8, '30 días naturales', 'PAGA DE JUNIO, pago 20/06, devengo 01/07-30/06', 'PAGA DE DICIEMBRE, pago 20/12, devengo 01/01-31/12',
  '{"Nombre": "CONVENIO INVENTADO", "Paga 13": "PAGA DE JUNIO, pago 20/06, devengo 01/07-30/06", "Paga 14": "PAGA DE DICIEMBRE, pago 20/12, devengo 01/01-31/12", "Horas día": "8", "Horas anuales": "1780", "Fecha revisión": "01/01/2025"}' from unnest(array['a0', 'f0']) a;
insert into public.lab_convenio_tabla (account_id, convenio_codigo, categoria, categoria_nombre, concepto_codigo, concepto_nombre, importe, modo_pago)
select pg_temp.i(a), '900', cat, 'CATEGORIA ' || cat, con, nom, imp, 'Mensual' from unnest(array['a0', 'f0']) a,
  (values ('10', 'salario_base', 'SALARIO BASE', 1200), ('10', 'plus_convenio', 'PLUS', 100), ('20', 'salario_base', 'SALARIO BASE', 1300), ('20', 'plus_convenio', 'PLUS', 100)) t(cat, con, nom, imp);

do $$ begin if not has_table_privilege('service_role', 'public.lab_concepto_base', 'select') then
  grant select on all tables in schema public to service_role; alter role service_role bypassrls; end if; end $$;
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
    if position(con in sqlerrm) > 0 then return; end if;
    raise exception 'EQUIV: falló con «%», no con «%»', sqlerrm, con;
  end;
  raise exception 'EQUIV: no falló, se esperaba «%»: %', con, q;
end $$;
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'EQUIV · %: ha dado «%» y se esperaba «%»', p_que, a, b; end if; end $$;
-- Todo lo que ve la ficha y lo que recibe el cálculo, de cada persona.
create function pg_temp.foto() returns jsonb language plpgsql as $$
declare r jsonb := '{}'; x record;
begin
  for x in select t.u, t.n from (values ('e1', '01'), ('e1', '02'), ('e1', '03'), ('e1', '04'), ('e1', '05'), ('e1', '06'), ('e7', '08'), ('e7', '09')) t(u, n) loop
    r := r || jsonb_build_object(x.n, pg_temp.como(x.u, format('select public.lab_ficha(%L)', pg_temp.i(x.n))));
  end loop;
  return r || jsonb_build_object('nominas', (select jsonb_agg(p.entrada - 'convenio' || jsonb_build_object('horas', p.entrada #> '{convenio,horas_dia}') order by p.employee_id) from public._nom_personas(pg_temp.i('a0'), pg_temp.i('c1'), 2026, 5) p));
end $$;

-- La base local no trae esta regla; staging, sí.
insert into public.conta_acceso_regla (orden, tipo, patron, modulo, apartado, propia, por_que)
select 30, 'ambos', '^(lab_[a-z0-9_]+|conta_propuesta_nomina[a-z_]*)$', 'personal', 'laboral', true, 'Laboral de Sumied'
 where not exists (select 1 from public.conta_acceso_regla where 'lab_concepto_en' ~ patron);

-- 1 · Quitarla, ponerla y ver que nada de lo que ya había cambia
select to_regclass('public.lab_convenio_equivalencia') is not null as ya_esta \gset
\if :ya_esta
delete from public.lab_convenio_equivalencia;
\i supabase/vuelta-atras/20261228T0800_l9wv1n_equivalencia_categorias.down.sql
\endif
create temp table antes on commit drop as select pg_temp.foto() as f;
create temp table funciones_antes on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace;
\i supabase/migrations/20261228T0800_l9wv1n_equivalencia_categorias.sql
do $$ begin perform pg_temp.igual('1 · la ficha y el cálculo, iguales', pg_temp.foto()::text, (select f::text from antes)); end $$;
\i supabase/vuelta-atras/20261228T0800_l9wv1n_equivalencia_categorias.down.sql
do $$ begin
  if to_regclass('public.lab_convenio_equivalencia') is not null
     or exists ((select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace except select f, h from funciones_antes)
                union all (select f, h from funciones_antes except select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace)) then
    raise exception 'EQUIV: la vuelta atrás no lo deja como estaba';
  end if;
end $$;
\i supabase/migrations/20261228T0800_l9wv1n_equivalencia_categorias.sql
\i supabase/migrations/20261228T0800_l9wv1n_equivalencia_categorias.sql

-- La tabla nueva del convenio 900, como la del boletín: las mismas categorías con otro nombre (A = «10», B = «20») y más sueldo.
create function pg_temp.tabla_nueva() returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.lab_convenio_version (account_id, convenio_codigo, nombre, desde, estado, origen) values (pg_temp.i('a0'), '900', 'CONVENIO INVENTADO', '2026-01-01', 'borrador', 'mano') returning id into v_id;
  insert into public.lab_convenio_importe (version_id, categoria, categoria_nombre, concepto_codigo, concepto_nombre, importe)
    select v_id, t.cat, 'Nivel ' || t.cat, t.con, t.con, t.imp from (values ('A', 'salario_base', 1350), ('A', 'plus_convenio', 100), ('B', 'salario_base', 1450), ('B', 'plus_convenio', 100)) t(cat, con, imp);
  insert into public.lab_convenio_paga (version_id, orden, nombre) values (v_id, 1, 'Junio'), (v_id, 2, 'Diciembre');
  insert into public.lab_convenio_regla (version_id, clave, valor) values (v_id, 'antiguedad', '{"tipo": "no"}');
  return v_id;
end $$;
create function pg_temp.fila(r jsonb, n text) returns text language sql as $$
  select concat_ws(' ', x ->> 'falta', x ->> 'categoria_nueva', x ->> 'luego') from jsonb_array_elements(r -> 'filas') x where x ->> 'employee_id' = pg_temp.i(n)::text $$;
create function pg_temp.tablas(n text) returns text language sql as $$
  select concat_ws(' ', (select string_agg(concat_ws(' ', t ->> 'categoria', i ->> 'importe'), ', ') from jsonb_array_elements(p.entrada #> '{convenio,tablas}') t, jsonb_array_elements(t -> 'importes') i
                           where i ->> 'concepto' = 'salario_base')) from public._nom_personas(pg_temp.i('a0'), pg_temp.i('c1'), 2026, 5) p where p.employee_id = pg_temp.i(n) $$;

do $$
declare v_id uuid := pg_temp.tabla_nueva(); r jsonb;
begin
  r := pg_temp.como('e1', format('select public.lab_convenio_comparar(%L)', v_id));
  perform pg_temp.igual('2 · sin pareja, no está', pg_temp.fila(r, '01'), 'categoria_desconocida');

  -- 3 · Quién puede, y qué no se admite
  perform pg_temp.falla('e4', $q$select public.lab_convenio_emparejar('900', '[{"categoria": "10", "nueva": "A"}]')$q$, 'NO_AUTORIZADO');
  perform pg_temp.falla('e5', $q$select public.lab_convenio_emparejar('900', '[{"categoria": "10", "nueva": "A"}]')$q$, 'NO_AUTORIZADO');
  perform pg_temp.falla('e6', $q$select public.lab_convenio_emparejar('900', '[{"categoria": "10", "nueva": "A"}]')$q$, 'NO_EXISTE');
  r := pg_temp.como('e1', $q$select public.lab_convenio_emparejar('900', '[{"categoria": "10", "nueva": "A"}, {"categoria": "20", "nueva": "Z"}]')$q$);
  perform pg_temp.igual('3 · una mala, no entra ninguna', concat_ws(' ', r ->> 'ok', (select count(*) from public.lab_convenio_equivalencia)), 'false 0');
  r := pg_temp.como('e1', $q$select public.lab_convenio_emparejar('900', '[{"categoria": "99", "nueva": "A"}]')$q$);
  perform pg_temp.igual('3 · la de origen tiene que existir', r ->> 'ok', 'false');

  r := pg_temp.como('e1', $q$select public.lab_convenio_emparejar('900', '[{"categoria": "10", "nueva": "A"}, {"categoria": "20", "nueva": "B"}]')$q$);
  perform pg_temp.igual('3 · entran', concat_ws(' ', r ->> 'ok', r ->> 'puestas'), 'true 2');
  perform pg_temp.igual('3 · quién y con qué nombre', (select concat_ws(' ', decidido_por = pg_temp.i('e1'), categoria_nombre) from public.lab_convenio_equivalencia where categoria = '10'), 't CATEGORIA 10');
  perform pg_temp.igual('3 · quien solo ve, las lee', pg_temp.como('e4', 'select to_jsonb(count(*)) from public.lab_convenio_equivalencia')::text, '2');
  perform pg_temp.igual('3 · otro despacho, no', pg_temp.como('e6', 'select to_jsonb(count(*)) from public.lab_convenio_equivalencia')::text, '0');
  perform pg_temp.igual('3 · el trabajador, no', pg_temp.como('e5', 'select to_jsonb(count(*)) from public.lab_convenio_equivalencia')::text, '0');
  perform pg_temp.igual('3 · con la de Cegid nada cambia', pg_temp.foto()::text, (select f::text from antes));

  -- 4 · Con la pareja, la comparación y la activación
  r := pg_temp.como('e1', format('select public.lab_convenio_comparar(%L)', v_id));
  -- 1.350 × 14 + 100 × 12 = 20.100 al año (el plus no entra en las pagas).
  perform pg_temp.igual('4 · se compara con la suya', pg_temp.fila(r, '01'), 'A 20100.00');
  perform pg_temp.igual('4 · se activa', pg_temp.como('e1', format('select public.lab_convenio_activar(%L, true)', v_id)) ->> 'ok', 'true');
  perform pg_temp.igual('4 · al cálculo le llega la suya, con el nombre del contrato', pg_temp.tablas('01'), '10 1350');
  perform pg_temp.igual('4 · _lab_convenio_tablas devuelve lo de la emparejada', public._lab_convenio_tablas(pg_temp.i('a0'), '900', '20', '2026-05-01', '2026-05-31') #>> '{0,categoria}', '20');
  perform pg_temp.igual('4 · y sus importes', jsonb_array_length(public._lab_convenio_tablas(pg_temp.i('a0'), '900', '20', '2026-05-01', '2026-05-31') #> '{0,importes}')::text, '2');
  perform pg_temp.igual('4 · la categoría del contrato no se toca', (select categoria from public.lab_contrato_condicion where contrato_id = pg_temp.i('11')), '10');
  r := pg_temp.como('e1', format('select public.lab_ficha(%L)', pg_temp.i('01')));
  perform pg_temp.igual('4 · la ficha la nombra y da su mínimo', concat_ws(' ', r #>> '{contrato,categoria_nombre}', r #>> '{salario,minimo_porque}', (r #>> '{salario,minimo_convenio}') is not null), 'CATEGORIA 10 t');
  perform pg_temp.igual('4 · se puede seguir eligiendo', (select count(*)::text from public.lab_convenio_vigente where account_id = pg_temp.i('a0') and convenio_codigo = '900' and categoria in ('10', '20') and concepto_codigo = 'salario_base'), '2');
  perform pg_temp.igual('4 · otra cuenta, como estaba', pg_temp.como('e7', format('select public.lab_ficha(%L)', pg_temp.i('08')))::text, (select (f -> '08')::text from antes));

  -- 4b · Otra tabla que la llama de otra manera no pisa la pareja de la que está en vigor
  declare v2 uuid;
  begin
    insert into public.lab_convenio_version (account_id, convenio_codigo, nombre, desde, estado, origen) values (pg_temp.i('a0'), '900', 'CONVENIO INVENTADO', '2027-01-01', 'borrador', 'mano') returning id into v2;
    insert into public.lab_convenio_importe (version_id, categoria, concepto_codigo, importe) values (v2, 'N1', 'salario_base', 1500);
    r := pg_temp.como('e1', $q$select public.lab_convenio_emparejar('900', '[{"categoria": "10", "nueva": "N1"}]')$q$);
    perform pg_temp.igual('4b · quedan las dos', (select string_agg(categoria_nueva, ' ' order by categoria_nueva) from public.lab_convenio_equivalencia where categoria = '10'), 'A N1');
    perform pg_temp.igual('4b · la de en vigor sigue', pg_temp.tablas('01'), '10 1350');
    perform pg_temp.igual('4b · sin filas repetidas en la vista', (select count(*)::text from public.lab_convenio_vigente where account_id = pg_temp.i('a0') and convenio_codigo = '900' and categoria = '10' and concepto_codigo = 'salario_base'), '1');
    perform pg_temp.como('e1', $q$select public.lab_convenio_emparejar('900', '[{"categoria": "10", "antes": "N1"}]')$q$);
    perform pg_temp.como('e1', $q$select public.lab_convenio_emparejar('900', '[{"categoria": "10", "nueva": "B", "antes": "A"}]')$q$);
    perform pg_temp.igual('4b · cambiarla sustituye', (select string_agg(categoria_nueva, ' ') from public.lab_convenio_equivalencia where categoria = '10'), 'B');
    perform pg_temp.como('e1', $q$select public.lab_convenio_emparejar('900', '[{"categoria": "10", "nueva": "A"}]')$q$);
    perform pg_temp.igual('4b · dos de la misma tabla no conviven', (select string_agg(categoria_nueva, ' ') from public.lab_convenio_equivalencia where categoria = '10'), 'A');
  end;

  -- 4c · La puerta de los permisos deja pasar la tabla y la función
  perform pg_temp.igual('4c · clasificadas', (select count(*)::text from public.conta_acceso_recurso where recurso in ('lab_convenio_equivalencia', 'lab_convenio_emparejar')), '2');

  -- 5 · Quitar la pareja lo deja como sin ella
  r := pg_temp.como('e1', $q$select public.lab_convenio_emparejar('900', '[{"categoria": "10", "nueva": "", "antes": "A"}]')$q$);
  perform pg_temp.igual('5 · quitada', r ->> 'quitadas', '1');
  perform pg_temp.igual('5 · sin pareja, el cálculo no encuentra importes', pg_temp.tablas('01'), '');
end $$;
-- La vuelta atrás no borra lo que ha decidido una persona.
savepoint s;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261228T0800_l9wv1n_equivalencia_categorias.down.sql
rollback to savepoint s;
\set ON_ERROR_STOP 1
do $$ begin if to_regclass('public.lab_convenio_equivalencia') is null then raise exception 'EQUIV: la vuelta atrás ha borrado parejas'; end if; end $$;
select 'EQUIVALENCIAS · CORRECTA' as resultado;
rollback;

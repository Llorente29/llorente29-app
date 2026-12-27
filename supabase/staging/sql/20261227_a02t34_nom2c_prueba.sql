-- supabase/staging/sql/20261227_a02t34_nom2c_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T1700 (NOM2c · calcular y guardar las nóminas de un mes) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio.
-- El cálculo se prueba en tests/unit/nomina/mes.test.ts: aquí los importes de cada recibo los pone pg_temp.recibos.
-- Despacho A0, empresas C1 y C2: e1 administrador · e2 laboral de todas las empresas, modificar · e3 laboral solo de C1, modificar · e4 laboral, solo ver · e5 trabajador (es p1).
-- Despacho B0, empresa C3: e6 administrador. Cuenta F0, empresa C4, sin marca (Folvy): e7 administrador.
-- sin usuario: entra como cada persona con set_config('role', 'authenticated') dentro de pg_temp.como.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA NOM2c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('2c2c0000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba NOM2c', 'prueba-nom2c', 'sumied'), (pg_temp.i('b0'), 'Otro Despacho de Prueba NOM2c', 'prueba-nom2c-b', 'sumied'),
  (pg_temp.i('f0'), 'Cuenta sin Marca de Prueba NOM2c', 'prueba-nom2c-f', null);
insert into public.company (id, account_id, legal_name, tax_id, is_active, fiscal_city, fiscal_postal_code) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa Inventada Uno, S.L.', 'B00000111', true, 'Madrid', '28001'), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa Inventada Dos, S.L.', 'B00000222', true, 'Valencia', '46001'),
  (pg_temp.i('c3'), pg_temp.i('b0'), 'Empresa Inventada Tres, S.L.', 'B00000333', true, 'Madrid', '28001'), (pg_temp.i('c4'), pg_temp.i('f0'), 'Empresa Inventada Cuatro, S.L.', 'B00000444', true, 'Madrid', '28001');
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-nom2c.example' from unnest(array['e1','e2','e3','e4','e5','e6','e7']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A'), (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Laboral todas'), (pg_temp.i('e3'), pg_temp.i('a0'), 'worker', true, 'Laboral una'),
  (pg_temp.i('e4'), pg_temp.i('a0'), 'worker', true, 'Laboral lee'), (pg_temp.i('e5'), pg_temp.i('a0'), 'worker', true, 'Trabajador'), (pg_temp.i('e6'), pg_temp.i('b0'), 'admin', true, 'Admin B'),
  (pg_temp.i('e7'), pg_temp.i('f0'), 'admin', true, 'Admin F');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'laboral', '{"personal": 3}', true, '{}'), (pg_temp.i('a0'), pg_temp.i('e3'), 'laboral', '{"personal": 3}', false, array[pg_temp.i('c1')]),
  (pg_temp.i('a0'), pg_temp.i('e4'), 'laboral', '{"personal": 1}', true, '{}');

-- p1 y p2, un mes normal en C1 · p3, en C2 · p4, contrato que acaba el 10/05 y otro que empieza el 11 · p5, de alta en su ficha y sin contrato · p6, se fue en abril · p7, entra en junio · p9, de B0
insert into public.employees (id, account_id, company_id, name, active, start_date, end_date, birth_date)
select pg_temp.i(n), pg_temp.i(a), pg_temp.i(c), 'Persona Inventada ' || n, act, d, h, '1990-01-01' from (values
  ('01', 'a0', 'c1', true, date '2024-01-01', null::date), ('02', 'a0', 'c1', true, '2024-01-01', null), ('03', 'a0', 'c2', true, '2024-01-01', null), ('04', 'a0', 'c1', true, '2024-01-01', null),
  ('05', 'a0', 'c1', true, '2024-01-01', null), ('06', 'a0', 'c1', false, '2024-01-01', '2026-04-30'), ('07', 'a0', 'c1', true, '2026-06-01', null), ('09', 'b0', 'c3', true, '2024-01-01', null)) t(n, a, c, act, d, h);
update public.user_profiles set employee_id = pg_temp.i('01') where user_id = pg_temp.i('e5');
insert into public.lab_persona (employee_id, account_id, irpf_cegid_pct) select e.id, e.account_id, 12.5 from public.employees e where e.account_id in (pg_temp.i('a0'), pg_temp.i('b0'));
insert into public.lab_contrato (id, account_id, employee_id, numero, clave, fecha_alta, fecha_baja, origen)
select pg_temp.i(k), pg_temp.i(a), pg_temp.i(n), num, '100', d, h, 'sumied' from (values
  ('11', 'a0', '01', '1', date '2024-01-01', null::date), ('12', 'a0', '02', '1', '2024-01-01', null), ('13', 'a0', '03', '1', '2024-01-01', null), ('14', 'a0', '04', '1', '2024-01-01', '2026-05-10'),
  ('24', 'a0', '04', '2', '2026-05-11', null), ('16', 'a0', '06', '1', '2024-01-01', '2026-04-30'), ('17', 'a0', '07', '1', '2026-06-01', null), ('19', 'b0', '09', '1', '2024-01-01', null)) t(k, a, n, num, d, h);
insert into public.lab_contrato_condicion (account_id, contrato_id, vigente_desde, grupo_cotizacion, jornada, pagas_anuales, pagas_prorrateadas, cuenta_cotizacion)
select k.account_id, k.id, k.fecha_alta, '5', 'completa', 14, true, '0111 28 0000001 01' from public.lab_contrato k where k.account_id in (pg_temp.i('a0'), pg_temp.i('b0'));
insert into public.lab_persona_concepto (account_id, employee_id, contrato_id, concepto_codigo, importe, periodicidad, origen, vigente_desde)
select k.account_id, k.employee_id, k.id, 'salario_base', 1500, 'paga', 'pactado', k.fecha_alta from public.lab_contrato k where k.account_id in (pg_temp.i('a0'), pg_temp.i('b0'));

-- La base local no da al servidor las tablas de antes; staging y producción, sí. Las de esta migración las da ella.
do $$ begin if not has_table_privilege('service_role', 'public.lab_concepto_base', 'select') then
  grant select on all tables in schema public to service_role; alter role service_role bypassrls; end if; end $$;

-- Quitarla y ponerla dos veces
insert into public.conta_acceso_regla (orden, tipo, patron, modulo, apartado, propia, por_que)
select 30, 'ambos', '^(lab_[a-z0-9_]+|conta_propuesta_nomina[a-z_]*)$', 'personal', 'laboral', true, 'Laboral de Sumied' -- La base local no trae esta regla; staging, sí.
 where not exists (select 1 from public.conta_acceso_regla where 'lab_concepto_en' ~ patron);
select to_regclass('public.nom_mes') is not null as ya_esta \gset
\if :ya_esta
-- Lo que haya de otras pruebas: se quita aquí dentro y el ROLLBACK lo devuelve.
alter table public.nom_mes disable trigger user;
delete from public.nom_mes where id is not null;
delete from public.nom_empresa where company_id is not null;
delete from public.lab_actividad where id is not null;
\i supabase/vuelta-atras/20261227T1700_a02t34_nom2c_mes.down.sql
\endif
select public._acc_clasificar() is not null as clasificado;
create temp table recursos_antes on commit drop as select tipo, recurso, modulo, apartado, nivel, escribe_en, propia, origen from public.conta_acceso_recurso;
create temp table reglas_antes on commit drop as select orden, tipo, patron, modulo, apartado, escribe_en, propia, por_que from public.conta_acceso_regla;
create temp table funciones_antes on commit drop as select p.oid::regprocedure::text as f from pg_proc p where p.pronamespace = 'public'::regnamespace;
\i supabase/migrations/20261227T1700_a02t34_nom2c_mes.sql
\i supabase/vuelta-atras/20261227T1700_a02t34_nom2c_mes.down.sql
do $$ begin
  if exists ((select tipo, recurso, modulo, apartado, nivel, escribe_en, propia, origen from public.conta_acceso_recurso except table recursos_antes)
      union all (table recursos_antes except select tipo, recurso, modulo, apartado, nivel, escribe_en, propia, origen from public.conta_acceso_recurso)) then raise exception 'NOM2c: la vuelta atrás no deja los accesos como estaban'; end if;
  if exists ((select orden, tipo, patron, modulo, apartado, escribe_en, propia, por_que from public.conta_acceso_regla except table reglas_antes) union all
      (table reglas_antes except select orden, tipo, patron, modulo, apartado, escribe_en, propia, por_que from public.conta_acceso_regla)) then raise exception 'NOM2c: la vuelta atrás no deja las reglas de acceso como estaban'; end if;
  if exists (select 1 from pg_class where relnamespace = 'public'::regnamespace and (relname like 'nom\_%' or relname = 'lab_actividad'))
     or exists (select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace except table funciones_antes) then raise exception 'NOM2c: la vuelta atrás deja algo'; end if;
end $$;
\i supabase/migrations/20261227T1700_a02t34_nom2c_mes.sql
\i supabase/migrations/20261227T1700_a02t34_nom2c_mes.sql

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
-- p_user nulo: el servidor.
create function pg_temp.falla(p_user text, q text, con text) returns void language plpgsql as $$
begin
  begin if p_user is null then execute q; else perform pg_temp.como(p_user, q); end if;
  exception when others then
    if position(con in sqlerrm) > 0 then return; end if;
    raise exception 'NOM2c: falló con «%», no con «%»', sqlerrm, con;
  end;
  raise exception 'NOM2c: no falló, se esperaba «%»: %', con, q;
end $$;
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'NOM2c · %: salió «%» y se esperaba «%»', p_que, a, b; end if; end $$;
create function pg_temp.ver(p_user text default 'e1', p_empresa text default 'c1', p_mes int default 5) returns jsonb language sql as $$
  select pg_temp.como(p_user, format('select public.nom_mes_ver(%L, 2026, %s)', pg_temp.i(p_empresa), p_mes)) $$;
create function pg_temp.pasa(p_a text, p_user text default 'e1') returns text language sql as $$
  select concat_ws(' ', r ->> 'ok', (select string_agg(x, ' ') from jsonb_array_elements_text(r -> 'impide') x)) from (select pg_temp.como(p_user, format('select public.nom_mes_estado(%L, 2026, 5, %L)', pg_temp.i('c1'), p_a)) as r) y $$;
-- Un recibo que cuadra: cobra 1.750, cotiza 113,76 y 562,63, retiene 218,75; líquido 1.417,49 y coste 2.312,63. Sin contrato, no calculado.
create function pg_temp.recibos(p_empresa text default 'c1', p_mes int default 5, p_cuenta text default 'a0', p_personas uuid[] default null, p_avisos jsonb default '["Prueba."]') returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('employee_id', p ->> 'employee_id', 'contrato_id', p -> 'contrato_id', 'entrada', p -> 'entrada') || case when p ->> 'contrato_id' is null then
    jsonb_build_object('calculado', false, 'motivos', '["No tiene contrato."]'::jsonb, 'avisos', '[]'::jsonb, 'totales', null, 'lineas', '[]'::jsonb, 'cuotas', '[]'::jsonb, 'detalle', null, 'reglas', '[]'::jsonb, 'conceptos', '{}'::jsonb,
      'huellas', (p -> 'huellas') || (e -> 'huellas'))
  else jsonb_build_object('calculado', true, 'motivos', '[]'::jsonb, 'avisos', p_avisos, 'huellas', p -> 'huellas',
      'totales', '{"dias":30,"devengado":175000,"base_comunes":175000,"base_accidentes":175000,"base_irpf":175000,"ss_trabajador":11376,"irpf":21875,"especie":0,"descuentos":0,"liquido":141749,"ss_empresa":56263,"pago_delegado":0,"coste":231263}'::jsonb,
      'lineas', '[{"codigo":"salario_base","nombre":"Salario base","clase":"salarial","centimos":150000,"cuenta":"1.500,00","cra":"0001","cuenta_contable":"640"},{"codigo":"prorrata_pagas","nombre":"Pagas","clase":"salarial","centimos":25000,"cuenta":"250,00","cra":"0001","cuenta_contable":"640"}]'::jsonb,
      'cuotas', '[{"contingencia":"comunes","paga":"trabajador","base":175000,"tipo":470,"centimos":11376,"cuenta":"x"},{"contingencia":"comunes","paga":"empresa","base":175000,"tipo":null,"centimos":56263,"cuenta":"x"}]'::jsonb,
      'detalle', '{"tramos":[],"bases":{},"retencion":[{"base":175000,"tipo":1250,"centimos":21875,"cuenta":"x"}]}'::jsonb,
      'reglas', (select jsonb_agg(jsonb_build_object('clave', r ->> 'clave', 'ambito', r -> 'ambito', 'valor', r -> 'valor', 'estado', r ->> 'estado')) from jsonb_array_elements(e -> 'reglas') r where r ->> 'clave' = 'comunes'),
      'conceptos', (select jsonb_object_agg(k ->> 'codigo', k ->> 'huella') from jsonb_array_elements(e -> 'conceptos') k where k ->> 'codigo' in ('salario_base', 'prorrata_pagas'))) end), '[]')
    from (select public._nom_entrada(pg_temp.i(p_cuenta), pg_temp.i(p_empresa), 2026, p_mes, p_personas) as e) x, jsonb_array_elements(e -> 'personas') p $$;
create function pg_temp.guarda(p_recibos jsonb, p_personas uuid[] default null, p_empresa text default 'c1', p_mes int default 5, p_cuenta text default 'a0') returns uuid language sql as $$
  select public._nom_guardar(pg_temp.i(p_cuenta), pg_temp.i(p_empresa), 2026, p_mes, pg_temp.i('e1'), public._nom_motor(),
    coalesce(p_personas, array(select (x #>> '{}')::uuid from jsonb_array_elements(public._nom_entrada(pg_temp.i(p_cuenta), pg_temp.i(p_empresa), 2026, p_mes) -> 'cubre') x)), p_recibos) $$;
-- Hace algo, mira qué dice el recibo de un contrato (o de quien no tiene) y lo deshace.
create function pg_temp.cambia(p_que text, p_sql text, p_espera text, p_persona text default '01') returns void language plpgsql as $$
declare v text;
begin
  begin
    execute p_sql;
    select string_agg(c, ' ') into v from jsonb_array_elements(pg_temp.ver() -> 'filas') f, jsonb_array_elements_text(f -> 'cambios') c where f ->> 'employee_id' = pg_temp.i(p_persona)::text;
    raise exception 'deshacer';
  exception when others then if sqlerrm <> 'deshacer' then raise; end if; end;
  perform pg_temp.igual(p_que, v, p_espera);
end $$;

do $$
declare r jsonb; x record; v_mes uuid; v_id uuid; n int; p1 uuid := pg_temp.i('01');
begin
  -- 1 · Quién puede calcular, ver y leer las tablas
  for x in select * from (values ('e1', 'c1', true, true), ('e1', 'c2', true, true), ('e2', 'c2', true, true), ('e3', 'c1', true, true), ('e3', 'c2', false, false), ('e4', 'c1', false, true), ('e5', 'c1', false, false),
                                 ('e6', 'c1', false, false), ('e1', 'c3', false, false), ('e7', 'c4', false, false)) t(u, c, calcula, ve) loop
    perform pg_temp.igual('1 · calcula ' || x.u || x.c, (pg_temp.como(x.u, format('select to_jsonb(public.nom_puedo_calcular(%L) is not null)', pg_temp.i(x.c))))::text, x.calcula::text);
    if x.ve then perform pg_temp.igual('1 · ve ' || x.u || x.c, pg_temp.ver(x.u, x.c) ->> 'puede_modificar', x.calcula::text);
    else perform pg_temp.falla(x.u, format('select public.nom_mes_ver(%L, 2026, 5)', pg_temp.i(x.c)), 'NO_AUTORIZADO'); end if;
    if not x.calcula then
      perform pg_temp.falla(x.u, format('select public.nom_mes_estado(%L, 2026, 5, %L)', pg_temp.i(x.c), 'revisado'), 'NO_AUTORIZADO');
      perform pg_temp.falla(x.u, format('select public.lab_actividad_guardar(%L, %L, %L, %L)', pg_temp.i(x.c), '28000000101', '2025', '5610'), 'NO_AUTORIZADO');
    end if;
  end loop;
  perform pg_temp.falla('e1', format('select public._nom_entrada(%L, %L, 2026, 5)', pg_temp.i('a0'), pg_temp.i('c1')), 'permission denied');
  perform pg_temp.falla('e1', format($q$select to_jsonb(public._nom_guardar(%L, %L, 2026, 5, null, 'x', '{}', '[]'))$q$, pg_temp.i('a0'), pg_temp.i('c1')), 'permission denied');
  for x in select unnest(array['lab_actividad', 'nom_empresa', 'nom_mes', 'nom_recibo', 'nom_linea', 'nom_cuota']) t loop
    perform pg_temp.falla('e1', format('with b as (delete from public.%I returning 1) select to_jsonb(count(*)) from b', x.t), 'permission denied');
    perform pg_temp.igual('1 · sin entrar, ' || x.t, has_table_privilege('anon', 'public.' || x.t, 'select')::text, 'false');
    perform pg_temp.igual('1 · límites en ' || x.t, (select string_agg(policyname || ':' || permissive, ' ' order by policyname) from pg_policies where schemaname = 'public' and tablename = x.t), 'acc_limite:RESTRICTIVE ' || x.t || '_leer:PERMISSIVE');
  end loop;
  perform pg_temp.falla('e1', format($q$with b as (insert into public.nom_empresa (company_id, account_id, oficial_desde) values (%L, %L, '2026-05-01') returning 1) select to_jsonb(count(*)) from b$q$, pg_temp.i('c1'), pg_temp.i('a0')), 'permission denied');
  perform pg_temp.igual('1 · sin entrar, ninguna función', (select string_agg(p.proname, ' ') from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ '^(_?nom_|lab_actividad)' and has_function_privilege('anon', p.oid, 'execute')), null);
  perform pg_temp.igual('1 · la API las conoce', (select string_agg(recurso || ':' || nivel, ' ' order by recurso) from public.conta_acceso_recurso where tipo = 'rpc' and (recurso like 'nom\_%' or recurso like 'lab\_actividad%')),
    'lab_actividad_guardar:2 nom_mes_estado:2 nom_mes_ver:1 nom_puedo_calcular:1');

  -- 2 · La actividad de una cuenta de cotización
  perform pg_temp.igual('2 · la cuenta', concat_ws(' ', public._nom_cuenta('0111 28/0000001-01'), public._nom_cuenta('28000000101'), public._nom_cuenta('0163 28 0000001 01'), coalesce(public._nom_cuenta('123'), 'nada'), coalesce(public._nom_cuenta(null), 'nada')),
    '28000000101 28000000101 016328000000101 nada nada');
  r := pg_temp.como('e3', format('select public.lab_actividad_guardar(%L, %L, %L, %L)', pg_temp.i('c1'), '0111 28 0000001 01', '2025', '56.10'));
  perform pg_temp.igual('2 · guarda', concat_ws(' ', r ->> 'ok', (select cuenta_cotizacion || ' ' || codigo || ' ' || desde from public.lab_actividad where company_id = pg_temp.i('c1'))), 'true 28000000101 5610 2026-01-01');
  perform pg_temp.igual('2 · el historial', (select concat_ws(' ', campo, despues ->> 'codigo', quien = pg_temp.i('e3')) from public.lab_cambio where tabla = 'lab_actividad'), 'codigo 5610 t');
  for x in select * from (values ('1', '2025', '5610', null::date, 'cuenta'), ('28000000101', '2020', '5610', null, 'version'), ('28000000101', '2025', '56', null, 'codigo'), ('28000000101', '2025', '0000', null, 'codigo'), ('28000000101', '2025', '5610', '1999-01-01', 'desde')) t(c, v, k, d, campo) loop
    r := pg_temp.como('e1', format('select public.lab_actividad_guardar(%L, %L, %L, %L, %L)', pg_temp.i('c1'), x.c, x.v, x.k, x.d));
    perform pg_temp.igual('2 · mal ' || x.campo, concat_ws(' ', r ->> 'ok', r -> 'faltan' -> 0 ->> 'campo'), 'false ' || x.campo);
  end loop;
  perform pg_temp.como('e1', format('select public.lab_actividad_guardar(%L, %L, %L, %L, %L)', pg_temp.i('c1'), '28000000101', '2025', '5621', '2026-06-01'));

  -- 3 · Lo que entra: quién, y con qué
  insert into public.employees (id, account_id, company_id, name, active, start_date, end_date) values (pg_temp.i('15'), pg_temp.i('a0'), pg_temp.i('c1'), 'Persona Inventada 15', false, '2024-01-01', '2026-05-20'),
    (pg_temp.i('18'), pg_temp.i('a0'), pg_temp.i('c1'), 'Persona Inventada 18', true, '2024-01-01', null), (pg_temp.i('21'), pg_temp.i('a0'), pg_temp.i('c1'), 'Persona Inventada 21', true, '2024-01-01', null),
    (pg_temp.i('22'), pg_temp.i('a0'), pg_temp.i('c1'), 'Persona Inventada 22', false, null, null), (pg_temp.i('23'), pg_temp.i('a0'), null, 'Persona Inventada 23', true, '2024-01-01', null);
  insert into public.lab_contrato (account_id, employee_id, numero, clave, fecha_alta, fecha_baja, origen) values (pg_temp.i('a0'), pg_temp.i('18'), '1', '100', '2026-06-01', null, 'sumied'),
    (pg_temp.i('a0'), pg_temp.i('21'), '1', '100', '2024-01-01', '2026-04-30', 'sumied'), (pg_temp.i('a0'), pg_temp.i('21'), '2', '100', '2026-06-01', null, 'sumied');
  r := public._nom_entrada(pg_temp.i('a0'), pg_temp.i('c1'), 2026, 5);
  perform pg_temp.igual('3 · quién', (select string_agg(right(p ->> 'employee_id', 2) || '-' || coalesce(right(p ->> 'contrato_id', 2), 'sin') || '-' || right(p ->> 'fecha_conceptos', 2), ' ' order by p ->> 'employee_id', p ->> 'contrato_id') from jsonb_array_elements(r -> 'personas') p where p ->> 'employee_id' < pg_temp.i('10')::text),
    '01-11-31 02-12-31 04-14-10 04-24-31 05-sin-31');
  perform pg_temp.igual('3 · en abril y en junio', (select string_agg(m || ':' || (select string_agg(right(p.employee_id::text, 2), ',' order by p.employee_id, p.contrato_id) from public._nom_personas(pg_temp.i('a0'), pg_temp.i('c1'), 2026, m) p where p.employee_id < pg_temp.i('10')), ' ' order by m) from unnest(array[4, 6]) m),
    '4:01,02,04,05,06 6:01,02,04,05,07');
  perform pg_temp.igual('3 · con qué', (select concat_ws(' ', p -> 'entrada' -> 'condiciones' -> 0 ->> 'cuenta_cotizacion', p -> 'entrada' -> 'actividad', p -> 'entrada' -> 'salario' -> 'filas' -> 0 ->> 'importe', p -> 'entrada' -> 'retencion' ->> 'cegid')
     from jsonb_array_elements(r -> 'personas') p where p ->> 'contrato_id' = pg_temp.i('11')::text), '28000000101 [{"codigo": "5610", "version": "2025"}] 1500 12.5');
  perform pg_temp.igual('3 · en junio, la actividad de junio', (select p.entrada -> 'actividad' -> 0 ->> 'codigo' from public._nom_personas(pg_temp.i('a0'), pg_temp.i('c1'), 2026, 6, array[p1]) p), '5621');
  perform pg_temp.igual('3 · están las claves nulas', (select (p -> 'entrada' -> 'condiciones' -> 0 ? 'coef_parcial')::text from jsonb_array_elements(r -> 'personas') p limit 1), 'true');
  perform pg_temp.igual('3 · solo unas', jsonb_array_length(public._nom_entrada(pg_temp.i('a0'), pg_temp.i('c1'), 2026, 5, array[p1]) -> 'personas')::text, '1');
  perform pg_temp.igual('3 · nadie de otra cuenta', jsonb_array_length(public._nom_entrada(pg_temp.i('b0'), pg_temp.i('c1'), 2026, 5) -> 'personas')::text, '0');
  perform pg_temp.igual('3 · dos veces, la misma huella', (select md5(string_agg(p.huellas::text, '' order by p.employee_id, p.contrato_id)) from public._nom_personas(pg_temp.i('a0'), pg_temp.i('c1'), 2026, 5) p),
    (select md5(string_agg((p ->> 'huellas')::jsonb::text, '' order by p ->> 'employee_id', p ->> 'contrato_id')) from jsonb_array_elements(r -> 'personas') p));

  -- Con la ficha: quien ya se ha ido sin contrato sale; el contrato que empieza después no tapa el hueco; entre dos contratos no falta nadie.
  perform pg_temp.igual('3 · sin contrato', (select string_agg(w.que || ':' || (select count(*) from public._nom_personas(pg_temp.i('a0'), pg_temp.i('c1'), 2026, w.m, array[pg_temp.i(w.p)]) p where p.contrato_id is null), ' ' order by w.que)
     from (values ('a_se_fue', 4, '15'), ('b_ya_no_estaba', 6, '15'), ('c_contrato_despues', 5, '18'), ('d_entre_dos', 5, '21'), ('e_sin_fecha', 5, '22')) w(que, m, p)), 'a_se_fue:1 b_ya_no_estaba:0 c_contrato_despues:1 d_entre_dos:0 e_sin_fecha:0');
  delete from public.employees where id in (pg_temp.i('15'), pg_temp.i('18'), pg_temp.i('21'), pg_temp.i('22'));
  perform pg_temp.igual('3 · sin empresa', (pg_temp.ver() ->> 'sin_empresa'), '1');

  -- 4 · Festivos: con días que no son de verdad y un año que no usa nadie
  insert into public.official_source (key, name, url) values ('prueba-nom2c', 'Prueba', 'https://prueba.example');
  insert into public.tax_holiday (day, scope, name, source_key) values ('2090-05-01', 'ES', 'Fiesta', 'prueba-nom2c'), ('2090-05-01', 'ES-MD', 'Fiesta', 'prueba-nom2c'), ('2090-05-02', 'ES-MD', 'De Madrid', 'prueba-nom2c'), ('2090-05-03', 'ES', 'De otras', 'prueba-nom2c');
  perform pg_temp.igual('4 · Madrid', public._nom_festivos(pg_temp.i('c1'), null, 2090, 5)::text, '{"dias": ["2090-05-01", "2090-05-02"], "faltan": ["los de su municipio"]}');
  perform pg_temp.igual('4 · Valencia, solo los que son de todos', public._nom_festivos(pg_temp.i('c2'), null, 2090, 5)::text, '{"dias": ["2090-05-01"], "faltan": ["los de su comunidad", "los de su municipio"]}');
  perform pg_temp.igual('4 · un año sin ninguno', public._nom_festivos(pg_temp.i('c1'), null, 2091, 5)::text, null);

  -- 5 · Guardar y ver: la cuenta suma la cifra
  perform pg_temp.igual('5 · antes de calcular', (select concat_ws(' ', coalesce(v ->> 'estado', 'nada'), v ->> 'recibos', v ->> 'por_calcular', v ->> 'personas', v ->> 'oficial') from (select pg_temp.ver() v) y), 'nada 5 5 4 false');
  v_mes := pg_temp.guarda(pg_temp.recibos());
  r := pg_temp.ver('e4');
  perform pg_temp.igual('5 · el mes', concat_ws(' ', r ->> 'estado', r ->> 'recibos', r ->> 'calculados', r ->> 'sin_calcular', r ->> 'por_calcular', r ->> 'cambiados', r ->> 'provisionales'), 'borrador 5 4 1 0 0 4');
  perform pg_temp.igual('5 · los totales', r ->> 'totales', '{"irpf": 875.00, "coste": 9250.52, "otros": 0.00, "liquido": 5669.96, "devengado": 7000.00, "ss_empresa": 2250.52, "pago_delegado": 0.00, "ss_trabajador": 455.04}');
  perform pg_temp.igual('5 · cuadra a la vista', ((r #>> '{totales,devengado}')::numeric - (r #>> '{totales,ss_trabajador}')::numeric - (r #>> '{totales,irpf}')::numeric - (r #>> '{totales,otros}')::numeric)::text, r #>> '{totales,liquido}');
  perform pg_temp.igual('5 · primero, quien no se ha calculado', r -> 'filas' -> 0 ->> 'employee_id', pg_temp.i('05')::text);
  perform pg_temp.igual('5 · el detalle', (select concat_ws(' ', (select count(*) from public.nom_linea l where l.recibo_id = o.id), (select count(*) from public.nom_cuota q where q.recibo_id = o.id), o.provisional, o.motor = public._nom_motor(), o.calculado_por = pg_temp.i('e1'))
     from public.nom_recibo o where o.contrato_id = pg_temp.i('11')), '2 2 t t t');
  for x in select * from (values ('e1', 5), ('e2', 5), ('e3', 5), ('e4', 5), ('e5', 0), ('e6', 0), ('e7', 0)) t(u, cuantos) loop
    perform pg_temp.igual('5 · lee los recibos ' || x.u, pg_temp.como(x.u, 'select to_jsonb(count(*)) from public.nom_recibo')::text, x.cuantos::text);
    perform pg_temp.igual('5 · lee las líneas ' || x.u, pg_temp.como(x.u, 'select to_jsonb((select count(*) from public.nom_linea) + (select count(*) from public.nom_cuota))')::text, case when x.cuantos = 5 then '16' else '0' end);
  end loop;
  perform pg_temp.guarda(pg_temp.recibos('c2'), null, 'c2');
  perform pg_temp.igual('5 · de otra empresa, no', pg_temp.como('e3', 'select to_jsonb(count(*)) from public.nom_recibo')::text || pg_temp.como('e2', 'select to_jsonb(count(*)) from public.nom_recibo')::text, '56');

  -- 6 · Recalcular: el mismo recibo, sin repetir nada; quien no va en la tanda, igual
  select id into v_id from public.nom_recibo where contrato_id = pg_temp.i('11');
  perform pg_temp.guarda(pg_temp.recibos('c1', 5, 'a0', array[p1]), array[p1]);
  perform pg_temp.igual('6 · el mismo', (select concat_ws(' ', o.id = v_id, (select count(*) from public.nom_recibo z where z.mes_id = v_mes), (select count(*) from public.nom_linea l where l.recibo_id = o.id)) from public.nom_recibo o where o.contrato_id = pg_temp.i('11')), 't 5 2');

  -- El servidor, con su rol y no como dueño
  r := pg_temp.recibos('c1', 5, 'a0', array[p1]);
  drop table if exists pg_temp._nom_r; -- la de antes es de otro rol
  perform set_config('role', 'service_role', true);
  perform public._nom_guardar(pg_temp.i('a0'), pg_temp.i('c1'), 2026, 5, pg_temp.i('e1'), public._nom_motor(), array[p1], jsonb_set(r, '{0,entrada}', public._nom_entrada(pg_temp.i('a0'), pg_temp.i('c1'), 2026, 5, array[p1]) #> '{personas,0,entrada}'));
  drop table pg_temp._nom_r;
  perform set_config('role', 'none', true);

  -- 7 · No se fía de lo que llega
  for x in select * from (values ('{0,lineas,0,centimos}', '150001', 'devengado'), ('{0,cuotas,0,centimos}', '1', 'ss_trabajador'), ('{0,cuotas,1,centimos}', '1', 'ss_empresa'), ('{0,detalle,retencion,0,centimos}', '1', 'irpf')) t(ruta, valor, dice) loop
    perform pg_temp.falla(null, format('select pg_temp.guarda(%L, array[%L::uuid])', jsonb_set(pg_temp.recibos('c1', 5, 'a0', array[p1]), x.ruta::text[], x.valor::jsonb), p1), 'NOMINA_NO_CUADRA: ' || x.dice);
  end loop;
  perform pg_temp.falla(null, format('select pg_temp.guarda(%L, array[%L::uuid])', jsonb_set(pg_temp.recibos('c1', 5, 'a0', array[p1]), '{0,totales,liquido}', '1'), p1), 'nom_recibo_liquido');
  perform pg_temp.falla(null, format('select pg_temp.guarda(%L, array[%L::uuid])', jsonb_set(pg_temp.recibos('c1', 5, 'a0', array[p1]), '{0,totales}', 'null'), p1), 'nom_recibo_entero');
  perform pg_temp.falla(null, format('select pg_temp.guarda(%L, array[%L::uuid])', jsonb_set(pg_temp.recibos('c1', 5, 'a0', array[p1]), '{0,contrato_id}', to_jsonb(pg_temp.i('12'))), p1), 'PERSONA_AJENA');
  perform pg_temp.falla(null, format('select pg_temp.guarda(%L, array[%L::uuid])', pg_temp.recibos('c1', 5, 'a0', array[p1]), pg_temp.i('02')), 'PERSONA_AJENA');
  perform pg_temp.falla(null, format('select pg_temp.guarda(%L, array[%L::uuid], %L)', pg_temp.recibos('c1', 5, 'a0', array[p1]), p1, 'c2'), 'PERSONA_AJENA');
  perform pg_temp.falla(null, $q$select pg_temp.guarda('[]', '{}', 'c1', 5, 'b0')$q$, 'EMPRESA_AJENA');
  perform pg_temp.falla(null, $q$select pg_temp.guarda('[]', '{}', 'c4', 5, 'f0')$q$, 'EMPRESA_AJENA');
  perform pg_temp.igual('7 · y no ha quedado nada', (select concat_ws(' ', v ->> 'recibos', v ->> 'cambiados', v #>> '{totales,liquido}') from (select pg_temp.ver() v) y), '5 0 5669.96');

  -- 8 · Qué ha cambiado desde que se calculó
  perform pg_temp.cambia('8 · nada', 'select 1', null);
  perform pg_temp.cambia('8 · la ficha', format($q$update public.employees set birth_date = '1991-01-01' where id = %L$q$, p1), 'Ha cambiado su ficha.');
  perform pg_temp.cambia('8 · se fue, y el contrato sigue abierto', format($q$update public.employees set active = false, end_date = '2026-05-10' where id = %L$q$, p1), 'Ha cambiado su ficha.');
  perform pg_temp.cambia('8 · se va en julio: mayo, igual', format($q$update public.employees set active = false, end_date = '2026-07-10' where id = %L$q$, p1), null);
  perform pg_temp.cambia('8 · entra en otra empresa', format($q$update public.employees set dni = '00000000-t' where id = %L; update public.employees set dni = '00000000T' where id = %L$q$, pg_temp.i('03'), p1), 'Ha cambiado su ficha.');
  perform pg_temp.cambia('8 · otro motor', format($q$update public.nom_recibo set motor = 'viejo' where contrato_id = %L$q$, pg_temp.i('11')), 'Ha cambiado la forma de calcular de Sumied.');
  perform pg_temp.cambia('8 · el contrato', format($q$update public.lab_contrato set clave = '200' where id = %L$q$, pg_temp.i('11')), 'Ha cambiado su contrato.');
  perform pg_temp.cambia('8 · la jornada', format($q$update public.lab_contrato_condicion set jornada = 'parcial', coef_parcial = 0.5 where contrato_id = %L$q$, pg_temp.i('11')), 'Ha cambiado su jornada, su grupo u otra condición del contrato.');
  perform pg_temp.cambia('8 · el salario', format('update public.lab_persona_concepto set importe = 1600 where contrato_id = %L', pg_temp.i('11')), 'Ha cambiado su salario.');
  perform pg_temp.cambia('8 · el salario desde junio no toca mayo', format($q$insert into public.lab_persona_concepto (account_id, employee_id, contrato_id, concepto_codigo, importe, periodicidad, origen, vigente_desde) values (%L, %L, %L, 'salario_base', 9, 'paga', 'pactado', '2026-06-01')$q$, pg_temp.i('a0'), p1, pg_temp.i('11')), null);
  perform pg_temp.cambia('8 · una ausencia', format($q$insert into public.vacations (account_id, employee_id, type, status, start_date, end_date) values (%L, %L, 'baja_medica', 'aprobada', '2026-05-04', '2026-05-08')$q$, pg_temp.i('a0'), p1), 'Ha cambiado alguna ausencia.');
  perform pg_temp.cambia('8 · las vacaciones no', format($q$insert into public.vacations (account_id, employee_id, type, status, start_date, end_date) values (%L, %L, 'vacaciones', 'aprobada', '2026-05-04', '2026-05-08')$q$, pg_temp.i('a0'), p1), null);
  perform pg_temp.cambia('8 · la actividad', $q$update public.lab_actividad set codigo = '5621' where desde = '2026-01-01'$q$, 'Ha cambiado la actividad de su cuenta de cotización.');
  perform pg_temp.cambia('8 · la retención', format('update public.lab_persona set irpf_cegid_pct = 13 where employee_id = %L', p1), 'Ha cambiado su retención.');
  perform pg_temp.cambia('8 · la de otra persona, no', format('update public.lab_persona set irpf_cegid_pct = 13 where employee_id = %L', pg_temp.i('02')), null);
  perform pg_temp.cambia('8 · un valor que usa', $q$update public.lab_regla set valor = valor + 1 where clave = 'comunes'$q$, 'Ha cambiado un valor de la ley.');
  perform pg_temp.cambia('8 · uno que no usa', $q$update public.lab_regla set valor = valor + 1 where clave = 'exento_comida'$q$, null);
  -- Usó la tarifa de «56» y llega una para «5610», que es la suya.
  update public.nom_recibo set reglas = (select jsonb_agg(jsonb_build_object('clave', z.clave, 'ambito', z.ambito, 'valor', z.valor, 'estado', z.estado)) from public.lab_regla_en('2026-05-31') z where z.clave = 'accidentes' and z.ambito ->> 'cnae' = '56' and z.ambito ->> 'cnae_version' = '2025')
   where contrato_id = pg_temp.i('11');
  perform pg_temp.cambia('8 · la tarifa de su actividad, igual', 'select 1', null);
  perform pg_temp.cambia('8 · una tarifa que se ajusta más', $q$insert into public.lab_regla (clave, ambito, valor, unidad, desde, norma, articulo, enlace, consultado, estado) select z.clave, z.ambito || '{"cnae": "5610"}', 9, z.unidad, z.desde, z.norma, z.articulo, z.enlace, z.consultado, z.estado
    from public.lab_regla_en('2026-05-31') z where z.clave = 'accidentes' and z.ambito ->> 'cnae' = '56' and z.ambito ->> 'cnae_version' = '2025'$q$, 'Ha cambiado un valor de la ley.');
  perform pg_temp.cambia('8 · a quien no se calculó, cualquiera', $q$update public.lab_regla set valor = valor + 1 where clave = 'exento_comida'$q$, 'Ha cambiado un valor de la ley.', '05');
  perform pg_temp.cambia('8 · un concepto que usa', $q$update public.lab_concepto_base set en_it = not en_it where codigo = 'salario_base'$q$, 'Ha cambiado cómo se calcula un concepto.');
  perform pg_temp.cambia('8 · uno que no usa', $q$update public.lab_concepto_base set en_it = not en_it where codigo = 'dieta'$q$, null);
  perform pg_temp.cambia('8 · se va', format($q$update public.lab_contrato set fecha_baja = '2026-04-30' where id = %L$q$, pg_temp.i('11')), 'Ya no tiene contrato en este mes.');

  -- 9 · De borrador a cerrado, y nunca con gente fuera
  perform pg_temp.igual('9 · con uno sin calcular', pg_temp.pasa('revisado'), 'false Una nómina no se ha podido calcular.');
  update public.employees set end_date = '2026-04-30' where id = pg_temp.i('05');
  perform pg_temp.igual('9 · con algo cambiado', pg_temp.pasa('revisado'), 'false Una nómina no se ha podido calcular. En una nómina ha cambiado algo: hay que recalcularla.');
  perform pg_temp.guarda(pg_temp.recibos());
  perform pg_temp.igual('9 · quien ya no está, fuera', (select count(*)::text from public.nom_recibo where mes_id = v_mes), '4');
  insert into public.employees (id, account_id, company_id, name, active, start_date) values (pg_temp.i('08'), pg_temp.i('a0'), pg_temp.i('c1'), 'Persona Inventada 08', true, '2026-05-20');
  perform pg_temp.igual('9 · con alguien nuevo', pg_temp.pasa('revisado'), 'false Falta calcular una nómina.');
  delete from public.employees where id = pg_temp.i('08');
  perform pg_temp.igual('9 · no se salta un paso', pg_temp.pasa('aprobado') || pg_temp.pasa('otro') || pg_temp.pasa('borrador'), 'false De «borrador» no se pasa a «aprobado».false De «borrador» no se pasa a «otro».false Ya está en «borrador».');
  perform pg_temp.igual('9 · revisado', pg_temp.pasa('revisado', 'e3'), 'true');
  perform pg_temp.falla(null, 'select pg_temp.guarda(pg_temp.recibos())', 'NOMINA_NO_BORRADOR');
  perform pg_temp.falla(null, format('update public.nom_recibo set avisos = avisos where id = %L', v_id), 'NOMINA_NO_BORRADOR');
  perform pg_temp.igual('9 · provisional no se aprueba', pg_temp.pasa('aprobado'), 'false 4 nóminas son provisionales.');
  perform pg_temp.igual('9 · vuelve a borrador', pg_temp.pasa('borrador'), 'true');
  perform pg_temp.igual('9 · y nadie lo ha revisado', (select revisado_por::text from public.nom_mes where id = v_mes), null);
  perform pg_temp.guarda(pg_temp.recibos('c1', 5, 'a0', null, '[]'));
  perform pg_temp.igual('9 · aprobado', pg_temp.pasa('revisado') || pg_temp.pasa('aprobado') || pg_temp.pasa('borrador'), 'truetruefalse De «aprobado» no se pasa a «borrador».');
  for x in select unnest(array['update public.nom_recibo set motor = ''x''', 'delete from public.nom_recibo', 'update public.nom_linea set importe = 1', 'delete from public.nom_linea', 'update public.nom_cuota set importe = 1', 'delete from public.nom_cuota']) q loop
    perform pg_temp.falla(null, x.q || format(' where %I = %L', case when x.q like '%recibo%' then 'id' else 'recibo_id' end, v_id), 'NOMINA_NO_BORRADOR'); end loop;
  perform pg_temp.falla(null, format('delete from public.nom_mes where id = %L', v_mes), 'NOMINA_APROBADA');
  perform pg_temp.falla(null, format('update public.nom_mes set estado = %L where id = %L', 'borrador', v_mes), 'ESTADO_NO_VALIDO');
  -- Con la nómina aprobada, un cambio del salario se ve y no la mueve.
  perform pg_temp.cambia('9 · aprobada, y cambia el salario', format('update public.lab_persona_concepto set importe = 1600 where contrato_id = %L', pg_temp.i('11')), 'Ha cambiado su salario.');
  perform pg_temp.igual('9 · cerrado', pg_temp.pasa('cerrado'), 'true');
  perform pg_temp.igual('9 · quién y cuándo', (select string_agg(despues #>> '{}', ' ' order by ctid) || ' ' || count(distinct quien) from public.lab_cambio where tabla = 'nom_mes'), 'revisado borrador revisado aprobado cerrado 2');

  -- 10 · El interruptor nace apagado
  perform pg_temp.igual('10 · apagado', (select count(*)::text from public.nom_empresa) || (pg_temp.ver() ->> 'oficial'), '0false');
  insert into public.nom_empresa (company_id, account_id, oficial_desde) values (pg_temp.i('c1'), pg_temp.i('a0'), '2026-06-01');
  perform pg_temp.igual('10 · encendido desde junio', (pg_temp.ver() ->> 'oficial') || (pg_temp.ver('e1', 'c1', 6) ->> 'oficial'), 'falsetrue');
end $$;

-- 11 · Con un mes cerrado, la vuelta atrás se para
savepoint antes_de_volver;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261227T1700_a02t34_nom2c_mes.down.sql
\set fallo :SQLSTATE
rollback to savepoint antes_de_volver;
\set ON_ERROR_STOP 1
-- 25P02 es «la transacción ya está cortada»: sale solo si algo de la vuelta atrás ha fallado. Sin el freno, aquí llega 00000.
select set_config('prueba.fallo', :'fallo', true) as fallo;
do $$ begin if current_setting('prueba.fallo') <> '25P02' then raise exception 'NOM2c · 11: la vuelta atrás no se ha parado (%)', current_setting('prueba.fallo'); end if; end $$;
\echo NOM2c: todo bien
rollback;

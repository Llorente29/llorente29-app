-- supabase/staging/sql/20261227_ktfpzm_nom1c_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T2200 (NOM1c · convenios con versiones) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio.
-- Despacho A0, empresas C1 y C2: e1 administrador · e3 laboral solo de C1 · e4 laboral, solo ver · e5 trabajador. Despacho B0: e6. Cuenta F0, sin marca (como Folvy): e7.
-- sin usuario: entra como cada persona con set_config('role', 'authenticated') dentro de pg_temp.como.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA NOM1c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('1c1c0000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba NOM1c', 'prueba-nom1c', 'sumied'), (pg_temp.i('b0'), 'Otro Despacho de Prueba NOM1c', 'prueba-nom1c-b', 'sumied'),
  (pg_temp.i('f0'), 'Cuenta sin Marca de Prueba NOM1c', 'prueba-nom1c-f', null);
insert into public.company (id, account_id, legal_name, tax_id, is_active, fiscal_city, fiscal_postal_code) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa Inventada Uno, S.L.', 'B00000111', true, 'Madrid', '28001'), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa Inventada Dos, S.L.', 'B00000222', true, 'Madrid', '28001'),
  (pg_temp.i('c3'), pg_temp.i('b0'), 'Empresa Inventada Tres, S.L.', 'B00000333', true, 'Madrid', '28001'), (pg_temp.i('c4'), pg_temp.i('f0'), 'Empresa Inventada Cuatro, S.L.', 'B00000444', true, 'Madrid', '28001');
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-nom1c.example' from unnest(array['e1','e3','e4','e5','e6','e7']) n;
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
    raise exception 'NOM1c: falló con «%», no con «%»', sqlerrm, con;
  end;
  raise exception 'NOM1c: no falló, se esperaba «%»: %', con, q;
end $$;
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'NOM1c · %: ha dado «%» y se esperaba «%»', p_que, a, b; end if; end $$;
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
select to_regclass('public.lab_convenio_version') is not null as ya_esta \gset
\if :ya_esta
delete from public.lab_convenio_version where account_id is not null and origen <> 'cegid';
\i supabase/vuelta-atras/20261227T2200_ktfpzm_nom1c_convenios.down.sql
\endif
create temp table antes on commit drop as select pg_temp.foto() as f;
create temp table funciones_antes on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace;
\i supabase/migrations/20261227T2200_ktfpzm_nom1c_convenios.sql
do $$ begin perform pg_temp.igual('1 · la ficha y el cálculo, iguales', pg_temp.foto()::text, (select f::text from antes)); end $$;
\i supabase/vuelta-atras/20261227T2200_ktfpzm_nom1c_convenios.down.sql
do $$ begin
  if to_regclass('public.lab_convenio_version') is not null
     or exists ((select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace except select f, h from funciones_antes)
                union all (select f, h from funciones_antes except select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace)) then
    raise exception 'NOM1c: la vuelta atrás no lo deja como estaba';
  end if;
end $$;
\i supabase/migrations/20261227T2200_ktfpzm_nom1c_convenios.sql
\i supabase/migrations/20261227T2200_ktfpzm_nom1c_convenios.sql

create function pg_temp.v(p_estado text, p_desde date default null, p_cuenta text default 'a0', p_codigo text default '900') returns uuid language sql as $$
  select v.id from public.lab_convenio_version v where v.account_id = pg_temp.i(p_cuenta) and v.convenio_codigo = p_codigo and v.estado = p_estado and (p_desde is null or v.desde = p_desde) order by v.desde desc limit 1 $$;
create function pg_temp.min(n text, u text default 'e1') returns text language sql as $$ select pg_temp.como(u, format('select public.lab_ficha(%L)', pg_temp.i(n))) #>> '{salario,minimo_convenio}' $$;
create function pg_temp.tablas(n text, p_anio int, p_mes int) returns jsonb language sql as $$
  select p.entrada #> '{convenio,tablas}' from public.employees e, public._nom_personas(e.account_id, e.company_id, p_anio, p_mes, array[e.id]) p where e.id = pg_temp.i(n) $$;

do $$
declare r jsonb; v_id uuid; v_ceg uuid; v_bib uuid; f jsonb;
begin
  -- 2 · Lo de Cegid, en su versión
  v_ceg := pg_temp.v('vigente');
  perform pg_temp.igual('2 · la versión', (select concat_ws(' ', v.desde, v.hasta, v.origen, v.codigo_oficial, cardinality(v.dudas)) from public.lab_convenio_version v where v.id = v_ceg), '2025-01-01 cegid 28999999999999 0');
  perform pg_temp.igual('2 · las pagas', (select string_agg(concat_ws(' ', orden, nombre, devengo_desde, devengo_hasta, dia_pago, dias, conceptos is null, prorratea is null), ' | ' order by orden) from public.lab_convenio_paga where version_id = v_ceg),
    '13 PAGA DE JUNIO 07-01 06-30 06-20 30 t t | 14 PAGA DE DICIEMBRE 01-01 12-31 12-20 30 t t');
  perform pg_temp.igual('2 · la jornada', (select valor::text from public.lab_convenio_regla where version_id = v_ceg and clave = 'jornada'), '{"horas_dia": 8, "horas_anio": 1780}');
  perform pg_temp.igual('2 · la vista es la tabla', (select count(*)::text from (select account_id, convenio_codigo, categoria, categoria_nombre, concepto_codigo, concepto_nombre, importe, modo_pago from public.lab_convenio_vigente
    except select account_id, convenio_codigo, categoria, categoria_nombre, concepto_codigo, concepto_nombre, importe, modo_pago from public.lab_convenio_tabla) x), '0');
  perform pg_temp.igual('2 · y están todas', (select count(*)::text from public.lab_convenio_vigente where account_id = pg_temp.i('f0')), '4');
  -- Cegid corrige un importe con la misma fecha: cambia su versión. Con otra fecha, nace otra y la de antes se queda.
  update public.lab_convenio_tabla set importe = 1210 where account_id = pg_temp.i('f0') and categoria = '10' and concepto_codigo = 'salario_base';
  perform pg_temp.igual('2 · corrige', pg_temp.min('08', 'e7'), '1310');
  update public.lab_convenio set datos = datos || '{"Fecha revisión": "01/01/2026"}' where account_id = pg_temp.i('f0');
  update public.lab_convenio_tabla set importe = 1250 where account_id = pg_temp.i('f0') and categoria = '10' and concepto_codigo = 'salario_base';
  perform pg_temp.igual('2 · otra fecha', pg_temp.min('08', 'e7'), '1350');
  perform pg_temp.igual('2 · la de antes', (select i.importe::text from public.lab_convenio_importe i where i.version_id = pg_temp.v('vigente', '2025-01-01', 'f0') and i.categoria = '10' and i.concepto_codigo = 'salario_base'), '1210');
  delete from public.lab_convenio_tabla where account_id = pg_temp.i('f0') and categoria = '20';
  perform pg_temp.igual('2 · borra', (select count(*)::text from public.lab_convenio_vigente where account_id = pg_temp.i('f0')), '2');
  insert into public.lab_convenio (account_id, codigo, nombre, datos) values (pg_temp.i('b0'), '7', 'SIN FECHA', '{"Nombre": "SIN FECHA"}');
  perform pg_temp.igual('2 · sin fecha, con su duda', (select concat_ws(' ', v.desde = date_trunc('year', now() at time zone 'Europe/Madrid')::date, v.desde_supuesto, cardinality(v.dudas)) from public.lab_convenio_version v where v.account_id = pg_temp.i('b0')), 't t 1');
  update public.lab_convenio set datos = datos || '{"Fecha revisión": "01/03/2025"}' where account_id = pg_temp.i('b0');
  update public.lab_convenio set datos = datos - 'Fecha revisión' where account_id = pg_temp.i('b0');
  perform pg_temp.igual('2 · si pierde la fecha, la última que tuvo la de Cegid', (select string_agg(concat_ws(' ', v.desde, v.desde_supuesto), ' | ' order by v.desde) from public.lab_convenio_version v where v.account_id = pg_temp.i('b0') and v.desde < date_trunc('year', now())), '2025-03-01 f');
  delete from public.lab_convenio where account_id = pg_temp.i('b0');
  perform pg_temp.igual('2 · borrado en Cegid, no rige ninguna', (select count(*)::text from public.lab_convenio_vigente where account_id = pg_temp.i('b0')), '0');

  -- 3 · Lo que recibe el cálculo
  f := pg_temp.tablas('01', 2026, 5);
  perform pg_temp.igual('3 · su tabla', concat_ws(' ', jsonb_array_length(f), f #>> '{0,codigo}', f #>> '{0,categoria}', f #>> '{0,desde}', f #>> '{0,hasta}', jsonb_array_length(f #> '{0,importes}'), jsonb_array_length(f #> '{0,pagas}'), f #> '{0,antiguedad}', f #>> '{0,origen}', f #>> '{0,desde_supuesto}'), '1 900 10 2025-01-01 2 2 null cegid false');
  perform pg_temp.igual('3 · antes de la primera, ninguna', pg_temp.tablas('01', 2024, 5)::text, '[]');
  perform pg_temp.igual('3 · sin categoría, sin importes', (select concat_ws(' ', t #>> '{0,categoria}', t #> '{0,importes}') from (select pg_temp.tablas('06', 2026, 5) as t) x), '[]');

  -- 4 · El convenio que vale: el suyo, el del centro, el de la empresa
  perform pg_temp.igual('4 · ninguno', pg_temp.tablas('05', 2026, 5)::text, '[]');
  insert into public.lab_empresa (company_id, account_id, convenio_codigo) values (pg_temp.i('c1'), pg_temp.i('a0'), '900');
  perform pg_temp.igual('4 · el de la empresa', pg_temp.tablas('05', 2026, 5) #>> '{0,codigo}', '900');
  perform pg_temp.igual('4 · y su ficha ya tiene categorías', jsonb_array_length(pg_temp.como('e1', format('select public.lab_ficha(%L)', pg_temp.i('05'))) #> '{contrato,categorias}')::text, '2');
  perform pg_temp.igual('4 · y su mínimo', pg_temp.min('05'), '1300');
  perform pg_temp.como('e1', format('select public.lab_poner_categoria(%L, %L)', pg_temp.i('15'), '20'));
  insert into public.lab_centro (location_id, company_id, account_id, convenio_codigo) values (pg_temp.i('d1'), pg_temp.i('c1'), pg_temp.i('a0'), '901');
  perform pg_temp.igual('4 · el del centro manda', public._lab_convenio_de(pg_temp.i('a0'), pg_temp.i('c1'), pg_temp.i('d1'), ' '), '901');
  perform pg_temp.igual('4 · el suyo manda', public._lab_convenio_de(pg_temp.i('a0'), pg_temp.i('c1'), pg_temp.i('d1'), '900'), '900');
  perform pg_temp.igual('4 · un centro de otra empresa, no', public._lab_convenio_de(pg_temp.i('a0'), pg_temp.i('c2'), pg_temp.i('d1'), null), null);
  perform pg_temp.igual('4 · otra cuenta, no', public._lab_convenio_de(pg_temp.i('b0'), pg_temp.i('c1'), pg_temp.i('d1'), null), null);
  delete from public.lab_centro where location_id = pg_temp.i('d1');

  -- 5 · Quién puede
  perform pg_temp.igual('5 · con límites, solo quien ve Laboral', (select count(*)::text from pg_policies where schemaname = 'public' and policyname = 'acc_limite' and tablename in ('lab_convenio_version', 'lab_convenio_importe', 'lab_convenio_paga', 'lab_convenio_regla')), '4');
  perform pg_temp.igual('5 · la API las conoce', (select string_agg(recurso || ':' || nivel, ' ' order by recurso) from public.conta_acceso_recurso where tipo = 'rpc' and recurso like 'lab\_convenio\_%'),
    'lab_convenio_activar:2 lab_convenio_comparar:1 lab_convenio_copiar:2 lab_convenio_guardar:2 lab_convenio_quitar:3');
  perform pg_temp.igual('5 · quien solo ve, los ve', (pg_temp.como('e4', 'select to_jsonb(count(*)) from public.lab_convenio_vigente')::int > 0)::text, 'true');
  perform pg_temp.igual('5 · el trabajador no ve nada', pg_temp.como('e5', 'select to_jsonb(count(*)) from public.lab_convenio_version')::text, '0');
  perform pg_temp.igual('5 · ni los importes', pg_temp.como('e5', 'select to_jsonb(count(*)) from public.lab_convenio_importe')::text, '0');
  perform pg_temp.igual('5 · el otro despacho ve la biblioteca y lo suyo', pg_temp.como('e6', 'select jsonb_agg(distinct coalesce(account_id::text, ''común'')) from public.lab_convenio_version')::text, jsonb_build_array(pg_temp.i('b0')::text, 'común')::text);
  perform pg_temp.igual('5 · y de los importes, igual', pg_temp.como('e6', format('select to_jsonb(count(*)) from public.lab_convenio_importe where version_id = %L', v_ceg))::text, '0');
  perform pg_temp.falla('e1', 'insert into public.lab_convenio_version (account_id, convenio_codigo, nombre, desde, origen) select account_id, ''1'', ''x'', ''2026-01-01'', ''mano'' from public.lab_convenio_version where account_id is not null limit 1 returning to_jsonb(id)', 'permission denied');
  perform pg_temp.falla('e3', format('select public.lab_convenio_copiar(%L, null, %L)', v_ceg, '2026-06-01'), 'NO_AUTORIZADO');
  perform pg_temp.falla('e4', format('select public.lab_convenio_copiar(%L, null, %L)', v_ceg, '2026-06-01'), 'NO_AUTORIZADO');
  perform pg_temp.falla('e4', format('select public.lab_convenio_comparar(%L)', v_ceg), 'NO_AUTORIZADO');
  perform pg_temp.falla('e6', format('select public.lab_convenio_copiar(%L)', v_ceg), 'NO_EXISTE');
  perform pg_temp.falla('e6', format('select public.lab_convenio_activar(%L)', v_ceg), 'NO_EXISTE');

  -- 6 · Subir de año
  r := pg_temp.como('e1', format('select public.lab_convenio_copiar(%L, null, %L, 10)', v_ceg, '2026-01-01'));
  perform pg_temp.igual('6 · borrador', concat_ws(' ', r ->> 'ok', r ->> 'desde', jsonb_array_length(r -> 'dudas')), 'true 2026-01-01 2');
  v_id := (r ->> 'id')::uuid;
  perform pg_temp.igual('6 · un borrador no cuenta', concat_ws(' ', pg_temp.min('01'), pg_temp.tablas('01', 2026, 5) #>> '{0,importes,1,importe}'), '1300 1200');
  update public.lab_convenio_importe set importe = null where version_id = v_ceg and categoria = '10' and concepto_codigo = 'plus_convenio';
  perform pg_temp.igual('6 · lo que falta llega vacío, no se calla', pg_temp.tablas('01', 2026, 5) #> '{0,importes,0}' ->> 'importe', null);
  perform pg_temp.igual('6 · y va', jsonb_array_length(pg_temp.tablas('01', 2026, 5) #> '{0,importes}')::text, '2');
  perform pg_temp.igual('6 · y no hay total al año', (select x.anual::text from public._lab_convenio_anual(pg_temp.i('a0'), v_ceg) x where x.categoria = '10'), null);
  update public.lab_convenio_importe set importe = 100 where version_id = v_ceg and categoria = '10' and concepto_codigo = 'plus_convenio';
  perform pg_temp.igual('6 · dos borradores, no', pg_temp.como('e1', format('select public.lab_convenio_copiar(%L, null, %L)', v_ceg, '2026-01-01')) ->> 'ok', 'false');
  -- La tabla pasa de 1.200 × 14 + 100 × 12 = 18.000 a 1.320 × 14 + 110 × 12 = 19.800, y la otra de 19.400 a 21.340.
  r := pg_temp.como('e1', format('select public.lab_convenio_comparar(%L)', v_id));
  perform pg_temp.igual('6 · categorías', (select string_agg(concat_ws(' ', x ->> 'categoria', x ->> 'antes', x ->> 'luego'), ' | ') from jsonb_array_elements(r -> 'categorias') x), '10 18000.00 19800.00 | 20 19400.00 21340.00');
  -- p1 sin pactar: 1.800 más. p2 cobra 1.250 × 14 = 17.500: le faltan 2.300. p3, 19.600: le faltan 1.740 y absorbe 200. p4, media jornada: 970. p5, de la empresa y categoría 20: 1.940. p6, sin categoría.
  perform pg_temp.igual('6 · personas', (select string_agg(concat_ws(' ', right(x ->> 'employee_id', 2), x ->> 'sube', x ->> 'absorbe', x ->> 'falta'), ' | ' order by x ->> 'employee_id') from jsonb_array_elements(r -> 'filas') x),
    '01 1800.00 | 02 2300.00 0 | 03 1740.00 200.00 | 04 970.00 | 05 1940.00 | 06 sin_categoria');
  perform pg_temp.igual('6 · la cuenta', concat_ws(' ', r ->> 'personas', r ->> 'suben', r ->> 'bajan', r ->> 'igual', r ->> 'por_mirar', r ->> 'sube_al_anio', r ->> 'atrasos_desde'), '6 5 0 0 1 8750.00 2026-01-01');

  -- 7 · Activar: primero lo que falta, luego las dudas
  r := pg_temp.como('e1', format('select public.lab_convenio_activar(%L, true)', v_id));
  perform pg_temp.igual('7 · falta la antigüedad', concat_ws(' ', r ->> 'ok', r #>> '{faltan,0,campo}', jsonb_array_length(r -> 'faltan')), 'false antiguedad 1');
  r := pg_temp.como('e1', format('select public.lab_convenio_guardar(%L, %L)', v_id, '{"reglas": [{"clave": "antiguedad", "valor": {"tipo": "veces", "tramos": [{"anios": 2}]}}]}'));
  perform pg_temp.igual('7 · mal escrita', pg_temp.como('e1', format('select public.lab_convenio_activar(%L, true)', v_id)) #>> '{faltan,0,mensaje}', 'La antigüedad no está bien escrita.');
  r := pg_temp.como('e1', format('select public.lab_convenio_guardar(%L, %L)', v_id, '{"nombre": "CONVENIO INVENTADO 2026", "reglas": [{"clave": "antiguedad", "valor": {"tipo": "no", "tramos": []}}, {"clave": "jornada", "valor": {"horas_dia": 7.5}}]}'));
  perform pg_temp.igual('7 · se guarda', r ->> 'ok', 'true');
  update public.lab_convenio_regla set valor = '{"tipo": "veces", "tramos": [{"anios": 2, "valor": 1}]}' where version_id = v_id and clave = 'antiguedad';
  perform pg_temp.igual('7 · antigüedad sin importe', pg_temp.como('e1', format('select public.lab_convenio_activar(%L, true)', v_id)) #>> '{faltan,0,mensaje}', 'Hay antigüedad y falta cuánto es en: 10, 20.');
  update public.lab_convenio_regla set valor = '{"tipo": "no", "tramos": []}' where version_id = v_id and clave = 'antiguedad';
  update public.lab_convenio_importe set unidad = 'paga' where version_id = v_id and concepto_codigo = 'plus_convenio';
  perform pg_temp.igual('7 · por paga, no', pg_temp.como('e1', format('select public.lab_convenio_activar(%L, true)', v_id)) #>> '{faltan,0,campo}', 'importes');
  update public.lab_convenio_importe set unidad = 'mes' where version_id = v_id and concepto_codigo = 'plus_convenio';
  perform pg_temp.igual('7 · lo que no viene se queda', (select count(*)::text from public.lab_convenio_importe where version_id = v_id), '4');
  perform pg_temp.igual('7 · un dato que no vale', pg_temp.como('e1', format('select public.lab_convenio_guardar(%L, %L)', v_id, '{"desde": "nunca"}')) ->> 'ok', 'false');
  perform pg_temp.igual('7 · repetido', pg_temp.como('e1', format('select public.lab_convenio_guardar(%L, %L)', v_id, '{"importes": [{"categoria": "10", "concepto": "salario_base", "importe": 1}, {"categoria": "10", "concepto": "salario_base", "importe": 2}]}')) ->> 'ok', 'false');
  perform pg_temp.igual('7 · y no se ha llevado nada por delante', (select count(*)::text from public.lab_convenio_importe where version_id = v_id), '4');
  r := pg_temp.como('e1', format('select public.lab_convenio_activar(%L)', v_id));
  perform pg_temp.igual('7 · pide mirar las dudas', concat_ws(' ', r ->> 'ok', r ->> 'confirmar', jsonb_array_length(r -> 'dudas')), 'false true 2');
  r := pg_temp.como('e1', format('select public.lab_convenio_activar(%L, true)', v_id));
  perform pg_temp.igual('7 · activa', concat_ws(' ', r ->> 'ok', r ->> 'sustituye'), 'true');
  perform pg_temp.igual('7 · quién', (select concat_ws(' ', v.estado, v.revisado_por = pg_temp.i('e1'), v.revisado_at is not null) from public.lab_convenio_version v where v.id = v_id), 'vigente t t');
  perform pg_temp.igual('7 · la ficha', concat_ws(' ', pg_temp.min('01'), pg_temp.min('04')), '1430.00 1540.00');
  perform pg_temp.igual('7 · y las horas', concat_ws(' ', (select horas_dia from public.lab_convenio where account_id = pg_temp.i('a0') and codigo = '900'),
    (select p.entrada #>> '{convenio,horas_dia}' from public._nom_personas(pg_temp.i('a0'), pg_temp.i('c1'), 2026, 5, array[pg_temp.i('01')]) p), (select p.entrada #>> '{convenio,horas_dia}' from public._nom_personas(pg_temp.i('a0'), pg_temp.i('c1'), 2025, 5, array[pg_temp.i('01')]) p)), '7.5 7.5 8');
  perform pg_temp.igual('7 · diciembre de 2025, la de antes, hasta el 31', (select concat_ws(' ', t #>> '{0,desde}', t #>> '{0,hasta}', jsonb_array_length(t)) from (select pg_temp.tablas('01', 2025, 12) as t) x), '2025-01-01 2025-12-31 1');
  perform pg_temp.igual('7 · lo vigente no se cambia', pg_temp.como('e1', format('select public.lab_convenio_guardar(%L, %L)', v_id, '{"nombre": "x"}')) ->> 'ok', 'false');

  -- 8 · Otra desde el mismo día sustituye; quitarla devuelve la de antes. Cegid no pisa lo revisado
  r := pg_temp.como('e1', format('select public.lab_convenio_copiar(%L)', v_id));
  r := pg_temp.como('e1', format('select public.lab_convenio_activar(%L, true)', r ->> 'id'));
  perform pg_temp.igual('8 · sustituye', r ->> 'sustituye', v_id::text);
  perform pg_temp.igual('8 · queda una vigente ese día', (select count(*)::text from public.lab_convenio_version where account_id = pg_temp.i('a0') and convenio_codigo = '900' and desde = '2026-01-01' and estado = 'vigente'), '1');
  r := pg_temp.como('e1', format('select public.lab_convenio_quitar(%L)', r ->> 'id'));
  perform pg_temp.igual('8 · vuelve', concat_ws(' ', r ->> 'ok', r ->> 'vuelve'), 'true ' || v_id);
  update public.lab_convenio set datos = datos || '{"Fecha revisión": "01/01/2026"}', horas_dia = 8, lote_id = null where account_id = pg_temp.i('a0') and codigo = '900';
  update public.lab_convenio_tabla set importe = 1 where account_id = pg_temp.i('a0') and concepto_codigo = 'salario_base';
  perform pg_temp.igual('8 · Cegid no pisa', concat_ws(' ', pg_temp.min('01'), (select horas_dia from public.lab_convenio where account_id = pg_temp.i('a0') and codigo = '900')), '1430.00 7.5');
  perform pg_temp.igual('8 · las horas del alta, según el día', concat_ws(' ', public._lab_convenio_horas_dia(pg_temp.i('a0'), '900', '2025-06-01'), public._lab_convenio_horas_dia(pg_temp.i('a0'), '900', '2026-06-01')), '8 7.5');
  perform pg_temp.igual('8 · la de Cegid no se quita', pg_temp.como('e1', format('select public.lab_convenio_quitar(%L)', v_ceg)) ->> 'ok', 'false');

  -- 9 · La biblioteca
  perform pg_temp.igual('9 · leídos', (select string_agg(concat_ws(' ', v.convenio_codigo, v.estado, v.desde, v.hasta, (select count(distinct i.categoria) from public.lab_convenio_importe i where i.version_id = v.id and i.categoria <> '*')), ' | ' order by v.convenio_codigo)
    from public.lab_convenio_version v where v.account_id is null and v.convenio_codigo in ('28002085011981', '28004115011982')), '28002085011981 borrador 2025-01-01 26 | 28004115011982 borrador 2025-01-01 2025-12-31 45');
  v_bib := (select v.id from public.lab_convenio_version v where v.account_id is null and v.convenio_codigo = '28004115011982');
  perform pg_temp.falla('e1', format('select public.lab_convenio_activar(%L, true)', v_bib), 'NO_EXISTE');
  perform pg_temp.falla('e1', format('select public.lab_convenio_guardar(%L, %L)', v_bib, '{"nombre": "x"}'), 'NO_EXISTE');
  perform pg_temp.falla('e1', format('select public.lab_convenio_quitar(%L)', v_bib), 'NO_EXISTE');
  perform pg_temp.igual('9 · hace falta el código', pg_temp.como('e1', format('select public.lab_convenio_copiar(%L)', v_bib)) #>> '{faltan,0,campo}', 'codigo');
  r := pg_temp.como('e1', format('select public.lab_convenio_copiar(%L, %L)', v_bib, '950'));
  perform pg_temp.igual('9 · trae sus dudas', concat_ws(' ', r ->> 'ok', jsonb_array_length(r -> 'dudas') > 3), 'true t');
  perform pg_temp.igual('9 · recién copiada, es la del boletín', (select v.origen from public.lab_convenio_version v where v.id = (r ->> 'id')::uuid), 'boletin');
  perform pg_temp.como('e1', format('select public.lab_convenio_guardar(%L, %L)', r ->> 'id', '{"desde": "2025-01-01"}'));
  perform pg_temp.igual('9 · tocada a mano, ya no', (select concat_ws(' ', v.origen, 'Se ha cambiado algo a mano sobre lo leído en el boletín.' = any (v.dudas)) from public.lab_convenio_version v where v.id = (r ->> 'id')::uuid), 'mano t');
  -- Un conductor: 40 € × 455 días + 239,50 × 15 = 21.792,50. Un jefe: (1.387,94 + 239,50) × 15 = 24.411,60.
  perform pg_temp.igual('9 · al año', (select string_agg(x.anual::text, ' ' order by x.categoria) from public._lab_convenio_anual(pg_temp.i('a0'), (r ->> 'id')::uuid) x where x.categoria in ('I-01', 'III-08')), '24411.60 21792.50');
  perform pg_temp.igual('9 · se activa', pg_temp.como('e1', format('select public.lab_convenio_activar(%L, true)', r ->> 'id')) ->> 'ok', 'true');
  update public.lab_contrato_condicion set convenio_codigo = '950', categoria = 'III-08' where contrato_id = pg_temp.i('11');
  f := pg_temp.tablas('01', 2025, 5);
  perform pg_temp.igual('9 · lo que llega al cálculo', concat_ws(' ', (select string_agg(concat_ws(' ', x ->> 'concepto', x ->> 'importe', x ->> 'unidad'), ', ') from jsonb_array_elements(f #> '{0,importes}') x), jsonb_array_length(f #> '{0,pagas}'), f #>> '{0,antiguedad,tipo}', jsonb_array_length(f #> '{0,antiguedad,tramos}')),
    'antiguedad 38.70 mes, plus_convenio 239.50 mes, salario_base 40.00 dia 3 veces 5');
  perform pg_temp.igual('9 · acabada, no se calcula con ella', pg_temp.tablas('01', 2026, 5)::text, '[]');
  perform pg_temp.igual('9 · acabada, hay categorías y no hay mínimo', (select concat_ws(' ', jsonb_array_length(x #> '{contrato,categorias}'), x #>> '{salario,minimo_convenio}', x #>> '{salario,minimo_porque}')
    from (select pg_temp.como('e1', format('select public.lab_ficha(%L)', pg_temp.i('01'))) as x) y), '45 sin_tablas');
  -- Hostelería: 1.415,47 × 14 + 191,22 × 11 = 21.920,00.
  r := pg_temp.como('e1', format('select public.lab_convenio_copiar(%L, %L)', (select v.id from public.lab_convenio_version v where v.account_id is null and v.convenio_codigo = '28002085011981'), '960'));
  perform pg_temp.igual('9 · hostelería, al año', (select x.anual::text from public._lab_convenio_anual(pg_temp.i('a0'), (r ->> 'id')::uuid) x where x.categoria = 'I A'), '21920.00');
  perform pg_temp.igual('9 · hostelería se activa', pg_temp.como('e1', format('select public.lab_convenio_activar(%L, true)', r ->> 'id')) ->> 'ok', 'true');

  -- 10 · Borrar la cuenta entera no se atasca
  insert into public.accounts (id, name, slug) values (pg_temp.i('90'), 'Cuenta para Borrar NOM1c', 'prueba-nom1c-x');
  insert into public.lab_convenio (account_id, codigo, nombre, datos) values (pg_temp.i('90'), '1', 'UNO', '{"Nombre": "UNO"}');
  insert into public.lab_convenio_tabla (account_id, convenio_codigo, categoria, concepto_codigo, importe) values (pg_temp.i('90'), '1', '1', '1', 1000);
  delete from public.accounts where id = pg_temp.i('90');
  perform pg_temp.igual('10 · no queda nada', (select count(*)::text from public.lab_convenio_version where account_id = pg_temp.i('90')), '0');
  perform pg_temp.igual('10 · motor', public._nom_motor(), 'nom1c-1');
end $$;
-- La vuelta atrás no borra lo que ha hecho una persona.
savepoint s;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261227T2200_ktfpzm_nom1c_convenios.down.sql
rollback to savepoint s;
\set ON_ERROR_STOP 1
do $$ begin if to_regclass('public.lab_convenio_version') is null then raise exception 'NOM1c: la vuelta atrás ha borrado versiones hechas a mano'; end if; end $$;
select 'NOM1c · CORRECTA' as resultado;
rollback;

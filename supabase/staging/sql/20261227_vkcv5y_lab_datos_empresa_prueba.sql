-- supabase/staging/sql/20261227_vkcv5y_lab_datos_empresa_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T2100 (datos laborales de la empresa y sus centros) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio.
-- Despacho A0, empresas C1 y C2: e1 administrador · e2 laboral de todas, modificar · e3 laboral solo de C1, modificar · e4 laboral, solo ver · e5 trabajador.
-- Despacho B0, empresa C3: e6 administrador. Cuenta F0, empresa C4, sin marca: e7 administrador.
-- sin usuario: entra como cada persona con set_config('role', 'authenticated') dentro de pg_temp.como.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA LABEMP: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('da7e0000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba LABEMP', 'prueba-labemp', 'sumied'), (pg_temp.i('b0'), 'Otro Despacho de Prueba LABEMP', 'prueba-labemp-b', 'sumied'),
  (pg_temp.i('f0'), 'Cuenta sin Marca de Prueba LABEMP', 'prueba-labemp-f', null);
insert into public.company (id, account_id, legal_name, tax_id, is_active, fiscal_city, fiscal_postal_code) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa Inventada Uno, S.L.', 'B00000111', true, 'Madrid', '28001'), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa Inventada Dos, S.L.', 'B00000222', true, 'Valencia', '46001'),
  (pg_temp.i('c3'), pg_temp.i('b0'), 'Empresa Inventada Tres, S.L.', 'B00000333', true, 'Madrid', '28001'), (pg_temp.i('c4'), pg_temp.i('f0'), 'Empresa Inventada Cuatro, S.L.', 'B00000444', true, 'Madrid', '28001');
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-labemp.example' from unnest(array['e1','e2','e3','e4','e5','e6','e7']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A'), (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Laboral todas'), (pg_temp.i('e3'), pg_temp.i('a0'), 'worker', true, 'Laboral una'),
  (pg_temp.i('e4'), pg_temp.i('a0'), 'worker', true, 'Laboral lee'), (pg_temp.i('e5'), pg_temp.i('a0'), 'worker', true, 'Trabajador'), (pg_temp.i('e6'), pg_temp.i('b0'), 'admin', true, 'Admin B'),
  (pg_temp.i('e7'), pg_temp.i('f0'), 'admin', true, 'Admin F');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'laboral', '{"personal": 3}', true, '{}'), (pg_temp.i('a0'), pg_temp.i('e3'), 'laboral', '{"personal": 3}', false, array[pg_temp.i('c1')]),
  (pg_temp.i('a0'), pg_temp.i('e4'), 'laboral', '{"personal": 1}', true, '{}');

insert into public.employees (id, account_id, company_id, name, active, start_date) values (pg_temp.i('01'), pg_temp.i('a0'), pg_temp.i('c1'), 'Persona Inventada 01', true, '2024-01-01');
update public.user_profiles set employee_id = pg_temp.i('01') where user_id = pg_temp.i('e5');
insert into public.lab_contrato (id, account_id, employee_id, numero, clave, fecha_alta, origen) values (pg_temp.i('11'), pg_temp.i('a0'), pg_temp.i('01'), '1', '100', '2024-01-01', 'sumied');
insert into public.lab_contrato_condicion (account_id, contrato_id, vigente_desde, cuenta_cotizacion) values (pg_temp.i('a0'), pg_temp.i('11'), '2024-01-01', '0111 28 0000009 09');
insert into public.locations (id, account_id, company_id, name, address) values (pg_temp.i('d1'), pg_temp.i('a0'), pg_temp.i('c1'), 'Centro Inventado Uno', 'Calle Inventada 1'),
  (pg_temp.i('d2'), pg_temp.i('a0'), pg_temp.i('c2'), 'Centro Inventado Dos', 'Calle Ficticia 2');

do $$ begin if not has_table_privilege('service_role', 'public.lab_convenio', 'select') then
  grant select on all tables in schema public to service_role; alter role service_role bypassrls; end if; end $$;
insert into public.conta_acceso_regla (orden, tipo, patron, modulo, apartado, propia, por_que)
select 30, 'ambos', '^(lab_[a-z0-9_]+|conta_propuesta_nomina[a-z_]*)$', 'personal', 'laboral', true, 'Laboral de Sumied' -- La base local no trae esta regla; staging, sí.
 where not exists (select 1 from public.conta_acceso_regla where 'lab_empresa_ver' ~ patron);

-- Quitarla y ponerla dos veces
select to_regclass('public.lab_empresa') is not null as ya_esta \gset
\if :ya_esta
delete from public.lab_empresa where company_id is not null;
delete from public.lab_cuenta_cotizacion where id is not null;
delete from public.lab_centro where location_id is not null;
\i supabase/vuelta-atras/20261227T2100_vkcv5y_lab_datos_empresa.down.sql
\endif
select public._acc_clasificar() is not null as clasificado;
create temp table recursos_antes on commit drop as select tipo, recurso, modulo, apartado, nivel, escribe_en, propia, origen from public.conta_acceso_recurso;
create temp table funciones_antes on commit drop as select p.oid::regprocedure::text as f from pg_proc p where p.pronamespace = 'public'::regnamespace;
\i supabase/migrations/20261227T2100_vkcv5y_lab_datos_empresa.sql
\i supabase/vuelta-atras/20261227T2100_vkcv5y_lab_datos_empresa.down.sql
do $$ begin
  if exists ((select tipo, recurso, modulo, apartado, nivel, escribe_en, propia, origen from public.conta_acceso_recurso except table recursos_antes)
      union all (table recursos_antes except select tipo, recurso, modulo, apartado, nivel, escribe_en, propia, origen from public.conta_acceso_recurso)) then raise exception 'LABEMP: la vuelta atrás no deja los accesos como estaban'; end if;
  if exists (select 1 from pg_class where relnamespace = 'public'::regnamespace and relname in ('lab_empresa', 'lab_cuenta_cotizacion', 'lab_centro'))
     or exists (select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace except table funciones_antes) then raise exception 'LABEMP: la vuelta atrás deja algo'; end if;
end $$;
\i supabase/migrations/20261227T2100_vkcv5y_lab_datos_empresa.sql
\i supabase/migrations/20261227T2100_vkcv5y_lab_datos_empresa.sql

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
    raise exception 'LABEMP: falló con «%», no con «%»', sqlerrm, con;
  end;
  raise exception 'LABEMP: no falló, se esperaba «%»: %', con, q;
end $$;
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'LABEMP · %: salió «%» y se esperaba «%»', p_que, a, b; end if; end $$;
create function pg_temp.ver(p_user text default 'e1', p_empresa text default 'c1') returns jsonb language sql as $$
  select pg_temp.como(p_user, format('select public.lab_empresa_ver(%L)', pg_temp.i(p_empresa))) $$;
create function pg_temp.guarda(p_datos jsonb, p_user text default 'e1', p_empresa text default 'c1') returns jsonb language sql as $$
  select pg_temp.como(p_user, format('select public.lab_empresa_guardar(%L, %L::jsonb)', pg_temp.i(p_empresa), p_datos)) $$;

do $$
declare r jsonb; x record; t text;
begin
  -- 1 · Quién ve y quién cambia
  for x in select * from (values ('e1', 'c1', true, true), ('e1', 'c2', true, true), ('e2', 'c2', true, true), ('e3', 'c1', true, true), ('e3', 'c2', false, false), ('e4', 'c1', false, true), ('e5', 'c1', false, false),
                                 ('e6', 'c1', false, false), ('e1', 'c3', false, false), ('e7', 'c4', true, true)) v(u, c, cambia, ve) loop
    if x.ve then perform pg_temp.igual('1 · ve ' || x.u || x.c, pg_temp.ver(x.u, x.c) ->> 'puede_cambiar', x.cambia::text);
    else perform pg_temp.falla(x.u, format('select public.lab_empresa_ver(%L)', pg_temp.i(x.c)), 'NO_AUTORIZADO'); end if;
    if not x.cambia then
      perform pg_temp.falla(x.u, format('select public.lab_empresa_guardar(%L, %L)', pg_temp.i(x.c), '{"mutua":"X"}'), 'NO_AUTORIZADO');
      perform pg_temp.falla(x.u, format('select public.lab_empresa_cuenta_guardar(%L, %L)', pg_temp.i(x.c), '28000000101'), 'NO_AUTORIZADO');
    end if;
  end loop;
  perform pg_temp.falla('e3', format('select public.lab_centro_guardar(%L, %L)', pg_temp.i('d2'), '{"numero":"2"}'), 'NO_AUTORIZADO');
  perform pg_temp.falla('e4', format('select public.lab_centro_guardar(%L, %L)', pg_temp.i('d1'), '{"numero":"2"}'), 'NO_AUTORIZADO');
  -- Las tablas no se escriben a mano ni se leen sin entrar.
  foreach t in array array['lab_empresa', 'lab_cuenta_cotizacion', 'lab_centro'] loop
    perform pg_temp.falla('e1', format('with b as (delete from public.%I returning 1) select to_jsonb(count(*)) from b', t), 'permission denied');
    perform pg_temp.igual('1 · sin entrar, ' || t, has_table_privilege('anon', 'public.' || t, 'select')::text, 'false');
    perform pg_temp.igual('1 · límites en ' || t, (select string_agg(policyname || ':' || permissive, ' ' order by policyname) from pg_policies where schemaname = 'public' and tablename = t), 'acc_limite:RESTRICTIVE ' || t || '_leer:PERMISSIVE');
  end loop;
  perform pg_temp.igual('1 · sin entrar, ninguna función', (select string_agg(p.proname, ' ') from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ '^_?lab_(empresa|centro_guardar)' and p.proname <> '_lab_empresa_unica' and has_function_privilege('anon', p.oid, 'execute')), null);
  perform pg_temp.igual('1 · la API las conoce', (select string_agg(recurso || ':' || nivel, ' ' order by recurso) from public.conta_acceso_recurso where tipo = 'rpc' and recurso in ('lab_empresa_ver', 'lab_empresa_guardar', 'lab_empresa_cuenta_guardar', 'lab_centro_guardar')),
    'lab_centro_guardar:2 lab_empresa_cuenta_guardar:2 lab_empresa_guardar:2 lab_empresa_ver:1');

  -- 2 · Guardar, ver, cambiar y quitar
  r := pg_temp.guarda('{"regimen_ss":"general","mutua":" Mutua Inventada ","pagas_anuales":"14","pagas_prorrateadas":false,"municipio_codigo":"28079","representante_nombre":"Carmen Ejemplo","hacienda":"28000","inactiva":false}', 'e3');
  perform pg_temp.igual('2 · guarda', r ->> 'ok', 'true');
  r := pg_temp.ver();
  perform pg_temp.igual('2 · se ve', concat_ws('|', r -> 'datos' ->> 'mutua', r -> 'datos' ->> 'pagas_anuales', r -> 'empresa' ->> 'hacienda', r -> 'empresa' ->> 'nif'), 'Mutua Inventada|14|28000|B00000111');
  perform pg_temp.igual('2 · hacienda en company', (select tax_office_code from public.company where id = pg_temp.i('c1')), '28000');
  perform pg_temp.guarda('{"mutua":""}');
  perform pg_temp.igual('2 · quita', pg_temp.ver() -> 'datos' ->> 'mutua', null);
  perform pg_temp.igual('2 · lo demás sigue', pg_temp.ver() -> 'datos' ->> 'representante_nombre', 'Carmen Ejemplo');
  perform pg_temp.igual('2 · historial', (select count(*)::text from public.lab_cambio where tabla = 'lab_empresa' and registro_id = pg_temp.i('c1') and campo = 'mutua'), '2');
  r := pg_temp.guarda('{"municipio_codigo":"2","hacienda":"x","pagas_anuales":"40","sello_path":"otra/cosa.png"}');
  perform pg_temp.igual('2 · dice lo que falla', concat_ws(' ', r ->> 'ok', (select string_agg(f ->> 'campo', ' ' order by f ->> 'campo') from jsonb_array_elements(r -> 'faltan') f)), 'false hacienda municipio_codigo pagas_anuales sello_path');
  perform pg_temp.falla('e1', format('select public.lab_empresa_guardar(%L, %L)', pg_temp.i('c1'), '{"account_id":"x"}'), 'CAMPO_DESCONOCIDO');
  perform pg_temp.falla('e1', format('select public.lab_empresa_guardar(%L, %L)', pg_temp.i('c1'), '{"regimen_ss":"otro"}'), 'violates check');

  -- 3 · Cuentas de cotización
  perform pg_temp.igual('3 · la de los contratos', pg_temp.ver() ->> 'cuentas_en_contratos', '["28000000909"]');
  perform pg_temp.como('e1', format('select public.lab_empresa_cuenta_guardar(%L, %L)', pg_temp.i('c1'), '0111 28 0000009 09'));
  perform pg_temp.como('e1', format('select public.lab_empresa_cuenta_guardar(%L, %L, %L, true)', pg_temp.i('c1'), '28000001111', 'formación'));
  r := pg_temp.ver();
  perform pg_temp.igual('3 · principal', (select string_agg(concat_ws(':', c ->> 'cuenta', c ->> 'principal', c ->> 'nota'), ' ') from jsonb_array_elements(r -> 'cuentas') c), '28000001111:true:formación 28000000909:false');
  perform pg_temp.igual('3 · ya no se propone', r ->> 'cuentas_en_contratos', '[]');
  perform pg_temp.como('e1', format('select public.lab_empresa_cuenta_guardar(%L, %L, null, false, true)', pg_temp.i('c1'), '28000001111'));
  perform pg_temp.igual('3 · queda una principal', (select string_agg(concat_ws(':', c ->> 'cuenta', c ->> 'principal'), ' ') from jsonb_array_elements(pg_temp.ver() -> 'cuentas') c), '28000000909:true');
  r := pg_temp.como('e1', format('select public.lab_empresa_cuenta_guardar(%L, %L)', pg_temp.i('c1'), '123'));
  perform pg_temp.igual('3 · mal escrita', r ->> 'ok', 'false');

  -- 3b · El sello: solo de quien lleva esa empresa, y de su cuenta.
  for x in select * from (values ('e1', 'a0', 'c1', 2, true), ('e3', 'a0', 'c1', 2, true), ('e3', 'a0', 'c2', 1, false), ('e4', 'a0', 'c1', 1, true), ('e4', 'a0', 'c1', 2, false), ('e5', 'a0', 'c1', 1, false),
                                 ('e6', 'a0', 'c1', 1, false), ('e1', 'a0', 'c3', 1, false)) v(u, a, c, n, puede) loop
    perform pg_temp.igual('3b · sello ' || x.u || x.c || x.n, (pg_temp.como(x.u, format('select to_jsonb(public._lab_sello_puede(%L, %s))', pg_temp.i(x.a) || '/' || pg_temp.i(x.c) || '/s.png', x.n)))::text, x.puede::text);
  end loop;
  perform pg_temp.igual('3b · ruta rara', (pg_temp.como('e1', $q$select to_jsonb(public._lab_sello_puede('a/b/c', 1))$q$))::text, 'false');

  -- 4 · Centros
  r := pg_temp.como('e3', format('select public.lab_centro_guardar(%L, %L)', pg_temp.i('d1'), '{"numero":"1","codigo_postal":"28001","responsable":"Diego Muestra","cnae":"5610","cuenta_cotizacion":"0111 28 0000009 09"}'));
  perform pg_temp.igual('4 · guarda', r ->> 'ok', 'true');
  r := pg_temp.ver();
  perform pg_temp.igual('4 · solo los suyos', jsonb_array_length(r -> 'centros')::text, '1');
  perform pg_temp.igual('4 · se ve', concat_ws('|', r -> 'centros' -> 0 ->> 'nombre', r -> 'centros' -> 0 -> 'datos' ->> 'responsable', r -> 'centros' -> 0 -> 'datos' ->> 'cuenta_cotizacion'), 'Centro Inventado Uno|Diego Muestra|28000000909');
  r := pg_temp.como('e1', format('select public.lab_centro_guardar(%L, %L)', pg_temp.i('d1'), '{"numero":"0","cnae":"56"}'));
  perform pg_temp.igual('4 · dice lo que falla', r ->> 'ok', 'false');
  -- Si el local pasa a otra empresa, lo de la anterior no se enseña.
  update public.employees set company_id = pg_temp.i('c2') where id = pg_temp.i('01') and false;
  update public.locations set company_id = pg_temp.i('c2') where id = pg_temp.i('d1');
  perform pg_temp.igual('4 · cambia de empresa', (select c -> 'datos' ->> 'responsable' from jsonb_array_elements(pg_temp.ver('e1', 'c2') -> 'centros') c where c ->> 'id' = pg_temp.i('d1')::text), null);
end $$;

-- 5 · Con algo guardado, la vuelta atrás se para
savepoint antes_de_volver;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261227T2100_vkcv5y_lab_datos_empresa.down.sql
\set fallo :SQLSTATE
rollback to savepoint antes_de_volver;
\set ON_ERROR_STOP 1
select set_config('prueba.fallo', :'fallo', true) as fallo;
do $$ begin if current_setting('prueba.fallo') <> '25P02' then raise exception 'LABEMP · 5: la vuelta atrás no se ha parado (%)', current_setting('prueba.fallo'); end if; end $$;
\echo LABEMP: todo bien
rollback;

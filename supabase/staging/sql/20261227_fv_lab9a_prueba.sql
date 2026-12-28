-- supabase/staging/sql/20261227_fv_lab9a_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T1500 (LAB9a · vencimientos de contratos) y de su vuelta atrás. En ROLLBACK. Todo inventado (T11).
-- «Hoy» va fijo (01/02/2027) para que las fechas no dependan del día en que se pase.
-- Despacho A0 (marca): empresas c1 y c2. Despacho B0 (marca): c3. Restaurante F0 (sin marca): c4.
-- e1 administrador de A0 · e2 laboral SOLO de c1 (nivel 3) · e3 administrador de B0 · e4 administrador de F0 · e6 laboral de c1 solo para leer
-- e7 trabajador de A0 (sin perfil de Laboral).
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA LAB9a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select exists (select 1 from pg_proc where proname = 'lab_vencimientos' and pronamespace = 'public'::regnamespace) as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261227T1500_fv_lab9a_vencimientos.down.sql
\endif
\i supabase/migrations/20261227T1500_fv_lab9a_vencimientos.sql
\i supabase/vuelta-atras/20261227T1500_fv_lab9a_vencimientos.down.sql
\i supabase/migrations/20261227T1500_fv_lab9a_vencimientos.sql
\i supabase/migrations/20261227T1500_fv_lab9a_vencimientos.sql
\i supabase/migrations/20261227T1700_fv_lab9a_centro.sql
\i supabase/vuelta-atras/20261227T1700_fv_lab9a_centro.down.sql
\i supabase/migrations/20261227T1700_fv_lab9a_centro.sql
\i supabase/migrations/20261227T1700_fv_lab9a_centro.sql

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('9a9a0000-0000-4000-8000-' || lpad(n, 12, '0'))::uuid $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba LAB9a', 'prueba-lab9a', 'sumied'),
  (pg_temp.i('b0'), 'Otro Despacho de Prueba LAB9a', 'prueba-lab9a-b', 'sumied'), (pg_temp.i('f0'), 'Restaurante de Prueba LAB9a', 'prueba-lab9a-f', null);
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111', true), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222', true),
  (pg_temp.i('c3'), pg_temp.i('b0'), 'Empresa del Otro Despacho, S.L.', 'B00000333', true), (pg_temp.i('c4'), pg_temp.i('f0'), 'Restaurante Inventado, S.L.', 'B00000444', true);
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-lab9a.example' from unnest(array['e1','e2','e3','e4','e6','e7']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A'), (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Laboral c1'),
  (pg_temp.i('e3'), pg_temp.i('b0'), 'admin', true, 'Admin B'), (pg_temp.i('e4'), pg_temp.i('f0'), 'admin', true, 'Admin F'),
  (pg_temp.i('e6'), pg_temp.i('a0'), 'worker', true, 'Laboral lee'), (pg_temp.i('e7'), pg_temp.i('a0'), 'worker', true, 'Trabajador');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'laboral', '{"personal": 3}', false, array[pg_temp.i('c1')]),
  (pg_temp.i('a0'), pg_temp.i('e6'), 'laboral', '{"personal": 1}', false, array[pg_temp.i('c1')]);

-- Una persona (número n) con un contrato
create function pg_temp.persona(n int, p_emp text, p_clave text, p_alta date, p_fin date, p_prueba int default null, p_origen text default 'cegid', p_numero text default '1') returns void language plpgsql as $$
declare v_emp uuid := pg_temp.i('1' || n); v_cta uuid := (select account_id from public.company where id = pg_temp.i(p_emp));
begin
  insert into public.employees (id, account_id, company_id, name) values (v_emp, v_cta, pg_temp.i(p_emp), 'Persona Inventada ' || n) on conflict (id) do nothing;
  insert into public.lab_contrato (id, account_id, employee_id, numero, clave, fecha_alta, fecha_fin_prevista, periodo_prueba_dias, origen)
  values (pg_temp.i(n || '0' || p_numero), v_cta, v_emp, p_numero, p_clave, p_alta, p_fin, p_prueba, p_origen);
end $$;
do $$ begin
  perform pg_temp.persona(1,  'c1', '402', '2026-11-01', '2027-04-02');            -- fin a 60 días
  perform pg_temp.persona(2,  'c1', '402', '2026-12-01', '2027-04-03');            -- fin a 61: aún no
  perform pg_temp.persona(3,  'c1', '410', '2026-09-01', '2027-02-01');            -- termina hoy
  perform pg_temp.persona(4,  'c1', '410', '2026-09-01', '2027-01-31');            -- terminó y sigue de alta
  perform pg_temp.persona(5,  'c1', '410', '2026-04-01', '2027-03-31');            -- un año justo: sin preaviso
  perform pg_temp.persona(6,  'c1', '410', '2026-03-31', '2027-03-31');            -- un año y un día: preaviso
  perform pg_temp.persona(7,  'c1', '402', '2026-08-31', null);                    -- llega al máximo (fin de mes)
  perform pg_temp.persona(8,  'c1', '402', '2025-06-01', null);                    -- el anterior del encadenado (se cierra abajo)
  update public.lab_contrato set fecha_baja = '2026-05-31' where id = pg_temp.i('801');
  perform pg_temp.persona(8,  'c1', '402', '2026-08-01', null, null, 'cegid', '2');
  perform pg_temp.persona(9,  'c1', '100', '2027-01-10', null, 30);                -- prueba hasta el 08/02
  perform pg_temp.persona(10, 'c1', '100', '2027-01-10', null, 40);                -- prueba hasta el 18/02: aún no
  perform pg_temp.persona(11, 'c1', '100', '2027-02-05', null, null, 'sumied');    -- alta sin lo de la Seguridad Social
  perform pg_temp.persona(12, 'c1', '100', '2027-02-05', null);                    -- la misma, traída de Cegid: no se avisa
  perform pg_temp.persona(13, 'c1', '402', '2026-09-01', '2027-02-10');            -- baja ya dada en la ficha: no sale
  update public.employees set end_date = '2027-02-10' where id = pg_temp.i('113');
  perform pg_temp.persona(14, 'c1', '402', '2026-09-01', '2027-02-10');            -- ficha apagada: no sale
  update public.employees set active = false where id = pg_temp.i('114');
  perform pg_temp.persona(15, 'c2', '402', '2026-11-01', '2027-02-15');            -- otra empresa
  perform pg_temp.persona(16, 'c1', '410', '2026-09-01', '2027-01-15');            -- dos abiertos: el acabado no se pierde
  perform pg_temp.persona(16, 'c1', '100', '2027-01-20', null, null, 'cegid', '2');
  perform pg_temp.persona(17, 'c1', '402', '2026-12-01', null);                    -- previsible sin fin: 90 días
  update public.lab_contrato set motivo_temporal = 'previsible' where id = pg_temp.i('1701');
  perform pg_temp.persona(18, 'c1', '402', '2026-01-01', '2026-10-31');            -- anteriores solapados: no suman doble
  perform pg_temp.persona(18, 'c1', '402', '2026-01-01', '2026-10-31', null, 'cegid', '2');
  update public.lab_contrato set fecha_baja = '2026-10-31' where employee_id = pg_temp.i('118');
  perform pg_temp.persona(18, 'c1', '402', '2026-11-01', null, null, 'cegid', '3');
  perform pg_temp.persona(19, 'c1', '410', '2026-09-01', '2027-01-20');            -- baja prevista ya pasada y ficha activa
  update public.employees set end_date = '2027-01-20' where id = pg_temp.i('119');
end $$;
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
  if a is distinct from b then raise exception 'PRUEBA LAB9a · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;

insert into public.locations (id, account_id, company_id, name) values (pg_temp.i('91'), pg_temp.i('a0'), pg_temp.i('c1'), 'Centro inventado');
insert into public.lab_contrato_condicion (account_id, contrato_id, vigente_desde, location_id) values (pg_temp.i('a0'), pg_temp.i('101'), '2026-11-01', pg_temp.i('91'));
create temp table antes on commit drop as select md5(string_agg(k::text, '' order by k.id)) m from public.lab_contrato k;
create function pg_temp.lista(p_user text) returns jsonb language sql as $$ select pg_temp.como(p_user, $q$select public.lab_vencimientos(date '2027-02-01')$q$) $$;
create function pg_temp.de(r jsonb, n int) returns text language sql as $$
  select coalesce(string_agg((f ->> 'clase') || ' ' || (f ->> 'fecha') || coalesce(' avisar ' || (f ->> 'limite'), ''), ' | ' order by f ->> 'clase'), '-')
    from jsonb_array_elements(r -> 'filas') f where f ->> 'employee_id' = pg_temp.i('1' || n)::text $$;

do $$
declare r jsonb; v_clave text;
begin
  r := pg_temp.lista('e1');
  perform pg_temp.igual('fin a 60 días', pg_temp.de(r, 1), 'fin_contrato 2027-04-02');
  perform pg_temp.igual('dice el centro', (select f ->> 'centro' from jsonb_array_elements(r -> 'filas') f where f ->> 'employee_id' = pg_temp.i('11')::text), 'Centro inventado');
  perform pg_temp.igual('a 61 días aún no', pg_temp.de(r, 2), '-');
  perform pg_temp.igual('termina hoy', pg_temp.de(r, 3), 'fin_contrato 2027-02-01');
  perform pg_temp.igual('terminó y sigue', pg_temp.de(r, 4), 'terminado 2027-01-31');
  perform pg_temp.igual('un año justo', pg_temp.de(r, 5), 'fin_contrato 2027-03-31');
  perform pg_temp.igual('un año y un día', pg_temp.de(r, 6), 'fin_contrato 2027-03-31 avisar 2027-03-16');
  perform pg_temp.igual('máximo a fin de mes', pg_temp.de(r, 7), 'duracion_maxima 2027-02-27');
  perform pg_temp.igual('encadenado', pg_temp.de(r, 8), 'duracion_maxima 2027-01-31 | encadenado 2027-02-01');
  perform pg_temp.igual('prueba', pg_temp.de(r, 9), 'prueba 2027-02-08');
  perform pg_temp.igual('prueba a más de 15 días', pg_temp.de(r, 10), '-');
  perform pg_temp.igual('alta incompleta', pg_temp.de(r, 11), 'alta_incompleta 2027-02-05');
  perform pg_temp.igual('de Cegid no', pg_temp.de(r, 12), '-');
  perform pg_temp.igual('baja prevista: sale y se dice', pg_temp.de(r, 13) || ' · ' || (select f -> 'detalle' ->> 'baja_prevista' from jsonb_array_elements(r -> 'filas') f where f ->> 'employee_id' = pg_temp.i('113')::text), 'fin_contrato 2027-02-10 · 2027-02-10');
  perform pg_temp.igual('dos abiertos', pg_temp.de(r, 16), 'terminado 2027-01-15');
  perform pg_temp.igual('previsible sin fin', pg_temp.de(r, 17), 'duracion_maxima 2027-02-28');
  perform pg_temp.igual('solapados no suman doble', pg_temp.de(r, 18), '-');
  perform pg_temp.igual('baja pasada con ficha activa', pg_temp.de(r, 19), 'terminado 2027-01-20');
  perform pg_temp.igual('ficha apagada', pg_temp.de(r, 14), '-');
  perform pg_temp.igual('otra empresa, el administrador sí', pg_temp.de(r, 15), 'fin_contrato 2027-02-15');
  perform pg_temp.igual('lo pasado, arriba', r #>> '{filas,0,clase}', 'terminado');
  perform pg_temp.igual('empresas', r ->> 'empresas', '2');
  perform pg_temp.igual('puede marcar', r ->> 'puede_marcar', 'true');
  perform pg_temp.igual('los plazos sin contrastar se dicen', (select f ->> 'sin_contrastar' from jsonb_array_elements(r -> 'filas') f where f ->> 'clase' = 'encadenado'), 'true');

  -- Permisos
  r := pg_temp.lista('e2');
  perform pg_temp.igual('limitado: no ve la otra empresa', pg_temp.de(r, 15), '-');
  perform pg_temp.igual('limitado: ve la suya', pg_temp.de(r, 1), 'fin_contrato 2027-04-02');
  perform pg_temp.igual('limitado: empresas', r ->> 'empresas', '1');
  perform pg_temp.igual('solo leer: no marca', pg_temp.lista('e6') ->> 'puede_marcar', 'false');
  perform pg_temp.igual('otro despacho: nada', jsonb_array_length(pg_temp.lista('e3') -> 'filas')::text, '0');
  perform pg_temp.falla('e7', 'select public.lab_vencimientos()', 'NO_AUTORIZADO');
  perform pg_temp.falla('e4', 'select public.lab_vencimientos()', 'NO_AUTORIZADO');
  perform pg_temp.falla('e1', 'select to_jsonb((select count(*) from public.lab_vencimiento_visto))', 'permission denied');
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true);
  begin perform public.lab_vencimientos(); raise exception 'FALLA: anon leyó';
  exception when insufficient_privilege then raise notice 'ok · anon rechazado'; end;
  perform set_config('role', 'none', true); perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- Visto
  v_clave := 'terminado:' || pg_temp.i('401');
  perform pg_temp.falla('e6', format('select public.lab_vencimiento_marcar(%L, %L)', v_clave, '2027-01-31'), 'NO_AUTORIZADO');
  perform pg_temp.falla('e3', format('select public.lab_vencimiento_marcar(%L, %L)', v_clave, '2027-01-31'), 'NO_AUTORIZADO');
  perform pg_temp.falla('e2', format('select public.lab_vencimiento_marcar(%L, %L)', 'fin_contrato:' || pg_temp.i('1501'), '2027-02-15'), 'NO_AUTORIZADO');
  perform pg_temp.falla('e1', 'select public.lab_vencimiento_marcar(''otra:cosa'', date ''2027-01-31'')', 'DATOS_MAL_FORMADOS');
  perform pg_temp.falla('e1', format('select public.lab_vencimiento_marcar(%L, %L)', v_clave, '2027-01-01'), 'VENCIMIENTO_CAMBIADO');
  perform pg_temp.como('e2', format('select public.lab_vencimiento_marcar(%L, %L, %L)', v_clave, '2027-01-31', 'Llamado el cliente'));
  r := pg_temp.lista('e1');
  perform pg_temp.igual('visto: baja al final', r -> 'filas' -> -1 ->> 'clave', v_clave);
  perform pg_temp.igual('visto: con nota y quién', (r -> 'filas' -> -1 -> 'visto' ->> 'nota') || ' · ' || (r -> 'filas' -> -1 -> 'visto' ->> 'por'), 'Llamado el cliente · Laboral c1');
  update public.lab_contrato set fecha_fin_prevista = '2027-01-30' where id = pg_temp.i('401');
  r := pg_temp.lista('e1');
  perform pg_temp.igual('cambia la fecha: vuelve a estar sin ver, arriba', (select coalesce(f ->> 'visto', 'sin ver') from jsonb_array_elements(r -> 'filas') f where f ->> 'clave' = v_clave), 'sin ver');
  update public.lab_contrato set fecha_fin_prevista = '2027-01-31' where id = pg_temp.i('401');
  perform pg_temp.como('e1', format('select public.lab_vencimiento_marcar(%L, %L, null, false)', v_clave, '2027-01-31'));
  perform pg_temp.igual('quitar el visto', (select count(*)::text from public.lab_vencimiento_visto), '0');
  perform pg_temp.igual('no se ha tocado ningún contrato', (select md5(string_agg(k::text, '' order by k.id)) from public.lab_contrato k), (select m from antes));
end $$;

\i supabase/vuelta-atras/20261227T1500_fv_lab9a_vencimientos.down.sql
select (to_regclass('public.lab_vencimiento_visto') is null and to_regprocedure('public.lab_vencimientos(date,date)') is null
        and not exists (select 1 from public.lab_regla where clave like 'encadenado%')) as quitado \gset
\if :quitado
\echo ok · vuelta atrás: fuera lo nuevo
\else
\echo FALLA: la vuelta atrás no quitó todo
select 1/0;
\endif
rollback;

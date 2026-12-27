-- supabase/staging/sql/20261227_dodgvl_lab9b_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T1800 (LAB9b · prorrogar, pasar a indefinido, dar de baja, deshacer) y de su vuelta atrás.
-- En ROLLBACK. Todo inventado (T11). Las fechas van contadas desde hoy, porque las funciones usan el día de Madrid.
-- Despacho A0 (marca): empresas c1 y c2. Despacho B0 (marca): c3. Restaurante F0 (sin marca): c4.
-- e1 administrador de A0 · e2 laboral SOLO de c1 (nivel 3) · e3 administrador de B0 · e4 administrador de F0 · e6 laboral de c1 solo para leer
-- e7 trabajador de A0 (sin perfil de Laboral).
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA LAB9b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select exists (select 1 from pg_proc where proname = 'lab_contrato_baja' and pronamespace = 'public'::regnamespace) as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261227T1800_dodgvl_lab9b_decidir.down.sql
\endif
\i supabase/migrations/20261227T1800_dodgvl_lab9b_decidir.sql
\i supabase/vuelta-atras/20261227T1800_dodgvl_lab9b_decidir.down.sql
\i supabase/migrations/20261227T1800_dodgvl_lab9b_decidir.sql
\i supabase/migrations/20261227T1800_dodgvl_lab9b_decidir.sql

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('9b9b0000-0000-4000-8000-' || lpad(n, 12, '0'))::uuid $$;
create function pg_temp.hoy() returns date language sql stable as $$ select (now() at time zone 'Europe/Madrid')::date $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba LAB9b', 'prueba-lab9b', 'sumied'),
  (pg_temp.i('b0'), 'Otro Despacho de Prueba LAB9b', 'prueba-lab9b-b', 'sumied'), (pg_temp.i('f0'), 'Restaurante de Prueba LAB9b', 'prueba-lab9b-f', null);
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111', true), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222', true),
  (pg_temp.i('c3'), pg_temp.i('b0'), 'Empresa del Otro Despacho, S.L.', 'B00000333', true), (pg_temp.i('c4'), pg_temp.i('f0'), 'Restaurante Inventado, S.L.', 'B00000444', true);
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-lab9b.example' from unnest(array['e1','e2','e3','e4','e6','e7']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A'), (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Laboral c1'),
  (pg_temp.i('e3'), pg_temp.i('b0'), 'admin', true, 'Admin B'), (pg_temp.i('e4'), pg_temp.i('f0'), 'admin', true, 'Admin F'),
  (pg_temp.i('e6'), pg_temp.i('a0'), 'worker', true, 'Laboral lee'), (pg_temp.i('e7'), pg_temp.i('a0'), 'worker', true, 'Trabajador');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'laboral', '{"personal": 3}', false, array[pg_temp.i('c1')]),
  (pg_temp.i('a0'), pg_temp.i('e6'), 'laboral', '{"personal": 1}', false, array[pg_temp.i('c1')]);
insert into public.lab_catalogo_fuente (catalogo, nombre, organismo, documento, url, version, consultado)
select 'contrato', 'Contratos (prueba)', 'Inventado', 'Inventado', 'https://example.invalid', '0', current_date
 where not exists (select 1 from public.lab_catalogo_fuente x where x.catalogo = 'contrato');
insert into public.lab_catalogo (catalogo, codigo, calle, oficial, vigente, orden)
select 'contrato', c, o, o, true, 0 from (values ('189', 'INDEFINIDO TIEMPO COMPLETO'), ('289', 'INDEFINIDO TIEMPO PARCIAL'), ('402', 'TEMPORAL POR PRODUCCION')) v(c, o)
 where not exists (select 1 from public.lab_catalogo x where x.catalogo = 'contrato' and x.codigo = v.c);

-- Una persona (número n) con un contrato y su condición
create function pg_temp.persona(n int, p_emp text, p_clave text, p_alta date, p_fin date, p_numero text default '1') returns void language plpgsql as $$
declare v_emp uuid := pg_temp.i('1' || n); v_cta uuid := (select account_id from public.company where id = pg_temp.i(p_emp));
begin
  insert into public.employees (id, account_id, company_id, name, active, start_date) values (v_emp, v_cta, pg_temp.i(p_emp), 'Persona Inventada ' || n, true, p_alta) on conflict (id) do nothing;
  insert into public.lab_contrato (id, account_id, employee_id, numero, clave, fecha_alta, fecha_fin_prevista, origen)
  values (pg_temp.i(n || '0' || p_numero), v_cta, v_emp, p_numero, p_clave, p_alta, p_fin, 'sumied');
  insert into public.lab_contrato_condicion (account_id, contrato_id, vigente_desde, jornada, categoria, grupo_cotizacion)
  values (v_cta, pg_temp.i(n || '0' || p_numero), p_alta, 'completa', 'Categoría inventada', '8');
end $$;
do $$ declare h date := pg_temp.hoy(); begin
  perform pg_temp.persona(1, 'c1', '402', h - 60, h + 20);   -- prorrogar
  perform pg_temp.persona(2, 'c1', '402', h - 70, h + 10);   -- indefinido
  perform pg_temp.persona(3, 'c1', '402', h - 60, h - 3);    -- baja pasada
  perform pg_temp.persona(4, 'c1', '402', h - 60, h + 30);   -- baja futura
  perform pg_temp.persona(5, 'c1', '402', h - 60, h + 5);    -- dos contratos
  perform pg_temp.persona(5, 'c1', '189', h - 1, null, '2');
  perform pg_temp.persona(6, 'c2', '402', h - 60, h + 15);   -- otra empresa
end $$;
insert into public.vacations (employee_id, account_id, type, status, start_date, end_date, days)
values (pg_temp.i('13'), pg_temp.i('a0'), 'vacaciones', 'aprobada', pg_temp.hoy() - 3, pg_temp.hoy() - 3, 1);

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
  if a is distinct from b then raise exception 'PRUEBA LAB9b · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;
-- Todo lo de una persona, sin las marcas de hora: para ver que deshacer lo deja igual.
create function pg_temp.foto(n int) returns text language sql as $$
  select md5(concat_ws('#',
    (select string_agg((to_jsonb(k) - 'updated_at')::text, '' order by k.id) from public.lab_contrato k where k.employee_id = pg_temp.i('1' || n)),
    (select string_agg(to_jsonb(c)::text, '' order by c.id) from public.lab_contrato_condicion c join public.lab_contrato k on k.id = c.contrato_id where k.employee_id = pg_temp.i('1' || n)),
    (select concat_ws('|', active, end_date, termination_type, termination_reason) from public.employees where id = pg_temp.i('1' || n)))) $$;
create temp table antes on commit drop as select (select count(*) from public.user_profiles) perfiles, (select count(*) from public.conta_linea) lineas;

-- ── Permisos ──
do $$
declare q text := format('select public.lab_contrato_prorrogar(%L, %L, %L)', pg_temp.i('101'), pg_temp.hoy() + 20, pg_temp.hoy() + 40);
begin
  perform pg_temp.falla('e6', q, 'NO_AUTORIZADO');
  perform pg_temp.falla('e7', q, 'NO_AUTORIZADO');
  perform pg_temp.falla('e3', q, 'NO_AUTORIZADO');
  perform pg_temp.falla('e4', q, 'NO_AUTORIZADO');
  perform pg_temp.falla('e2', format('select public.lab_contrato_baja(%L, %L, %L, %L)', pg_temp.i('601'), pg_temp.hoy() + 15, pg_temp.hoy() + 15, 'fin_contrato'), 'NO_AUTORIZADO');
  perform pg_temp.falla('e2', 'select to_jsonb(public.lab_bajas_al_dia())', 'permission denied');
  perform pg_temp.falla('e1', format('select to_jsonb(public._lab_contrato_para_decidir(%L, 2))', pg_temp.i('101')), 'permission denied');
end $$;

-- ── Prorrogar ──
do $$
declare r jsonb; h date := pg_temp.hoy(); f0 text := pg_temp.foto(1); v uuid;
begin
  perform pg_temp.falla('e2', format('select public.lab_contrato_prorrogar(%L, %L, %L)', pg_temp.i('101'), h + 21, h + 40), 'VENCIMIENTO_CAMBIADO');
  r := pg_temp.como('e2', format('select public.lab_contrato_prorrogar(%L, %L, %L)', pg_temp.i('101'), h + 20, h + 20));
  perform pg_temp.igual('prórroga sin avanzar', r ->> 'ok', 'false');
  r := pg_temp.como('e2', format('select public.lab_contrato_prorrogar(%L, %L, %L, %L)', pg_temp.i('101'), h + 20, h + 60, 'Lo pide el cliente'));
  perform pg_temp.igual('prórroga dentro del máximo', (r ->> 'ok') || ' ' || jsonb_array_length(r -> 'avisos'), 'true 0');
  v := (r ->> 'cambio_id')::uuid;
  perform pg_temp.igual('fin nuevo', (select fecha_fin_prevista::text from public.lab_contrato where id = pg_temp.i('101')), (h + 60)::text);
  r := pg_temp.como('e1', format('select public.lab_contrato_prorrogar(%L, %L, %L)', pg_temp.i('101'), h + 60, h + 400));
  perform pg_temp.igual('pasa del máximo y ya tenía una', jsonb_array_length(r -> 'avisos')::text, '2');
  r := pg_temp.como('e2', format('select public.lab_decision_deshacer(%L)', v));
  perform pg_temp.igual('la primera ya no se deshace', r ->> 'ok', 'false');
  r := pg_temp.como('e2', format('select public.lab_decision_deshacer(%L)', (select c.id from public.lab_cambio c where c.employee_id = pg_temp.i('11') and c.campo = 'prorroga' order by c.cuando desc limit 1)));
  perform pg_temp.igual('la última sí', r ->> 'ok', 'true');
  perform pg_temp.igual('vuelve a la primera prórroga', (select fecha_fin_prevista::text from public.lab_contrato where id = pg_temp.i('101')), (h + 60)::text);
  r := pg_temp.como('e1', 'select public.lab_decisiones()');
  perform pg_temp.igual('en lo decidido sale la que queda', jsonb_array_length(r)::text, '1');
end $$;

-- ── Pasar a indefinido ──
do $$
declare r jsonb; h date := pg_temp.hoy(); f0 text := pg_temp.foto(2); d date; v uuid; m date; j jsonb;
begin
  d := h + 11;
  r := pg_temp.como('e2', format('select public.lab_contrato_indefinido(%L, %L, %L, %L)', pg_temp.i('201'), h + 10, d, '402'));
  perform pg_temp.igual('una clave temporal no vale', r ->> 'ok', 'false');
  r := pg_temp.como('e2', format('select public.lab_contrato_indefinido(%L, %L, %L, %L)', pg_temp.i('201'), h + 10, d, '289'));
  perform pg_temp.igual('parcial sobre completa: avisa', (r ->> 'ok') || ' ' || jsonb_array_length(r -> 'avisos'), 'true 1');
  perform pg_temp.como('e2', format('select public.lab_decision_deshacer(%L)', r ->> 'cambio_id'));
  perform pg_temp.igual('deshecho: como estaba', pg_temp.foto(2), f0);
  r := pg_temp.como('e2', format('select public.lab_contrato_indefinido(%L, %L, %L, %L)', pg_temp.i('201'), h + 10, d, '189'));
  perform pg_temp.igual('indefinido', (r ->> 'ok') || ' ' || jsonb_array_length(r -> 'avisos'), 'true 0');
  perform pg_temp.igual('contrato', (select concat_ws(' ', clave, clave_anterior, clave_desde, coalesce(fecha_fin_prevista::text, 'sin fin'), antiguedad_reconocida) from public.lab_contrato where id = pg_temp.i('201')),
                        concat_ws(' ', '189', '402', d, 'sin fin', h - 70));
  perform pg_temp.igual('dos condiciones, sin solaparse',
    (select string_agg(concat_ws(' ', vigente_desde, coalesce(vigente_hasta::text, '-'), categoria, grupo_cotizacion), ' | ' order by vigente_desde) from public.lab_contrato_condicion where contrato_id = pg_temp.i('201')),
    concat_ws(' ', h - 70, d - 1, 'Categoría inventada', '8') || ' | ' || concat_ws(' ', d, '-', 'Categoría inventada', '8'));
  -- El cálculo de un mes de antes lleva la clave de entonces; el de después, la nueva.
  m := (date_trunc('month', d) - interval '1 month')::date;
  select p.entrada -> 'contrato' into j from public._nom_personas(pg_temp.i('a0'), pg_temp.i('c1'), extract(year from m)::int, extract(month from m)::int, array[pg_temp.i('12')]) p where p.contrato_id = pg_temp.i('201');
  perform pg_temp.igual('mes anterior: clave de entonces', concat_ws(' ', j ->> 'clave', coalesce(j ->> 'clave_desde', '-')), '402 -');
  m := (date_trunc('month', d) + interval '1 month')::date;
  select p.entrada -> 'contrato' into j from public._nom_personas(pg_temp.i('a0'), pg_temp.i('c1'), extract(year from m)::int, extract(month from m)::int, array[pg_temp.i('12')]) p where p.contrato_id = pg_temp.i('201');
  perform pg_temp.igual('mes siguiente: la nueva', concat_ws(' ', j ->> 'clave', coalesce(j ->> 'clave_desde', '-')), '189 -');
  select p.entrada -> 'contrato' into j from public._nom_personas(pg_temp.i('a0'), pg_temp.i('c1'), extract(year from d)::int, extract(month from d)::int, array[pg_temp.i('12')]) p where p.contrato_id = pg_temp.i('201');
  perform pg_temp.igual('el mes del cambio dice desde cuándo, si fue a mitad', coalesce(j ->> 'clave_desde', '-'), case when extract(day from d) > 1 then d::text else '-' end);
end $$;

-- ── Dar de baja ──
do $$
declare r jsonb; h date := pg_temp.hoy(); f3 text := pg_temp.foto(3); f4 text := pg_temp.foto(4);
begin
  r := pg_temp.como('e2', format('select public.lab_contrato_decidir_datos(%L)', pg_temp.i('301')));
  perform pg_temp.igual('vacaciones que constan', concat_ws(' ', r #>> '{vacaciones,consta}', (r #>> '{vacaciones,disfrutadas}')::numeric::int), 'true 1');
  perform pg_temp.igual('plazo de la Seguridad Social', r ->> 'plazo_ss_dias', '6');
  r := pg_temp.como('e2', format('select public.lab_contrato_baja(%L, %L, %L, %L)', pg_temp.i('301'), h - 3, h - 61, 'fin_contrato'));
  perform pg_temp.igual('antes del alta no', r ->> 'ok', 'false');
  r := pg_temp.como('e2', format('select public.lab_contrato_baja(%L, %L, %L, %L)', pg_temp.i('301'), h - 3, h - 3, 'no_supera_prueba'));
  perform pg_temp.igual('baja pasada', (select concat_ws(' ', active, end_date, termination_type, termination_reason) from public.employees where id = pg_temp.i('13')),
                        concat_ws(' ', false, h - 3, 'otro', 'No supera la prueba'));
  perform pg_temp.igual('contrato cerrado', (select concat_ws(' ', fecha_baja, motivo_baja) from public.lab_contrato where id = pg_temp.i('301')), concat_ws(' ', h - 3, 'No supera la prueba'));
  perform pg_temp.falla('e2', format('select public.lab_contrato_baja(%L, %L, %L, %L)', pg_temp.i('301'), h - 3, h - 3, 'despido'), 'VENCIMIENTO_CAMBIADO');
  perform pg_temp.como('e2', format('select public.lab_decision_deshacer(%L)', r ->> 'cambio_id'));
  perform pg_temp.igual('baja deshecha: como estaba', pg_temp.foto(3), f3);
  r := pg_temp.como('e1', format('select public.lab_contrato_baja(%L, %L, %L, %L)', pg_temp.i('401'), h + 30, h + 30, 'fin_contrato'));
  perform pg_temp.igual('baja futura: sigue de alta hasta ese día', (select concat_ws(' ', active, end_date) from public.employees where id = pg_temp.i('14')), concat_ws(' ', true, h + 30));
  perform pg_temp.igual('la tarea diaria aún no la toca', public.lab_bajas_al_dia()::text, '0');
  perform pg_temp.igual('ya no sale en vencimientos', (select count(*)::text from jsonb_array_elements(pg_temp.como('e1', 'select public.lab_vencimientos()') -> 'filas') f where f ->> 'employee_id' = pg_temp.i('14')::text), '0');
  -- Como si hubiera llegado el día
  update public.employees set end_date = h - 1 where id = pg_temp.i('14');
  update public.lab_cambio set despues = despues || jsonb_build_object('fecha_baja', h - 1, 'ficha_fin', h - 1) where id = (r ->> 'cambio_id')::uuid;
  update public.lab_contrato set fecha_baja = h - 1 where id = pg_temp.i('401');
  perform pg_temp.igual('la tarea diaria la apaga', public.lab_bajas_al_dia()::text, '1');
  r := pg_temp.como('e1', format('select public.lab_contrato_baja(%L, %L, %L, %L)', pg_temp.i('501'), h + 5, h + 5, 'fin_contrato'));
  perform pg_temp.igual('con otro contrato, la ficha sigue', concat_ws(' ', r ->> 'ficha_cerrada', (select concat_ws(' ', active, coalesce(end_date::text, '-')) from public.employees where id = pg_temp.i('15'))), 'false t -');
  perform pg_temp.igual('ni accesos nuevos ni cuotas tocadas', concat_ws(' ', (select count(*) from public.user_profiles), (select count(*) from public.conta_linea)), (select concat_ws(' ', perfiles, lineas) from antes));
end $$;

-- ── Lo que encontró la revisión ──
do $$
declare r jsonb; r2 jsonb; h date := pg_temp.hoy(); v uuid;
begin
  perform pg_temp.persona(7, 'c1', '402', h - 60, h + 10);
  perform pg_temp.persona(8, 'c1', '402', h - 60, h - 2);
  perform pg_temp.persona(9, 'c1', '402', h - 60, h + 30);
  perform pg_temp.persona(9, 'c1', '402', h - 30, h + 40, '2');
  -- Una traída de Cegid con lo de antes no pisa lo decidido
  perform pg_temp.como('e2', format('select public.lab_contrato_indefinido(%L, %L, %L, %L)', pg_temp.i('701'), h + 10, h + 11, '189'));
  update public.lab_contrato set clave = '402', fecha_fin_prevista = h + 10 where id = pg_temp.i('701');
  perform pg_temp.igual('indefinido: Cegid no lo devuelve a temporal', (select concat_ws(' ', clave, coalesce(fecha_fin_prevista::text, 'sin fin')) from public.lab_contrato where id = pg_temp.i('701')), '189 sin fin');
  r := pg_temp.como('e2', format('select public.lab_contrato_prorrogar(%L, %L, %L)', pg_temp.i('801'), h - 2, h + 50));
  update public.lab_contrato set fecha_fin_prevista = h - 2, fecha_baja = h - 2 where id = pg_temp.i('801');
  perform pg_temp.igual('prorrogado: Cegid no lo cierra', (select concat_ws(' ', fecha_fin_prevista, coalesce(fecha_baja::text, 'abierto')) from public.lab_contrato where id = pg_temp.i('801')), concat_ws(' ', h + 50, 'abierto'));
  update public.lab_contrato set fecha_fin_prevista = h + 90 where id = pg_temp.i('801');
  perform pg_temp.igual('un fin más nuevo de Cegid sí entra', (select fecha_fin_prevista::text from public.lab_contrato where id = pg_temp.i('801')), (h + 90)::text);
  -- Baja antes de la transformación
  r := pg_temp.como('e2', format('select public.lab_contrato_baja(%L, null, %L, %L)', pg_temp.i('701'), h + 5, 'despido'));
  perform pg_temp.igual('baja antes de pasar a indefinido: no', r ->> 'ok', 'false');
  -- Dos contratos: la ficha se va con la última fecha
  perform pg_temp.como('e2', format('select public.lab_contrato_baja(%L, %L, %L, %L)', pg_temp.i('901'), h + 30, h + 5, 'fin_contrato'));
  r := pg_temp.como('e2', format('select public.lab_contrato_baja(%L, %L, %L, %L)', pg_temp.i('902'), h + 40, h - 1, 'fin_contrato'));
  perform pg_temp.igual('manda la baja más tardía', (select concat_ws(' ', active, end_date) from public.employees where id = pg_temp.i('19')), concat_ws(' ', true, h + 5));
  -- Deshacer dos seguidas
  perform pg_temp.como('e2', format('select public.lab_decision_deshacer(%L)', r ->> 'cambio_id'));
  r2 := pg_temp.como('e2', format('select public.lab_decision_deshacer(%L)', (select id from public.lab_cambio where registro_id = pg_temp.i('901') and campo = 'baja')));
  perform pg_temp.igual('tras deshacer una, la anterior también se deshace', r2 ->> 'ok', 'true');
  -- Ficha ya de baja: no se enciende
  update public.employees set active = false, end_date = h - 10 where id = pg_temp.i('19');
  perform pg_temp.como('e2', format('select public.lab_contrato_baja(%L, %L, %L, %L)', pg_temp.i('901'), h + 30, h + 3, 'fin_contrato'));
  perform pg_temp.como('e2', format('select public.lab_contrato_baja(%L, %L, %L, %L)', pg_temp.i('902'), h + 40, h + 3, 'fin_contrato'));
  perform pg_temp.igual('una ficha de baja no se vuelve a encender', (select concat_ws(' ', active, end_date) from public.employees where id = pg_temp.i('19')), concat_ws(' ', false, h - 10));
  -- La tarea diaria no apaga a quien tiene otro contrato
  update public.employees set active = true, end_date = h - 1 where id = pg_temp.i('19');
  update public.lab_cambio set despues = despues || jsonb_build_object('ficha_fin', h - 1) where employee_id = pg_temp.i('19') and campo = 'baja';
  update public.lab_contrato set fecha_baja = null where id = pg_temp.i('902');
  perform pg_temp.igual('con otro contrato abierto no se apaga', public.lab_bajas_al_dia()::text, '0');
  update public.company set is_active = false where id = pg_temp.i('c1');
  perform pg_temp.falla('e1', format('select public.lab_contrato_baja(%L, %L, %L, %L)', pg_temp.i('902'), h + 40, h, 'otro'), 'EMPRESA_INACTIVA');
  update public.company set is_active = true where id = pg_temp.i('c1');
end $$;

\i supabase/vuelta-atras/20261227T1800_dodgvl_lab9b_decidir.down.sql
select (to_regprocedure('public.lab_contrato_baja(uuid,date,date,text,text)') is null and position('clave_desde' in pg_get_functiondef(to_regprocedure('public._nom_personas(uuid,uuid,integer,integer,uuid[])'))) = 0) as quitado \gset
\if :quitado
\echo ok · vuelta atrás: fuera lo nuevo
\else
\echo FALLA: la vuelta atrás no quitó todo
select 1/0;
\endif
rollback;

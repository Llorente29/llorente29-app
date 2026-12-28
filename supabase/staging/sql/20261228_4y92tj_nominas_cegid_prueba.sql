-- supabase/staging/sql/20261228_4y92tj_nominas_cegid_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261228T1300 (LAB3g · las nóminas anteriores leídas de la conexión con el laboral de Cegid) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio.
-- Despacho A0, empresas C1 y C2: e1 administrador, e2 Laboral de la C1, e6 sin permiso de Laboral. Despacho B0: e3.
-- sin usuario: entra como cada persona con set_config('role', 'authenticated') dentro de pg_temp.como.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA LAB3g: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- Ponerla, quitarla y ponerla dos veces: quitada, las funciones quedan como estaban.
select to_regclass('public.lab_nomina_cegid') is not null as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261228T1300_4y92tj_nominas_anteriores_cegid.down.sql
\endif
create temp table funciones_antes on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace;
\i supabase/migrations/20261228T1300_4y92tj_nominas_anteriores_cegid.sql
\i supabase/vuelta-atras/20261228T1300_4y92tj_nominas_anteriores_cegid.down.sql
do $$ begin
  if exists ((select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace except select f, h from funciones_antes)
             union all (select f, h from funciones_antes except select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace)) then
    raise exception 'LAB3g: la vuelta atrás no lo deja como estaba';
  end if;
end $$;
\i supabase/migrations/20261228T1300_4y92tj_nominas_anteriores_cegid.sql
\i supabase/migrations/20261228T1300_4y92tj_nominas_anteriores_cegid.sql

create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('3d3d0000-0000-4000-8000-0000000000' || n)::uuid $$;
create function pg_temp.como(p_user text, p_sql text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.i(p_user), 'role', 'authenticated')::text, true);
  set local role authenticated;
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
  if a is distinct from b then raise exception 'PRUEBA LAB3g · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba LAB3g', 'prueba-lab3g', 'sumied'), (pg_temp.i('b0'), 'Otro Despacho de Prueba LAB3g', 'prueba-lab3g-b', 'sumied');
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111', true), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222', true),
  (pg_temp.i('c3'), pg_temp.i('a0'), 'Empresa Sin Gente Inventada, S.L.', 'B00000333', true);
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-lab3g.example' from unnest(array['e1','e2','e3','e6']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A'), (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Laboral c1'),
  (pg_temp.i('e3'), pg_temp.i('b0'), 'admin', true, 'Admin B'), (pg_temp.i('e6'), pg_temp.i('a0'), 'worker', true, 'Sin permiso');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'laboral', '{"personal": 3}', false, array[pg_temp.i('c1')]),
  (pg_temp.i('a0'), pg_temp.i('e6'), 'laboral', '{"personal": 1}', false, array[pg_temp.i('c1')]);
insert into public.lab_permiso (account_id, user_id) values (pg_temp.i('a0'), pg_temp.i('e2'));
insert into public.employees (id, account_id, company_id, name, dni) values
  (pg_temp.i('11'), pg_temp.i('a0'), pg_temp.i('c1'), 'Persona Inventada Uno', '00000007F'), (pg_temp.i('12'), pg_temp.i('a0'), pg_temp.i('c2'), 'Persona Inventada Dos', '00000012N'),
  (pg_temp.i('13'), pg_temp.i('a0'), pg_temp.i('c1'), 'Persona Inventada Tres', '00000013J');
insert into public.lab_persona (employee_id, account_id, company_id, codigo_cegid) values (pg_temp.i('13'), pg_temp.i('a0'), pg_temp.i('c1'), '9')
  on conflict (employee_id) do update set codigo_cegid = '9';
insert into public.conta_despacho_empresa (account_id, codigo, company_id) values
  (pg_temp.i('a0'), '9001', pg_temp.i('c1')), (pg_temp.i('a0'), '9002', pg_temp.i('c2')), (pg_temp.i('a0'), '9003', pg_temp.i('c3'));

-- ── La cola ──
select pg_temp.igual('apagado, no hay cola', (select count(*)::text from public._lab_nominas_cegid_cola() where account_id = pg_temp.i('a0')), '0');
insert into public.lab_nomina_cegid_ajuste (account_id, encendida, desde, hasta) values (pg_temp.i('a0'), true, '00:00', '00:00:01');
select pg_temp.igual('encendido sin la conexión puesta, tampoco', (select count(*)::text from public._lab_nominas_cegid_cola(true) where account_id = pg_temp.i('a0')), '0');
insert into public.account_connector (account_id, connector_id, scope) select pg_temp.i('a0'), c.id, 'account' from public.connector c where c.code = 'erp10_laboral';
select pg_temp.igual('fuera de sus horas, no', (select count(*)::text from public._lab_nominas_cegid_cola() where account_id = pg_temp.i('a0') and (now() at time zone 'Europe/Madrid')::time > '00:00:01'), '0');
select pg_temp.igual('a cualquier hora, las que tienen gente', (select string_agg(codigo, ',' order by codigo) from public._lab_nominas_cegid_cola(true) where account_id = pg_temp.i('a0')), '9001,9002');
create temp table turno on commit drop as select public._lab_nominas_cegid_tomar(true) as t;
select pg_temp.igual('coge una y le toca mirar los meses', (select t ->> 'indice' from turno), 'true');
select pg_temp.igual('mientras se lee una, no se coge otra', (public._lab_nominas_cegid_tomar(true))::text, null);
select pg_temp.igual('el intento queda apuntado aunque la vuelta muera', (select intentos || ' ' || fallo from public.lab_nomina_cegid_empresa where reservada_en is not null and account_id = pg_temp.i('a0')), '1 La lectura no llegó a acabar.');
update public.lab_nomina_cegid_empresa set reservada_en = now() - interval '5 minutes' where account_id = pg_temp.i('a0');
select pg_temp.igual('y entonces pasa la otra', (select count(*)::text from public._lab_nominas_cegid_cola(true) where account_id = pg_temp.i('a0') and company_id <> (select (t ->> 'company_id')::uuid from turno)), '1');
select public._lab_nominas_cegid_soltar((select (t ->> 'company_id')::uuid from turno), 'Cegid no ha contestado.');
select pg_temp.igual('la que falla espera', (select count(*)::text from public._lab_nominas_cegid_cola(true) where company_id = (select (t ->> 'company_id')::uuid from turno)), '0');
insert into public.lab_nomina_cegid_empresa (company_id, account_id) values (pg_temp.i('c1'), pg_temp.i('a0')), (pg_temp.i('c2'), pg_temp.i('a0')) on conflict (company_id) do update set fallo = null, fallo_en = null, intentos = 0;

-- ── Un mes: dos recibos de una persona, uno por el código (Cegid no da su NIF) y uno de quien no está en Sumied ──
select pg_temp.igual('meses por leer', public._lab_nominas_cegid_indice(pg_temp.i('c1'), 3, '[{"anio":2026,"mes":5,"nominas":4},{"anio":2026,"mes":4,"nominas":1}]')::text, '2');
create function pg_temp.n(t int, k int, r int, nif text, dev numeric, ss numeric, base numeric, irpf numeric, liq numeric, l boolean default false) returns jsonb language sql as $$
  select jsonb_build_object('trabajador', t, 'contrato', k, 'recibo', r, 'liquidacion', l, 'nif', nif, 'desde', '2026-05-01', 'hasta', '2026-05-31', 'devengado', dev, 'deducciones', dev - liq, 'liquido', liq,
    'ss_empresa', 300, 'ss_trabajador', ss, 'base_irpf', base, 'pct_irpf', 10, 'irpf', irpf) $$;
do $$ begin
  begin perform public._lab_nominas_cegid_guardar(pg_temp.i('c1'), 2026, 5, jsonb_build_array(pg_temp.n(7, 1, 1, '00000007F', 1000, 60, 1000, 100, 840))); exception when others then raise notice 'ok · un mes a medias: %', sqlerrm; return; end;
  raise exception 'FALLA: guardó un mes a medias';
end $$;
select pg_temp.igual('mayo', (public._lab_nominas_cegid_guardar(pg_temp.i('c1'), 2026, 5, jsonb_build_array(
    pg_temp.n(7, 1, 1, '00000007F', 1000, 60, 1000, 100, 840), pg_temp.n(7, 1, 2, '00000007F', 200, 0, 200, 20, 175, true), pg_temp.n(8, 1, 1, '00000099X', 900, 50, 900, 90, 760),
    pg_temp.n(9, 1, 1, null, 1100, 66, 1100, 110, 924))) - 'borrar')::text, '{"leidas": 4, "sin_nif": 0, "guardadas": 3, "sin_persona": 1}');
select pg_temp.igual('abril', (public._lab_nominas_cegid_guardar(pg_temp.i('c1'), 2026, 4, jsonb_build_array(pg_temp.n(7, 1, 1, '00000007F', 1000, 60, 1000, 100, 840))) ->> 'guardadas'), '1');
select pg_temp.igual('quien solo casa por su código', (select nif from public.lab_nomina_cegid where trabajador = 9), '00000013J');
-- El mismo código en la otra empresa es otra persona.
select public._lab_nominas_cegid_indice(pg_temp.i('c2'), 1, '[{"anio":2026,"mes":5,"nominas":1}]');
select public._lab_nominas_cegid_guardar(pg_temp.i('c2'), 2026, 5, jsonb_build_array(pg_temp.n(7, 1, 1, '00000012N', 3000, 190, 3000, 600, 2210)));

create function pg_temp.ficha(u text, e text) returns jsonb language sql as $$ select pg_temp.como(u, format('select public.lab_ficha_nominas(%L)', pg_temp.i(e))) -> 'nominas' $$;
select pg_temp.igual('la ficha: sus tres recibos', (select string_agg(concat_ws('/', x ->> 'mes', x ->> 'recibo', x ->> 'dias', (x ->> 'liquido')::numeric::int, (x ->> 'otros')::numeric::int, (x ->> 'coste')::numeric::int, x ->> 'pdf'), ' ')
  from jsonb_array_elements(pg_temp.ficha('e2', '11')) x), '4/1/31/840/0/1300/false 5/1/31/840/0/1300/false 5/2/31/175/5/500/false');
select pg_temp.igual('su última nómina, en la ficha', pg_temp.como('e2', format('select public.lab_ficha(%L)', pg_temp.i('11'))) #>> '{irpf,nomina_cegid,periodo}', '05/2026');

-- ── Lo cobrado en el año, para la retención ──
create function pg_temp.anio() returns text language sql as $$
  select string_agg(concat_ws('/', m ->> 'mes', m ->> 'de', (m ->> 'base')::numeric::int, (m ->> 'ss')::numeric::int, (m ->> 'retenido')::numeric::int), ' ' order by (m ->> 'mes')::int)
    from public._nom_anio(pg_temp.i('a0'), pg_temp.i('c1'), 2026, 12, array[pg_temp.i('11')]) z, jsonb_array_elements(z.anio -> 'meses') m $$;
select pg_temp.igual('el año, con la conexión', pg_temp.anio(), '4/cegid/1000/60/100 5/cegid/1200/60/120');

-- ── Un mes que está en un paquete y en la conexión sale de un solo sitio: el último leído ──
insert into public.lab_import_lote (id, account_id, company_id, fichero_nombre, fichero_huella, estado, subido_at, resumen) values
  (pg_temp.i('71'), pg_temp.i('a0'), pg_temp.i('c1'), 'viejo.xlsx', 'h1', 'leido', now() - interval '2 days', '{"volcado": {}}');
insert into public.lab_import_fila (lote_id, account_id, hoja, fila_n, datos, huella)
select pg_temp.i('71'), pg_temp.i('a0'), 'nominas', m, jsonb_build_object('trabajador', 7, 'nif', '00000007F', 'anio', 2026, 'mes', m, 'recibo', 1, 'Devengado', 555, 'Líquido', 500, 'Base I.R.P.F.', 555, 'S.S.Trab.', 5, 'Retención', 50), 'f' || m
  from generate_series(3, 5) m;
select pg_temp.igual('el paquete es más viejo: solo pone marzo', pg_temp.anio(), '3/cegid/555/5/50 4/cegid/1000/60/100 5/cegid/1200/60/120');
select pg_temp.igual('y la ficha, igual', (select string_agg(x ->> 'mes', ',') from jsonb_array_elements(pg_temp.ficha('e2', '11')) x), '3,4,5,5');
update public.lab_import_lote set subido_at = now() + interval '1 day' where id = pg_temp.i('71');
select pg_temp.igual('el paquete es más nuevo: manda él, sin sumar', pg_temp.anio(), '3/cegid/555/5/50 4/cegid/555/5/50 5/cegid/555/5/50');
select pg_temp.igual('y la ficha, igual que él', (select string_agg(x ->> 'mes', ',') from jsonb_array_elements(pg_temp.ficha('e2', '11')) x), '3,4,5');
delete from public.lab_import_lote where id = pg_temp.i('71');

-- ── El PDF ──
select pg_temp.igual('faltan los de tres (dos recibos, un PDF)', jsonb_array_length(public._lab_nominas_cegid_falta(pg_temp.i('c1')) -> 'pdf')::text, '3');
select public._lab_nominas_cegid_pdf(pg_temp.i('c1'), 2026, 5, 7, 1, null, null, 'Cegid no ha contestado.');
select pg_temp.igual('un fallo no lo da por hecho', (select count(*)::text from public.lab_nomina_cegid where company_id = pg_temp.i('c1') and pdf_en is not null), '0');
select public._lab_nominas_cegid_pdf(pg_temp.i('c1'), 2026, 5, 7, 1, 'a/c/2026/05/7-1.pdf', 1234, null);
select public._lab_nominas_cegid_pdf(pg_temp.i('c2'), 2026, 5, 7, 1, 'a/c2/2026/05/7-1.pdf', 1234, null);
select pg_temp.igual('los dos recibos de mayo lo tienen', (select count(*)::text from jsonb_array_elements(pg_temp.ficha('e2', '11')) x where (x ->> 'pdf')::boolean), '2');
create function pg_temp.pdf(e text, c text) returns text language sql as $$
  select format('select public.lab_nomina_cegid_pdf(%L, %L)', pg_temp.i(e), (select id from public.lab_nomina_cegid where company_id = pg_temp.i(c) and mes = 5 and trabajador = 7 and recibo = 1)) $$;
select pg_temp.igual('quien lleva Laboral de esa empresa lo abre', pg_temp.como('e2', pg_temp.pdf('11', 'c1')) ->> 'ruta', 'a/c/2026/05/7-1.pdf');
select pg_temp.falla('e2', pg_temp.pdf('11', 'c2'), 'NO_HAY_PDF');      -- la nómina de otra persona, con el nombre de una que sí ve
select pg_temp.falla('e2', pg_temp.pdf('12', 'c2'), 'NO_AUTORIZADO');   -- otra empresa
select pg_temp.falla('e6', pg_temp.pdf('11', 'c1'), 'NO_AUTORIZADO');   -- sin permiso de Laboral
select pg_temp.falla('e3', pg_temp.pdf('11', 'c1'), 'NO_AUTORIZADO');   -- otro despacho
select pg_temp.falla('e6', format('select public.lab_ficha_nominas(%L)', pg_temp.i('11')), 'NO_AUTORIZADO');
select pg_temp.falla('e1', 'select to_jsonb(count(*)) from public.lab_nomina_cegid', 'permission denied');
select pg_temp.falla('e1', 'select to_jsonb(count(*)) from public.lab_nomina_cegid_mes', 'permission denied');
select pg_temp.falla('e1', format('select public._lab_nominas_cegid_guardar(%L, 2026, 5, ''[]'')', pg_temp.i('c1')), 'permission denied');
select pg_temp.falla('e1', format('select to_jsonb(x) from public._lab_nominas_cegid_filas(%L) x', pg_temp.i('c1')), 'permission denied');

-- ── Lo que Cegid no da no cuenta como cero, y lo exento no tapa a un paquete que lo dice ──
update public.lab_nomina_cegid set irpf = null where company_id = pg_temp.i('c1') and mes = 4;
select pg_temp.igual('sin lo retenido, ese mes falta', pg_temp.anio(), '5/cegid/1200/60/120');
select pg_temp.igual('y en la ficha va sin valor', (select concat_ws('/', coalesce(x ->> 'irpf', '-'), coalesce(x ->> 'otros', '-')) from jsonb_array_elements(pg_temp.ficha('e2', '11')) x where x ->> 'mes' = '4'), '-/-');
update public.lab_nomina_cegid set irpf = 100 where company_id = pg_temp.i('c1') and mes = 4;
update public.lab_nomina_cegid set base_irpf = 0, irpf = 0 where company_id = pg_temp.i('c1') and mes = 5 and recibo = 2;
select pg_temp.igual('un recibo sin base: no se adivina si es exento, el mes falta', pg_temp.anio(), '4/cegid/1000/60/100');
insert into public.lab_import_lote (id, account_id, company_id, fichero_nombre, fichero_huella, estado, subido_at, resumen) values (pg_temp.i('72'), pg_temp.i('a0'), pg_temp.i('c1'), 'exento.xlsx', 'h2', 'leido', now() - interval '2 days', '{"volcado": {}}');
insert into public.lab_import_fila (lote_id, account_id, hoja, fila_n, datos, huella)
select pg_temp.i('72'), pg_temp.i('a0'), 'nominas', r, jsonb_build_object('trabajador', 7, 'nif', '00000007F', 'anio', 2026, 'mes', 5, 'recibo', r, 'Devengado', 1000, 'Exento', (r - 1) * 1000, 'Base I.R.P.F.', (2 - r) * 1000, 'S.S.Trab.', 0, 'Retención', (2 - r) * 100), 'e' || r
  from generate_series(1, 2) r;
select pg_temp.igual('si un paquete lo dice, vale el paquete aunque sea más viejo', pg_temp.anio(), '4/cegid/1000/60/100 5/cegid/1000/0/100');
update public.lab_nomina_cegid set base_irpf = 200, irpf = 20 where company_id = pg_temp.i('c1') and mes = 5 and recibo = 2;
delete from public.lab_import_lote where id = pg_temp.i('72');

-- ── Volver a leer un mes ──
update public.lab_nomina_cegid_mes set en_cegid = 2 where company_id = pg_temp.i('c1') and mes = 5;
select pg_temp.igual('igual: el PDF se queda', (public._lab_nominas_cegid_guardar(pg_temp.i('c1'), 2026, 5, jsonb_build_array(
    pg_temp.n(7, 1, 1, '00000007F', 1000, 60, 1000, 100, 840), pg_temp.n(7, 1, 2, '00000007F', 200, 0, 200, 20, 175, true))) ->> 'borrar'), '[]');
select pg_temp.igual('y siguen los dos', (select count(*)::text from public.lab_nomina_cegid where company_id = pg_temp.i('c1') and mes = 5 and pdf_en is not null), '2');
update public.lab_nomina_cegid_mes set en_cegid = 1 where company_id = pg_temp.i('c1') and mes = 5;
select pg_temp.igual('cambia un importe y se va un recibo: su PDF se vuelve a pedir', (public._lab_nominas_cegid_guardar(pg_temp.i('c1'), 2026, 5, jsonb_build_array(
    pg_temp.n(7, 1, 1, '00000007F', 1010, 60, 1010, 100, 850))) ->> 'borrar'), '["a/c/2026/05/7-1.pdf"]');
select pg_temp.igual('queda uno, sin PDF', (select string_agg(concat_ws('/', recibo, devengado::int, (pdf_en is not null)::text, pdf_intentos), ' ') from public.lab_nomina_cegid where company_id = pg_temp.i('c1') and mes = 5), '1/1010/false/0');
select pg_temp.igual('el índice no repite lo ya leído, solo lo que ha cambiado', public._lab_nominas_cegid_indice(pg_temp.i('c1'), 3, '[{"anio":2026,"mes":5,"nominas":9},{"anio":2026,"mes":4,"nominas":1}]')::text, '1');
select pg_temp.igual('un mes que hoy no sale en la lista no se toca', public._lab_nominas_cegid_indice(pg_temp.i('c1'), 3, '[{"anio":2026,"mes":5,"nominas":9}]')::text, '1');
update public.lab_nomina_cegid_mes set no_esta_desde = current_date - 7 where company_id = pg_temp.i('c1') and mes = 4;
select pg_temp.igual('si otro día tampoco sale, se vuelve a leer', public._lab_nominas_cegid_indice(pg_temp.i('c1'), 3, '[{"anio":2026,"mes":5,"nominas":9}]')::text, '2');
do $$ begin
  begin perform public._lab_nominas_cegid_indice(pg_temp.i('c1'), 3, '[]'); exception when others then raise notice 'ok · lista vacía: %', sqlerrm; return; end;
  raise exception 'FALLA: una lista vacía dio por borradas las nóminas';
end $$;
-- Un mes con alguien que no estaba: solo se vuelve a leer si ha entrado o cambiado alguien.
update public.lab_nomina_cegid_mes set pendiente = false, en_cegid = 9, sin_persona = 1, leido_en = now() + interval '1 minute' where company_id = pg_temp.i('c1') and mes = 5;
select pg_temp.igual('sin nadie nuevo, no', (public._lab_nominas_cegid_indice(pg_temp.i('c1'), 3, '[{"anio":2026,"mes":5,"nominas":9}]') * 0 + (select count(*) from public.lab_nomina_cegid_mes where company_id = pg_temp.i('c1') and mes = 5 and pendiente))::text, '0');
update public.lab_nomina_cegid_mes set leido_en = now() - interval '1 minute' where company_id = pg_temp.i('c1') and mes = 5;
select public._lab_nominas_cegid_indice(pg_temp.i('c1'), 3, '[{"anio":2026,"mes":5,"nominas":9}]');
select pg_temp.igual('con alguien nuevo, sí', (select pendiente::text from public.lab_nomina_cegid_mes where company_id = pg_temp.i('c1') and mes = 5), 'true');

-- ── Los PDF: primero los que no se han intentado ──
update public.lab_nomina_cegid set pdf_en = null, pdf_intentos = case when mes = 5 then 2 else 0 end where company_id = pg_temp.i('c1');
select pg_temp.igual('el que ya ha fallado va detrás', public._lab_nominas_cegid_falta(pg_temp.i('c1')) -> 'pdf' -> 0 ->> 'mes', '4');

do $$ begin
  begin perform public._lab_nominas_cegid_guardar(pg_temp.i('c1'), 1999, 1, '[]'); exception when others then raise notice 'ok · un mes que no está en la cola: %', sqlerrm; return; end;
  raise exception 'FALLA: guardó un mes que no estaba en la cola';
end $$;
-- Con nóminas guardadas, la vuelta atrás repone las funciones y deja las tablas.
\i supabase/vuelta-atras/20261228T1300_4y92tj_nominas_anteriores_cegid.down.sql
select pg_temp.igual('las nóminas se quedan', (select (count(*) > 0)::text from public.lab_nomina_cegid), 'true');
select pg_temp.igual('y la ficha ya no las lee', jsonb_array_length(pg_temp.ficha('e2', '11'))::text, '0');
\echo PRUEBA LAB3g: todo bien
rollback;

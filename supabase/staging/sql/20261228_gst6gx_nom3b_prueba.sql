-- supabase/staging/sql/20261228_gst6gx_nom3b_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261228T1100 (NOM3b · lo cobrado en el año y el modelo 145, para la retención de la nómina) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio.
-- Despacho A0, empresa C1: e1 administrador. Despacho B0, empresa C3: e6.
-- sin usuario: entra como cada persona con set_config('role', 'authenticated') dentro de pg_temp.como.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA NOM3b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- Ponerla, quitarla y ponerla dos veces: quitada, las funciones quedan como estaban.
select to_regprocedure('public._nom_anio(uuid,uuid,integer,integer,uuid[])') is not null as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261228T1100_gst6gx_nom3b_retencion_en_la_nomina.down.sql
\endif
create temp table funciones_antes on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace;
\i supabase/migrations/20261228T1100_gst6gx_nom3b_retencion_en_la_nomina.sql
\i supabase/vuelta-atras/20261228T1100_gst6gx_nom3b_retencion_en_la_nomina.down.sql
do $$ begin
  if exists ((select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace except select f, h from funciones_antes)
             union all (select f, h from funciones_antes except select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace)) then
    raise exception 'NOM3b: la vuelta atrás no lo deja como estaba';
  end if;
end $$;
\i supabase/migrations/20261228T1100_gst6gx_nom3b_retencion_en_la_nomina.sql
\i supabase/migrations/20261228T1100_gst6gx_nom3b_retencion_en_la_nomina.sql

create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('3b3b0000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba NOM3b', 'prueba-nom3b', 'sumied'), (pg_temp.i('b0'), 'Otro Despacho de Prueba NOM3b', 'prueba-nom3b-b', 'sumied');
insert into public.company (id, account_id, legal_name, tax_id, is_active, fiscal_city, fiscal_postal_code) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa Inventada Uno, S.L.', 'B00000111', true, 'Madrid', '28001'), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa Inventada Dos, S.L.', 'B00000222', true, 'Madrid', '28001'),
  (pg_temp.i('c3'), pg_temp.i('b0'), 'Empresa Inventada Tres, S.L.', 'B00000333', true, 'Madrid', '28001');
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-nom3b.example' from unnest(array['e1','e6']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A'), (pg_temp.i('e6'), pg_temp.i('b0'), 'admin', true, 'Admin B');

-- p1, todo el año, con sus meses en Cegid · p2, contrato desde el 16/03 y le falta abril · p3, entra en mayo · p4, contrato hasta el 31/01 y otro desde el 10/03 · p5, sin DNI · p9, de B0 y con el mismo DNI que p1
insert into public.employees (id, account_id, company_id, name, active, start_date, birth_date, dni)
select pg_temp.i(n), pg_temp.i(a), pg_temp.i(c), 'Persona Inventada ' || n, true, d, '1990-01-01', nif from (values
  ('01', 'a0', 'c1', date '2024-01-01', 'INVENTADO1'), ('02', 'a0', 'c1', '2026-03-16', 'INVENTADO2'), ('03', 'a0', 'c1', '2026-05-01', 'INVENTADO3'), ('04', 'a0', 'c1', '2025-01-01', 'INVENTADO4'),
  ('05', 'a0', 'c1', '2024-01-01', null), ('09', 'b0', 'c3', '2024-01-01', 'INVENTADO1')) t(n, a, c, d, nif);
insert into public.lab_persona (employee_id, account_id, irpf_cegid_pct) select e.id, e.account_id, 12.5 from public.employees e where e.account_id in (pg_temp.i('a0'), pg_temp.i('b0'));
insert into public.lab_contrato (id, account_id, employee_id, numero, clave, fecha_alta, fecha_baja, origen)
select pg_temp.i(k), pg_temp.i(a), pg_temp.i(n), num, '100', d, h, 'sumied' from (values
  ('11', 'a0', '01', '1', date '2024-01-01', null::date), ('12', 'a0', '02', '1', '2026-03-16', null), ('13', 'a0', '03', '1', '2026-05-01', null), ('14', 'a0', '04', '1', '2025-01-01', '2026-01-31'),
  ('24', 'a0', '04', '2', '2026-03-10', null), ('15', 'a0', '05', '1', '2024-01-01', null), ('19', 'b0', '09', '1', '2024-01-01', null)) t(k, a, n, num, d, h);
insert into public.lab_contrato_condicion (account_id, contrato_id, vigente_desde, grupo_cotizacion, jornada, pagas_anuales, pagas_prorrateadas, cuenta_cotizacion)
select k.account_id, k.id, k.fecha_alta, '5', 'completa', 14, true, '0111 28 0000001 01' from public.lab_contrato k where k.account_id in (pg_temp.i('a0'), pg_temp.i('b0'));
insert into public.lab_persona_concepto (account_id, employee_id, contrato_id, concepto_codigo, importe, periodicidad, origen, vigente_desde)
select k.account_id, k.employee_id, k.id, 'salario_base', 1500, 'paga', 'pactado', k.fecha_alta from public.lab_contrato k where k.account_id in (pg_temp.i('a0'), pg_temp.i('b0'));
do $$ begin if not has_table_privilege('service_role', 'public.lab_concepto_base', 'select') then
  grant select on all tables in schema public to service_role; alter role service_role bypassrls; end if; end $$;

-- Dos paquetes: el segundo repite marzo de p1 con otra cifra, y manda. Un tercero, deshecho. Uno de otro despacho. Un listado, que no es un paquete.
insert into public.lab_import_lote (id, account_id, company_id, fichero_nombre, fichero_huella, estado, resumen, subido_at) values
  (pg_temp.i('b1'), pg_temp.i('a0'), pg_temp.i('c1'), 'uno.xlsx', 'prueba-nom3b-1', 'aplicado', '{"volcado": {}}', '2026-05-01'), (pg_temp.i('b2'), pg_temp.i('a0'), pg_temp.i('c1'), 'dos.xlsx', 'prueba-nom3b-2', 'aplicado', '{"volcado": {}}', '2026-05-02'),
  (pg_temp.i('b3'), pg_temp.i('a0'), pg_temp.i('c1'), 'tres.xlsx', 'prueba-nom3b-3', 'deshecho', '{"volcado": {}}', '2026-05-03'), (pg_temp.i('b4'), pg_temp.i('b0'), pg_temp.i('c3'), 'cuatro.xlsx', 'prueba-nom3b-4', 'aplicado', '{"volcado": {}}', '2026-05-04'),
  (pg_temp.i('b5'), pg_temp.i('a0'), pg_temp.i('c2'), 'cinco.xlsx', 'prueba-nom3b-5', 'aplicado', '{"volcado": {}}', '2026-05-05');
insert into public.lab_import_fila (lote_id, account_id, hoja, fila_n, datos, huella, estado)
select l.id, l.account_id, 'nominas', row_number() over (partition by l.id order by x.nif, x.anio, x.mes, x.recibo)::int,
       jsonb_build_object('nif', x.nif, 'trabajador', '1', 'anio', x.anio, 'mes', x.mes, 'recibo', x.recibo, 'Devengado', '1.750,00', 'Base I.R.P.F.', x.base, 'S.S.Trab.', x.ss, 'Retención', x.ret), 'h' || row_number() over (), x.estado
  from (values
    ('b1', 'INVENTADO1', 2025, 11, 1, '1.600,00', '104,00', '160,00', 'ok'), ('b1', 'INVENTADO1', 2025, 12, 1, '1.600,00', '104,00', '160,00', 'ok'),
    ('b1', 'INVENTADO1', 2026, 1, 1, '1.750,00', '113,75', '183,58', 'ok'), ('b1', 'INVENTADO1', 2026, 2, 1, '1.750,00', '113,75', '183,58', 'ok'),
    -- febrero con dos recibos: se suman
    ('b1', 'INVENTADO1', 2026, 2, 2, '100,00', '', '', 'aviso'), ('b1', 'INVENTADO1', 2026, 3, 1, '1.000,00', '60,00', '90,00', 'ok'), ('b1', 'INVENTADO1', 2026, 4, 1, '1.750,00', '113,75', '183,58', 'ok'),
    -- mayo y junio no son de antes
    ('b1', 'INVENTADO1', 2026, 5, 1, '9.999,00', '9,99', '9,99', 'ok'),
    ('b2', 'INVENTADO1', 2026, 3, 1, '1.800,00', '117,00', '188,82', 'ok'),
    ('b3', 'INVENTADO1', 2026, 4, 1, '7.777,00', '7,77', '7,77', 'ok'), ('b4', 'INVENTADO1', 2026, 4, 1, '8.888,00', '8,88', '8,88', 'ok'), ('b5', 'INVENTADO1', 2026, 4, 1, '6.666,00', '6,66', '6,66', 'ok'),
    ('b1', 'INVENTADO2', 2026, 3, 1, '900,00', '58,50', '90,00', 'ok'),
    -- cobró y la base viene a cero, vacía o con error: ese mes falta
    ('b1', 'INVENTADO4', 2026, 1, 1, '0', '113,75', '0', 'ok'), ('b1', 'INVENTADO4', 2026, 3, 1, '1.200,00', '78,00', '100,00', 'ok'), ('b1', 'INVENTADO4', 2026, 4, 1, '1.750,00', '113,75', '183,58', 'error')
  ) x(lote, nif, anio, mes, recibo, base, ss, ret, estado) join public.lab_import_lote l on l.id = pg_temp.i(x.lote);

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
  begin perform pg_temp.como(p_user, q); exception when others then
    if position(con in sqlerrm) > 0 then return; end if;
    raise exception 'NOM3b: falló con «%», no con «%»', sqlerrm, con;
  end;
  raise exception 'NOM3b: no falló, se esperaba «%»: %', con, q;
end $$;
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'NOM3b · %: salió «%» y se esperaba «%»', p_que, a, b; end if; end $$;
-- Los meses de una persona, en una línea: mes:de:base:ss:retenido
create function pg_temp.anio(p_persona text, p_mes int default 5, p_cuenta text default 'a0', p_empresa text default 'c1') returns jsonb language sql as $$
  select z.anio from public._nom_anio(pg_temp.i(p_cuenta), pg_temp.i(p_empresa), 2026, p_mes, array[pg_temp.i(p_persona)]) z $$;
create function pg_temp.meses(a jsonb) returns text language sql as $$
  select string_agg(concat_ws(':', m ->> 'mes', m ->> 'de', (m ->> 'base')::numeric::text, (m ->> 'ss')::numeric::text, (m ->> 'retenido')::numeric::text), ' ' order by (m ->> 'mes')::int) from jsonb_array_elements(a -> 'meses') m $$;
create function pg_temp.ret(p_persona text, p_mes int default 5) returns jsonb language sql as $$
  select p -> 'entrada' -> 'retencion' from jsonb_array_elements(public._nom_entrada(pg_temp.i('a0'), pg_temp.i('c1'), 2026, p_mes) -> 'personas') p
   where p ->> 'employee_id' = pg_temp.i(p_persona)::text order by p -> 'entrada' ->> 'desde' desc limit 1 $$;
create function pg_temp.conf(p_ret text, p_mes int default 5) returns jsonb language sql as $$
  select pg_temp.como('e1', format('select public.nom_confirmar(%L, 2026, %s, %L)', pg_temp.i('c1'), p_mes,
    jsonb_build_array(jsonb_build_object('employee_id', pg_temp.i('01'), 'contrato_id', pg_temp.i('11'), 'retencion', p_ret)))) $$;

do $$
declare r jsonb; x jsonb;
begin
  -- 1 · Lo cobrado en el año, de Cegid
  x := pg_temp.anio('01');
  perform pg_temp.igual('1 · los meses', pg_temp.meses(x), '1:cegid:1750.00:113.75:183.58 2:cegid:1850.00:113.75:183.58 3:cegid:1800.00:117.00:188.82 4:cegid:1750.00:113.75:183.58');
  perform pg_temp.igual('1 · no falta ninguno', x ->> 'faltan', '[]');
  perform pg_temp.igual('1 · días', x ->> 'dias_antes', '120');
  perform pg_temp.igual('1 · el año anterior', x -> 'anterior' ->> 'meses' || ' ' || (x -> 'anterior' ->> 'base'), '2 3200.00');
  x := pg_temp.anio('01', 1);
  perform pg_temp.igual('1 · en enero, nada', concat_ws(' ', x ->> 'meses', x ->> 'faltan', x ->> 'dias_antes'), '[] [] 0');
  x := pg_temp.anio('09', 5, 'b0', 'c3');
  perform pg_temp.igual('1 · otro despacho, lo suyo', pg_temp.meses(x) || ' ' || (x ->> 'faltan'), '4:cegid:8888.00:8.88:8.88 [1, 2, 3]');

  -- 2 · Los meses que faltan son aquellos en que tenía contrato
  x := pg_temp.anio('02');
  perform pg_temp.igual('2 · le falta abril', concat_ws(' ', pg_temp.meses(x), x ->> 'faltan', x ->> 'dias_antes', coalesce(x ->> 'anterior', '-')), '3:cegid:900.00:58.50:90.00 [4] 46 -');
  x := pg_temp.anio('03');
  perform pg_temp.igual('2 · entra en mayo', concat_ws(' ', x ->> 'meses', x ->> 'faltan', x ->> 'dias_antes'), '[] [] 0');
  x := pg_temp.anio('04');
  perform pg_temp.igual('2 · base a cero y con error', concat_ws(' ', pg_temp.meses(x), x ->> 'faltan', x ->> 'dias_antes'), '3:cegid:1200.00:78.00:100.00 [1, 4] 83');
  x := pg_temp.anio('05');
  perform pg_temp.igual('2 · sin DNI', concat_ws(' ', x ->> 'meses', x ->> 'faltan'), '[] [1, 2, 3, 4]');

  -- 3 · Lo de Sumied: rellena lo que Cegid no tiene, y manda si el mes ya es oficial. Un recibo sin calcular no cuenta.
  insert into public.nom_mes (id, account_id, company_id, anio, mes) values (pg_temp.i('d3'), pg_temp.i('a0'), pg_temp.i('c1'), 2026, 3), (pg_temp.i('d4'), pg_temp.i('a0'), pg_temp.i('c1'), 2026, 4);
  insert into public.nom_recibo (account_id, company_id, mes_id, employee_id, contrato_id, calculado, motivos, motor, entrada, huellas, dias, devengado, base_comunes, base_accidentes, base_irpf, ss_trabajador, irpf, especie,
                                 descuentos, liquido, ss_empresa, pago_delegado, coste)
  select pg_temp.i('a0'), pg_temp.i('c1'), pg_temp.i(m), pg_temp.i(p), pg_temp.i(k), true, '{}', 'x', '{}', '{}', 30, b, b, b, b, s, i, 0, 0, b - s - i, 500, 0, b + 500
    from (values ('d3', '01', '11', 1111.00, 11.00, 1.00), ('d4', '02', '12', 1750.00, 113.75, 175.00)) t(m, p, k, b, s, i);
  insert into public.nom_recibo (account_id, company_id, mes_id, employee_id, contrato_id, calculado, motivos, motor, entrada, huellas)
  values (pg_temp.i('a0'), pg_temp.i('c1'), pg_temp.i('d4'), pg_temp.i('04'), pg_temp.i('24'), false, '{Inventado.}', 'x', '{}', '{}');
  perform pg_temp.igual('3 · Sumied rellena', pg_temp.meses(pg_temp.anio('02')) || ' ' || (pg_temp.anio('02') ->> 'faltan'), '3:cegid:900.00:58.50:90.00 4:sumied:1750.00:113.75:175.00 []');
  perform pg_temp.igual('3 · sin ser oficial, Cegid', split_part(pg_temp.meses(pg_temp.anio('01')), ' ', 3), '3:cegid:1800.00:117.00:188.82');
  perform pg_temp.igual('3 · sin calcular no cuenta', pg_temp.anio('04') ->> 'faltan', '[1, 4]');
  insert into public.nom_empresa (company_id, account_id, oficial_desde) values (pg_temp.i('c1'), pg_temp.i('a0'), '2026-03-01') on conflict (company_id) do update set oficial_desde = excluded.oficial_desde;
  perform pg_temp.igual('3 · oficial, Sumied', split_part(pg_temp.meses(pg_temp.anio('01')), ' ', 3), '3:sumied:1111.00:11.00:1.00');
  delete from public.nom_empresa where company_id = pg_temp.i('c1');
  delete from public.nom_recibo where mes_id in (pg_temp.i('d3'), pg_temp.i('d4')); delete from public.nom_mes where id in (pg_temp.i('d3'), pg_temp.i('d4'));

  -- 4 · Lo que recibe el cálculo
  x := pg_temp.ret('01');
  perform pg_temp.igual('4 · sin modelo', coalesce(x ->> 'modelo_145', '-'), '-');
  perform pg_temp.igual('4 · sin nada a mano', concat_ws(' ', coalesce(x ->> 'confirmada', '-'), x ->> 'ha_cambiado', (x ->> 'cegid')::numeric::text), '- false 12.5');
  perform pg_temp.igual('4 · con su año', jsonb_array_length(x -> 'anio' -> 'meses')::text, '4');
  insert into public.lab_modelo_145 (account_id, employee_id, efecto_desde, ejercicio, situacion_familiar, discapacidad, hijos, movilidad_geografica, prevision_retribucion, tipo_voluntario_pct) values
    (pg_temp.i('a0'), pg_temp.i('01'), '2025-02-01', 2025, 3, null, '[]', true, 30000, null), (pg_temp.i('a0'), pg_temp.i('01'), '2026-04-01', 2026, 2, '33', '[{"nacimiento": "2020-01-01"}]', true, 25000, 15),
    (pg_temp.i('a0'), pg_temp.i('01'), '2026-06-01', 2026, 1, null, '[]', false, null, null);
  x := pg_temp.ret('01') -> 'modelo_145';
  perform pg_temp.igual('4 · el vigente en mayo', concat_ws(' ', x ->> 'situacion', x ->> 'discapacidad', jsonb_array_length(x -> 'hijos'), x ->> 'mudanza_desde', (x ->> 'prevision')::numeric::text, pg_temp.ret('01') ->> 'pedida'), '2 33 1 2025-02-01 25000 15');
  x := pg_temp.ret('01', 6) -> 'modelo_145';
  perform pg_temp.igual('4 · el de junio', concat_ws(' ', x ->> 'situacion', coalesce(x ->> 'mudanza_desde', '-'), coalesce(x ->> 'prevision', '-')), '1 - -');

  -- 5 · Puesta a mano: manda aunque cambie lo que se miró, y se dice; «calcular» la quita desde ese mes
  perform pg_temp.igual('5 · se guarda', pg_temp.conf('18') ->> 'ok', 'true');
  perform pg_temp.igual('5 · puesta', concat_ws(' ', pg_temp.ret('01') ->> 'confirmada', pg_temp.ret('01') ->> 'ha_cambiado'), '18 false');
  update public.lab_persona set irpf_cegid_pct = 14 where employee_id = pg_temp.i('01');
  perform pg_temp.igual('5 · sigue y se avisa', concat_ws(' ', pg_temp.ret('01') ->> 'confirmada', pg_temp.ret('01') ->> 'ha_cambiado'), '18 true');
  perform pg_temp.igual('5 · calcular', pg_temp.conf('calcular', 6) ->> 'ok', 'true');
  perform pg_temp.igual('5 · en mayo sigue y en junio no', concat_ws(' ', pg_temp.ret('01') ->> 'confirmada', coalesce(pg_temp.ret('01', 6) ->> 'confirmada', '-'), pg_temp.ret('01', 6) ->> 'ha_cambiado'), '18 - false');
  perform pg_temp.igual('5 · quedan las dos', (select string_agg(concat_ws(':', to_char(q.desde, 'MM'), coalesce(q.pct::text, 'calculada')), ' ' order by q.desde) from public.lab_retencion_confirmada q where q.contrato_id = pg_temp.i('11')), '05:18 06:calculada');
  perform pg_temp.igual('5 · otra cosa no vale', pg_temp.conf('calculada') ->> 'ok', 'false');
  perform pg_temp.igual('5 · más de 100 no vale', pg_temp.conf('101') ->> 'ok', 'false');

  -- 6 · Quién lo ve: la pantalla no recibe ni el modelo 145 ni lo cobrado
  r := pg_temp.como('e1', format('select public.nom_confirmar_ver(%L, 2026, 5)', pg_temp.i('c1')));
  perform pg_temp.igual('6 · sin 145 ni año', (select count(*)::text from jsonb_array_elements(r -> 'personas') p where p -> 'retencion' ? 'modelo_145' or p -> 'retencion' ? 'anio'), '0');
  perform pg_temp.igual('6 · con lo demás', (select p -> 'retencion' ->> 'confirmada' from jsonb_array_elements(r -> 'personas') p where p ->> 'employee_id' = pg_temp.i('01')::text), '18');
  perform pg_temp.falla('e1', format('select to_jsonb(count(*)) from public._nom_anio(%L, %L, 2026, 5)', pg_temp.i('a0'), pg_temp.i('c1')), 'permission denied');
  perform pg_temp.falla('e6', format('select public.nom_confirmar_ver(%L, 2026, 5)', pg_temp.i('c1')), 'NO_AUTORIZADO');
  perform pg_temp.igual('6 · la versión', public._nom_motor(), 'nom3b-1');

  -- 7 · Un finiquito exento no quita el mes; lo que no se entiende se echa en falta aunque ya no hubiera contrato
  update public.lab_import_fila set datos = datos || '{"Devengado": "3.000,00", "Exento": "3.000,00", "Base I.R.P.F.": "0", "S.S.Trab.": "0", "Retención": "0"}' where lote_id = pg_temp.i('b1') and datos ->> 'nif' = 'INVENTADO1' and datos ->> 'mes' = '2' and datos ->> 'recibo' = '2';
  perform pg_temp.igual('7 · exento', split_part(pg_temp.meses(pg_temp.anio('01')), ' ', 2) || ' ' || (pg_temp.anio('01') ->> 'faltan'), '2:cegid:1750.00:113.75:183.58 []');
  update public.lab_import_fila set datos = datos || '{"Exento": "2.000,00"}' where lote_id = pg_temp.i('b1') and datos ->> 'nif' = 'INVENTADO1' and datos ->> 'mes' = '2' and datos ->> 'recibo' = '2';
  perform pg_temp.igual('7 · exento en parte y sin base', pg_temp.anio('01') ->> 'faltan', '[2]');
  insert into public.lab_import_fila (lote_id, account_id, hoja, fila_n, datos, huella) values (pg_temp.i('b1'), pg_temp.i('a0'), 'nominas', 900,
    '{"nif": "INVENTADO4", "trabajador": "1", "anio": "2026", "mes": "2", "recibo": "1", "Devengado": "900,00", "Base I.R.P.F.": "", "S.S.Trab.": "", "Retención": ""}', 'h900');
  perform pg_temp.igual('7 · sin contrato', concat_ws(' ', pg_temp.anio('04') ->> 'faltan', pg_temp.anio('04') ->> 'dias_antes'), '[1, 2, 4] 83');

  -- 8 · Quien vuelve con otra ficha y el mismo DNI: lo de la vieja cuenta
  insert into public.employees (id, account_id, company_id, name, active, start_date, birth_date, dni) values (pg_temp.i('08'), pg_temp.i('a0'), pg_temp.i('c1'), 'Persona Inventada 03', false, '2026-01-01', '1990-01-01', 'inventado-3');
  insert into public.nom_mes (id, account_id, company_id, anio, mes) values (pg_temp.i('d4'), pg_temp.i('a0'), pg_temp.i('c1'), 2026, 4);
  insert into public.nom_recibo (account_id, company_id, mes_id, employee_id, calculado, motivos, motor, entrada, huellas, dias, devengado, base_comunes, base_accidentes, base_irpf, ss_trabajador, irpf, especie, descuentos, liquido, ss_empresa, pago_delegado, coste)
  values (pg_temp.i('a0'), pg_temp.i('c1'), pg_temp.i('d4'), pg_temp.i('08'), true, '{}', 'x', '{}', '{}', 30, 800, 800, 800, 800, 50, 80, 0, 0, 670, 200, 0, 1000);
  perform pg_temp.igual('8 · la ficha nueva', pg_temp.meses(pg_temp.anio('03')), '4:sumied:800.00:50.00:80.00');

  -- 9 · La mudanza de ahora, no una de hace años; y un sueldo que acaba porque cambia
  update public.lab_modelo_145 set movilidad_geografica = false where employee_id = pg_temp.i('01') and efecto_desde = '2025-02-01';
  perform pg_temp.igual('9 · la mudanza', pg_temp.ret('01') -> 'modelo_145' ->> 'mudanza_desde', '2026-04-01');
  insert into public.lab_modelo_145 (account_id, employee_id, efecto_desde, movilidad_geografica) values (pg_temp.i('a0'), pg_temp.i('01'), '2022-02-01', true);
  perform pg_temp.igual('9 · la de 2022, dejada en 2025', pg_temp.ret('01') -> 'modelo_145' ->> 'mudanza_desde', '2026-04-01');
  update public.lab_persona_concepto set vigente_hasta = '2026-05-31' where employee_id in (pg_temp.i('01'), pg_temp.i('02'));
  insert into public.lab_persona_concepto (account_id, employee_id, contrato_id, concepto_codigo, importe, periodicidad, origen, vigente_desde) values (pg_temp.i('a0'), pg_temp.i('01'), pg_temp.i('11'), 'SALARIO_BASE', 1600, 'paga', 'pactado', '2026-06-01');
  perform pg_temp.igual('9 · sigue', (select string_agg(p -> 'entrada' -> 'salario' -> 'filas' -> 0 ->> 'sigue', ' ' order by p ->> 'employee_id') from jsonb_array_elements(public._nom_entrada(pg_temp.i('a0'), pg_temp.i('c1'), 2026, 5) -> 'personas') p
    where p ->> 'employee_id' in (pg_temp.i('01')::text, pg_temp.i('02')::text)), 'true false');
end $$;
select 'NOM3b · CORRECTA' as resultado;
rollback;

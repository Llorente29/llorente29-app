-- supabase/staging/sql/20261227_38ltz1_nom2d_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T2100 (NOM2d · confirmar sueldo y retención, y el mes anterior) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio.
-- Despacho A0, empresas C1 y C2: e1 administrador · e3 laboral solo de C1, modificar · e4 laboral, solo ver. Despacho B0: e6. Cuenta F0 sin marca: e7.
-- sin usuario: entra como cada persona con set_config('role', 'authenticated') dentro de pg_temp.como.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA NOM2d: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('2d2d0000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba NOM2d', 'prueba-nom2d', 'sumied'), (pg_temp.i('b0'), 'Otro Despacho de Prueba NOM2d', 'prueba-nom2d-b', 'sumied'),
  (pg_temp.i('f0'), 'Cuenta sin Marca de Prueba NOM2d', 'prueba-nom2d-f', null);
insert into public.company (id, account_id, legal_name, tax_id, is_active, fiscal_city, fiscal_postal_code) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa Inventada Uno, S.L.', 'B00000111', true, 'Madrid', '28001'), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa Inventada Dos, S.L.', 'B00000222', true, 'Valencia', '46001'),
  (pg_temp.i('c3'), pg_temp.i('b0'), 'Empresa Inventada Tres, S.L.', 'B00000333', true, 'Madrid', '28001'), (pg_temp.i('c4'), pg_temp.i('f0'), 'Empresa Inventada Cuatro, S.L.', 'B00000444', true, 'Madrid', '28001');
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-nom2d.example' from unnest(array['e1','e2','e3','e4','e5','e6','e7']) n;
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

do $$ begin if not has_table_privilege('service_role', 'public.lab_concepto_base', 'select') then
  grant select on all tables in schema public to service_role; alter role service_role bypassrls; end if; end $$;

-- Lo de Cegid: p1 tiene el sueldo base y un plus copiados de su última nómina; p2, nada de sueldo.
insert into public.lab_import_lote (id, account_id, fichero_nombre, fichero_huella) values (pg_temp.i('b1'), pg_temp.i('a0'), 'inventado.xlsx', 'prueba-nom2d');
update public.lab_persona_concepto set lote_id = pg_temp.i('b1') where employee_id = pg_temp.i('01');
insert into public.lab_persona_concepto (account_id, employee_id, contrato_id, concepto_codigo, importe, periodicidad, origen, vigente_desde, lote_id)
values (pg_temp.i('a0'), pg_temp.i('01'), pg_temp.i('11'), 'plus_transporte', 80, 'mes', 'pactado', '2024-01-01', pg_temp.i('b1'));
delete from public.lab_persona_concepto where employee_id = pg_temp.i('02');

-- Quitarla y ponerla dos veces
select to_regclass('public.lab_retencion_confirmada') is not null as ya_esta \gset
\if :ya_esta
delete from public.lab_retencion_confirmada where id is not null;
\i supabase/vuelta-atras/20261227T2100_38ltz1_nom2d_base.down.sql
\endif
create temp table funciones_antes on commit drop as select p.oid::regprocedure::text as f, md5(p.prosrc) as h from pg_proc p where p.pronamespace = 'public'::regnamespace;
\i supabase/migrations/20261227T2100_38ltz1_nom2d_base.sql
\i supabase/vuelta-atras/20261227T2100_38ltz1_nom2d_base.down.sql
do $$ begin
  if to_regclass('public.lab_retencion_confirmada') is not null
     or exists ((select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace except select f, h from funciones_antes)
                union all (select f, h from funciones_antes except select p.oid::regprocedure::text, md5(p.prosrc) from pg_proc p where p.pronamespace = 'public'::regnamespace)) then
    raise exception 'NOM2d: la vuelta atrás no lo deja como estaba';
  end if;
end $$;
\i supabase/migrations/20261227T2100_38ltz1_nom2d_base.sql
\i supabase/migrations/20261227T2100_38ltz1_nom2d_base.sql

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
    raise exception 'NOM2d: falló con «%», no con «%»', sqlerrm, con;
  end;
  raise exception 'NOM2d: no falló, se esperaba «%»: %', con, q;
end $$;
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'NOM2d · %: salió «%» y se esperaba «%»', p_que, a, b; end if; end $$;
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
create function pg_temp.conf(p_user text, p_personas jsonb, p_empresa text default 'c1', p_mes int default 5) returns jsonb language sql as $$
  select pg_temp.como(p_user, format('select public.nom_confirmar(%L, 2026, %s, %L)', pg_temp.i(p_empresa), p_mes, p_personas)) $$;
create function pg_temp.mirar(p_user text default 'e1', p_mes int default 5) returns jsonb language sql as $$
  select pg_temp.como(p_user, format('select public.nom_confirmar_ver(%L, 2026, %s)', pg_temp.i('c1'), p_mes)) $$;
create function pg_temp.de(p_persona text, p_mes int default 5) returns jsonb language sql as $$
  select x.value from jsonb_array_elements(pg_temp.mirar('e1', p_mes) -> 'personas') x where x.value ->> 'employee_id' = pg_temp.i(p_persona)::text limit 1 $$;
-- Lo que se manda para confirmar: las filas tal cual, con los importes que se digan por código.
create function pg_temp.pide(p_persona text, p_ret text, p_cambia jsonb default '{}', p_mes int default 5) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('employee_id', d ->> 'employee_id', 'contrato_id', d ->> 'contrato_id', 'retencion', p_ret,
    'sueldo', (select coalesce(jsonb_agg(jsonb_build_object('id', c ->> 'id', 'desde', c ->> 'desde', 'importe', coalesce(p_cambia ->> (c ->> 'codigo'), c ->> 'importe'))), '[]') from jsonb_array_elements(d -> 'conceptos') c)))
    from pg_temp.de(p_persona, p_mes) d $$;

create function pg_temp.conf_pide_mes(p_persona text, p_mes int) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('employee_id', d ->> 'employee_id', 'contrato_id', d ->> 'contrato_id',
    'sueldo', (select coalesce(jsonb_agg(jsonb_build_object('id', c ->> 'id', 'desde', c ->> 'desde', 'importe', c ->> 'importe') order by c ->> 'desde'), '[]') from jsonb_array_elements(d -> 'conceptos') c)))
    from pg_temp.de(p_persona, p_mes) d $$;

do $$
declare r jsonb; x jsonb; v_antes text; p1 uuid := pg_temp.i('01');
  foto text := $q$select string_agg(concat_ws(':', concepto_codigo, importe, vigente_desde, coalesce(vigente_hasta::text, '-'), case when lote_id is null then 'a mano' else 'cegid' end), ' ' order by concepto_codigo, vigente_desde)
                 from public.lab_persona_concepto where employee_id = '2d2d0000-0000-4000-8000-000000000001'$q$;
  v_foto text; v_foto2 text;
begin
  -- 1 · Quién puede
  perform pg_temp.igual('1 · solo ver', pg_temp.mirar('e4') ->> 'puede_modificar', 'false');
  perform pg_temp.falla('e4', format('select public.nom_confirmar(%L, 2026, 5, %L)', pg_temp.i('c1'), pg_temp.pide('01', '14')), 'NO_AUTORIZADO');
  perform pg_temp.falla('e6', format('select public.nom_confirmar_ver(%L, 2026, 5)', pg_temp.i('c1')), 'NO_AUTORIZADO');
  perform pg_temp.falla('e3', format('select public.nom_confirmar_ver(%L, 2026, 5)', pg_temp.i('c2')), 'NO_AUTORIZADO');
  perform pg_temp.falla('e7', format('select public.nom_confirmar_ver(%L, 2026, 5)', pg_temp.i('c4')), 'NO_AUTORIZADO');
  perform pg_temp.falla('e1', 'select to_jsonb(count(*)) from public.lab_retencion_confirmada', 'permission denied');
  perform pg_temp.falla('e1', format('select public._nom_mes_anterior(%L, 2026, 5)', pg_temp.i('c1')), 'permission denied');
  perform pg_temp.falla('e1', format('select public.nom_confirmar(%L, 2026, 5, %L)', pg_temp.i('c2'), pg_temp.pide('01', '14')), 'PERSONA_AJENA');

  -- 2 · Lo que hay que mirar
  x := pg_temp.de('01');
  perform pg_temp.igual('2 · conceptos', (select string_agg(concat_ws(':', c ->> 'codigo', c ->> 'importe', c ->> 'copiado'), ' ') from jsonb_array_elements(x -> 'conceptos') c), 'plus_transporte:80:true salario_base:1500:true');
  perform pg_temp.igual('2 · retención', concat_ws(' ', x -> 'retencion' ->> 'cegid', coalesce(x -> 'retencion' ->> 'confirmada', 'sin confirmar')), '12.5 sin confirmar');

  -- 3 · O entra todo o nada
  execute foto into v_foto;
  r := pg_temp.conf('e1', pg_temp.pide('01', '101'));
  perform pg_temp.igual('3 · retención imposible', r ->> 'ok', 'false');
  r := pg_temp.conf('e1', pg_temp.pide('01', '14', '{"salario_base": "-1"}'));
  perform pg_temp.igual('3 · sueldo negativo', r ->> 'ok', 'false');
  r := pg_temp.conf('e1', jsonb_set(pg_temp.pide('01', '14'), '{0,sueldo}', (pg_temp.pide('01', '14') #> '{0,sueldo}') - 0));
  perform pg_temp.igual('3 · falta una fila', r -> 'faltan' -> 0 ->> 'mensaje', 'Su sueldo ha cambiado mientras lo mirabas. Vuelve a cargar la pantalla.');
  r := pg_temp.conf('e1', pg_temp.pide('01', '14') || jsonb_build_array(jsonb_build_object('employee_id', pg_temp.i('02'), 'contrato_id', pg_temp.i('12'), 'retencion', 'x')));
  perform pg_temp.igual('3 · la segunda mal', r ->> 'ok', 'false');
  execute foto into v_foto2;
  perform pg_temp.igual('3 · nada ha cambiado', v_foto2, v_foto);
  perform pg_temp.igual('3 · sin retención confirmada', (select count(*)::text from public.lab_retencion_confirmada), '0');

  -- 4 · Confirmar: lo de Cegid se cierra el 30/04 y desde mayo queda dicho por una persona
  r := pg_temp.conf('e3', pg_temp.pide('01', '14', '{"salario_base": "1600"}'));
  perform pg_temp.igual('4 · ok', r ->> 'ok' || ' ' || (r ->> 'confirmadas'), 'true 1');
  execute foto into v_foto;
  perform pg_temp.igual('4 · filas', v_foto, 'plus_transporte:80:2024-01-01:2026-04-30:cegid plus_transporte:80:2026-05-01:-:a mano salario_base:1500:2024-01-01:2026-04-30:cegid salario_base:1600:2026-05-01:-:a mano');
  x := pg_temp.de('01');
  perform pg_temp.igual('4 · ya no es copia', (select string_agg(c ->> 'copiado', ' ') from jsonb_array_elements(x -> 'conceptos') c), 'false false');
  perform pg_temp.igual('4 · retención', x -> 'retencion' ->> 'confirmada', '14');
  perform pg_temp.igual('4 · apuntado', (select string_agg(tabla || ':' || (quien = pg_temp.i('e3'))::text, ' ' order by tabla) from public.lab_cambio where employee_id = p1), 'lab_persona_concepto:true lab_retencion_confirmada:true');
  r := pg_temp.conf('e1', pg_temp.pide('01', '14'));
  execute foto into v_foto2;
  perform pg_temp.igual('4 · confirmar otra vez no duplica', v_foto2, v_foto);

  -- 5 · La retención confirmada deja de valer si cambia lo que se miró, y no pasa de año
  update public.lab_persona set irpf_cegid_pct = 13 where employee_id = p1;
  perform pg_temp.igual('5 · cambia Cegid', coalesce(pg_temp.de('01') -> 'retencion' ->> 'confirmada', 'no'), 'no');
  update public.lab_persona set irpf_cegid_pct = 12.5 where employee_id = p1;
  perform pg_temp.igual('5 · vuelve', pg_temp.de('01') -> 'retencion' ->> 'confirmada', '14');
  perform pg_temp.igual('5 · junio la hereda', pg_temp.de('01', 6) -> 'retencion' ->> 'confirmada', '14');
  perform pg_temp.igual('5 · abril no', coalesce(pg_temp.de('01', 4) -> 'retencion' ->> 'confirmada', 'no'), 'no');
  update public.lab_retencion_confirmada set desde = '2025-05-01' where employee_id = p1;
  perform pg_temp.igual('5 · la del año pasado no', coalesce(pg_temp.de('01') -> 'retencion' ->> 'confirmada', 'no'), 'no');

  -- 6 · Quien no tiene sueldo: se le pone el base
  r := pg_temp.conf('e1', jsonb_build_array(jsonb_build_object('employee_id', pg_temp.i('02'), 'contrato_id', pg_temp.i('12'), 'retencion', '2', 'sueldo', '[{"importe": "1300.50"}]'::jsonb)));
  perform pg_temp.igual('6 · ok', r ->> 'ok', 'true');
  perform pg_temp.igual('6 · fila', (select concat_ws(' ', concepto_codigo, importe, vigente_desde, contrato_id = pg_temp.i('12')) from public.lab_persona_concepto where employee_id = pg_temp.i('02')), 'SALARIO_BASE 1300.50 2026-05-01 t');
  r := pg_temp.conf('e1', jsonb_build_array(jsonb_build_object('employee_id', pg_temp.i('02'), 'contrato_id', pg_temp.i('12'), 'sueldo', (pg_temp.pide('02', null) #> '{0,sueldo}') || '[{"importe": "900"}]'::jsonb)));
  perform pg_temp.igual('6 · no un segundo base', r ->> 'ok', 'false');

  -- 7 · El mes anterior
  perform pg_temp.igual('7 · sin abril', coalesce(pg_temp.ver() ->> 'anterior', 'nulo'), 'nulo');
  perform pg_temp.guarda(pg_temp.recibos(p_mes => 4), p_mes => 4);
  x := pg_temp.ver() -> 'anterior';
  perform pg_temp.igual('7 · abril', concat_ws(' ', x ->> 'mes', (select concat_ws(' ', y ->> 'liquido', y ->> 'retencion', jsonb_array_length(y -> 'lineas') > 0) from jsonb_array_elements(x -> 'personas') y where y ->> 'employee_id' = p1::text)), '4 1417.49 12.50 t');
  perform pg_temp.igual('7 · motor', public._nom_motor(), 'nom2d-1');

  -- 7 bis · _nom_personas: la retención confirmada llega al cálculo
  perform pg_temp.igual('7 · _nom_personas',
    (select count(*)::text from public._nom_personas(pg_temp.i('a0'), pg_temp.i('c1'), 2026, 5) y where y.employee_id = p1 and y.entrada -> 'retencion' ? 'confirmada'), '1');

  -- 8 · Confirmar un mes anterior no toca lo confirmado después, y una confirmación vieja no revive
  delete from public.lab_retencion_confirmada where employee_id = p1;
  r := pg_temp.conf('e1', pg_temp.pide('01', '20', '{}', 6), p_mes => 6);
  r := pg_temp.conf('e1', pg_temp.pide('01', '14', '{}', 5), p_mes => 5);
  perform pg_temp.igual('8 · junio sigue', concat_ws(' ', pg_temp.de('01', 5) -> 'retencion' ->> 'confirmada', pg_temp.de('01', 6) -> 'retencion' ->> 'confirmada'), '14 20');
  update public.lab_persona set irpf_cegid_pct = 13 where employee_id = p1;
  r := pg_temp.conf('e1', pg_temp.pide('01', '21', '{}', 7), p_mes => 7);
  update public.lab_persona set irpf_cegid_pct = 12.5 where employee_id = p1;
  perform pg_temp.igual('8 · la vieja no revive', coalesce(pg_temp.de('01', 7) -> 'retencion' ->> 'confirmada', 'no'), 'no');

  -- 9 · Un mes ya mirado no se toca, ni desde uno anterior
  update public.nom_mes set estado = 'revisado' where company_id = pg_temp.i('c1') and mes = 4;
  execute foto into v_foto;
  r := pg_temp.conf('e1', pg_temp.pide('01', '14', '{"salario_base": "9999"}', 4), p_mes => 4);
  perform pg_temp.igual('9 · mirado', r ->> 'ok', 'false');
  r := pg_temp.conf('e1', pg_temp.pide('01', '14', '{"salario_base": "9999"}', 3), p_mes => 3);
  perform pg_temp.igual('9 · tampoco desde antes', r ->> 'ok', 'false');
  execute foto into v_foto2;
  perform pg_temp.igual('9 · nada ha cambiado', v_foto2, v_foto);
  update public.nom_mes set estado = 'borrador' where company_id = pg_temp.i('c1') and mes = 4;

  -- 10 · El sueldo cambió a mitad de mes: se confirman los dos trozos, cada uno en sus fechas
  delete from public.lab_persona_concepto where employee_id = p1;
  insert into public.lab_persona_concepto (account_id, employee_id, contrato_id, concepto_codigo, importe, periodicidad, origen, vigente_desde, vigente_hasta, lote_id)
  values (pg_temp.i('a0'), p1, pg_temp.i('11'), 'SALARIO_BASE', 1500, 'mes', 'pactado', '2024-01-01', '2026-05-14', pg_temp.i('b1'));
  insert into public.lab_persona_concepto (account_id, employee_id, contrato_id, concepto_codigo, importe, periodicidad, origen, vigente_desde)
  values (pg_temp.i('a0'), p1, pg_temp.i('11'), 'SALARIO_BASE', 1600, 'mes', 'pactado', '2026-05-15');
  r := pg_temp.conf('e1', pg_temp.pide('01', '14'));
  execute foto into v_foto;
  perform pg_temp.igual('10 · dos trozos', v_foto, 'SALARIO_BASE:1500:2024-01-01:2026-04-30:cegid SALARIO_BASE:1500:2026-05-01:2026-05-14:a mano SALARIO_BASE:1600:2026-05-15:-:a mano');

  -- 11 · La jornada cambió: confirmar el mismo importe lo deja pactado con la jornada de ahora
  insert into public.lab_contrato_condicion (account_id, contrato_id, vigente_desde, grupo_cotizacion, jornada, coef_parcial, pagas_anuales, pagas_prorrateadas, cuenta_cotizacion)
  values (pg_temp.i('a0'), pg_temp.i('11'), '2026-07-15', '5', 'parcial', 0.5, 14, true, '0111 28 0000001 01');
  x := pg_temp.de('01', 7);
  perform pg_temp.igual('11 · partido donde cambia', (select string_agg(c ->> 'desde', ' ') from jsonb_array_elements(x -> 'conceptos') c), '2026-07-01 2026-07-15');
  r := pg_temp.conf('e1', jsonb_set(pg_temp.conf_pide_mes('01', 7), '{0,sueldo,1,importe}', '"800"'), p_mes => 7);
  perform pg_temp.igual('11 · ok', r ->> 'ok', 'true');
  execute foto into v_foto;
  perform pg_temp.igual('11 · filas', right(v_foto, length('SALARIO_BASE:1600:2026-07-01:2026-07-14:a mano SALARIO_BASE:800:2026-07-15:-:a mano')), 'SALARIO_BASE:1600:2026-07-01:2026-07-14:a mano SALARIO_BASE:800:2026-07-15:-:a mano');

  -- 12 · Sin sueldo el primer mes que se mira: nunca quedan dos sueldos base a la vez
  delete from public.lab_persona_concepto where employee_id = pg_temp.i('02');
  r := pg_temp.conf('e1', jsonb_build_array(jsonb_build_object('employee_id', pg_temp.i('02'), 'contrato_id', pg_temp.i('12'), 'sueldo', '[{"importe": "1300"}]'::jsonb)), p_mes => 6);
  perform pg_temp.igual('12 · falta en mayo', pg_temp.de('02') ->> 'falta_base', 'true');
  r := pg_temp.conf('e1', jsonb_build_array(jsonb_build_object('employee_id', pg_temp.i('02'), 'contrato_id', pg_temp.i('12'), 'sueldo', '[{"importe": "1200"}]'::jsonb)));
  perform pg_temp.igual('12 · sin solaparse', (select string_agg(concat_ws(':', importe, vigente_desde, coalesce(vigente_hasta::text, '-')), ' ' order by vigente_desde) from public.lab_persona_concepto where employee_id = pg_temp.i('02')),
    '1200:2026-05-01:2026-05-31 1300:2026-06-01:-');

  -- 13 · Dos contratos en el mes: cada uno con su retención
  r := pg_temp.conf('e1', jsonb_build_array(jsonb_build_object('employee_id', pg_temp.i('04'), 'contrato_id', pg_temp.i('14'), 'retencion', '10'),
                                            jsonb_build_object('employee_id', pg_temp.i('04'), 'contrato_id', pg_temp.i('24'), 'retencion', '20')));
  perform pg_temp.igual('13 · cada contrato la suya', (select string_agg(y -> 'retencion' ->> 'confirmada', ' ' order by y ->> 'desde') from jsonb_array_elements(pg_temp.mirar() -> 'personas') y where y ->> 'employee_id' = pg_temp.i('04')::text), '10 20');
  r := pg_temp.conf('e1', jsonb_build_array(jsonb_build_object('employee_id', pg_temp.i('04'), 'contrato_id', pg_temp.i('14'), 'retencion', '10'),
                                            jsonb_build_object('employee_id', pg_temp.i('04'), 'contrato_id', pg_temp.i('14'), 'retencion', '11')));
  perform pg_temp.igual('13 · repetido no', r ->> 'ok', 'false');
end $$;
select 'NOM2d · CORRECTA' as resultado;
rollback;

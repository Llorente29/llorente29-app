-- supabase/staging/sql/20261227_sywlkz_nom1b_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261227T1300 (NOM1b · conceptos de la nómina y sus fórmulas) y de su vuelta atrás.
-- En una transacción con ROLLBACK. Todo inventado (T11). Se puede pasar aunque la migración ya esté puesta. Se lanza desde la raíz del repositorio.
-- Despacho A0: e1 administrador · e2 laboral de todas las empresas, puede modificar · e3 laboral de una empresa, puede modificar · e4 laboral, solo ver · e5 trabajador.
-- Despacho B0: e6 administrador.
-- sin usuario: entra como cada persona con set_config('role', 'authenticated') dentro de pg_temp.como.
\set ON_ERROR_STOP 1
\set casos `cat tests/unit/nomina/formulas-casos.json`
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA NOM1b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('prueba.casos', :'casos', true) is not null as casos;
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('1b1b0000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba NOM1b', 'prueba-nom1b', 'sumied'), (pg_temp.i('b0'), 'Otro Despacho de Prueba NOM1b', 'prueba-nom1b-b', 'sumied');
insert into public.company (id, account_id, legal_name, tax_id, is_active) values (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa Inventada NOM1b, S.L.', 'B00000111', true);
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-nom1b.example' from unnest(array['e1','e2','e3','e4','e5','e6']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A'), (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Laboral todas'), (pg_temp.i('e3'), pg_temp.i('a0'), 'worker', true, 'Laboral una'),
  (pg_temp.i('e4'), pg_temp.i('a0'), 'worker', true, 'Laboral lee'), (pg_temp.i('e5'), pg_temp.i('a0'), 'worker', true, 'Trabajador'), (pg_temp.i('e6'), pg_temp.i('b0'), 'admin', true, 'Admin B');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'laboral', '{"personal": 3}', true, '{}'), (pg_temp.i('a0'), pg_temp.i('e3'), 'laboral', '{"personal": 3}', false, array[pg_temp.i('c1')]),
  (pg_temp.i('a0'), pg_temp.i('e4'), 'laboral', '{"personal": 1}', true, '{}');

-- Quitarla y ponerla dos veces, con los conceptos de un despacho ya traídos
select exists (select 1 from pg_class where relname = 'lab_concepto_version' and relnamespace = 'public'::regnamespace) as ya_esta \gset
\if :ya_esta
delete from public.lab_concepto_version where guardado_por is not null;
\i supabase/vuelta-atras/20261227T1300_sywlkz_nom1b_conceptos.down.sql
\endif
insert into public.lab_concepto (account_id, codigo, nombre, tipo, codigo_red)
select pg_temp.i('a0'), codigo, nombre, tipo, red from (values
  ('1', 'SALARIO', 'Retribuciones dinerarias', '0001. RETRIBUCION NO INCLUIDA EN OTROS APARTADOS'),
  ('24', 'PLUS: TRANSPORTE', 'Retribuciones dinerarias', '0024. PLUSES DE TRANSPORTE Y DE DISTANCIA'),
  ('60', 'P.P EXTRAS', 'Retribuciones dinerarias', '0060. SALARIOS DE TRAMITACION'),
  ('63', 'HORAS EXTRAORDINARIA', 'Retribuciones dinerarias', '0063. RETRIBUCION NO INCLUIDA EN OTROS APARTADOS'),
  ('64', 'CONTINGENCIA COMUNES', 'Deducciones', '0064. RETRIBUCION NO INCLUIDA EN OTROS APARTADOS'),
  ('71', 'I.T CUENTA EMPRESA', 'Retribuciones dinerarias', '0071. RETRIBUCION NO INCLUIDA EN OTROS APARTADOS'),
  ('705', 'KILOMETRAJE', 'Retribuciones dinerarias', '0705. GASTOS DE LOCOMOCION TRANSPORTE PUBLICO'),
  ('51', 'INDEMNIZACIÓN: DESPIDO', 'Retribuciones dinerarias', '0051. INDEMNIZACIONES POR DESPIDO O CESE'),
  ('81', 'INDEMNIZACION POR DESPIDO', 'Retribuciones dinerarias', '0081. INDEMNIZACIONES POR DESPIDO O CESE'),
  ('901', 'PRORRATA PAGA EXTRA', null, null), ('902', 'P.P. PAGA EXTRA', null, null), ('903', 'PAGA EXTRA', null, null), ('904', 'PLUS NOCTURNIDAD', null, null), ('905', 'BONUS ANUAL', null, null),
  ('906', 'ATRASOS CONVENIO', null, null), ('907', 'INCENTIVOS', null, null), ('999', 'COSA RARA', null, null)) t(codigo, nombre, tipo, red);
-- La base local no trae esta regla; staging, sí.
insert into public.conta_acceso_regla (orden, tipo, patron, modulo, apartado, propia, por_que)
select 30, 'ambos', '^(lab_[a-z0-9_]+|conta_propuesta_nomina[a-z_]*)$', 'personal', 'laboral', true, 'Laboral de Sumied'
 where not exists (select 1 from public.conta_acceso_regla where 'lab_concepto_en' ~ patron);
create temp table reglas_antes on commit drop as select * from public.lab_regla;
create temp table conceptos_antes on commit drop as select * from public.lab_concepto;
\i supabase/migrations/20261227T1300_sywlkz_nom1b_conceptos.sql
create temp table una_vez on commit drop as select (select count(*) from public.lab_regla) r, (select count(*) from public.lab_concepto_base) b, (select count(*) from public.lab_concepto_version) v;
\i supabase/vuelta-atras/20261227T1300_sywlkz_nom1b_conceptos.down.sql
do $$ begin
  if exists ((table public.lab_regla except table reglas_antes) union all (table reglas_antes except table public.lab_regla)) then raise exception 'NOM1b: la vuelta atrás no deja lab_regla como estaba'; end if;
  if exists ((table public.lab_concepto except table conceptos_antes) union all (table conceptos_antes except table public.lab_concepto)) then raise exception 'NOM1b: la vuelta atrás no deja lab_concepto como estaba'; end if;
  if to_regclass('public.lab_concepto_base') is not null or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and (proname like '\_lab\_concepto%' or proname like 'lab\_concepto%' or proname = '_lab_formula_error')) then
    raise exception 'NOM1b: la vuelta atrás deja algo'; end if;
end $$;
\i supabase/migrations/20261227T1300_sywlkz_nom1b_conceptos.sql
\i supabase/migrations/20261227T1300_sywlkz_nom1b_conceptos.sql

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
    raise exception 'NOM1b: falló con «%», no con «%»', sqlerrm, con;
  end;
  raise exception 'NOM1b: no falló, se esperaba «%»: %', con, q;
end $$;
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'NOM1b · %: salió «%» y se esperaba «%»', p_que, a, b; end if; end $$;
create function pg_temp.guarda(p jsonb, p_user text default 'e1') returns jsonb language sql as $$ select pg_temp.como(p_user, format('select public.lab_concepto_guardar(%L)', '{"confirma_pasado": true}'::jsonb || p)) $$;
create function pg_temp.mal(p_que text, p jsonb, p_campo text, p_dice text) returns void language plpgsql as $$
declare r jsonb := pg_temp.guarda(p);
begin
  if r ->> 'ok' <> 'false' or not exists (select 1 from jsonb_array_elements(r -> 'faltan') f where f ->> 'campo' = p_campo and position(p_dice in f ->> 'mensaje') > 0) then
    raise exception 'NOM1b · %: %', p_que, r; end if;
end $$;
create function pg_temp.c(p_codigo text, p_fecha date default '2026-06-01', p_cuenta text default 'a0') returns jsonb language sql as $$
  select to_jsonb(x) from public._lab_concepto_resolver(pg_temp.i(p_cuenta), p_fecha) x where x.codigo = p_codigo $$;

do $$
declare r jsonb; x record; n int; v_antes jsonb;
begin
  -- 0 · Dos veces es lo mismo que una
  select * into x from una_vez;
  perform pg_temp.igual('0 · filas', concat_ws(' ', (select count(*) from public.lab_regla), (select count(*) from public.lab_concepto_base), (select count(*) from public.lab_concepto_version)), concat_ws(' ', x.r, x.b, x.v));
  perform pg_temp.igual('0 · límites', (select count(*)::text from public.lab_regla where clave like 'exento\_%' or clave = 'retencion_atrasos'), '11');

  -- 1 · Las fórmulas, con la misma lista que las pruebas del motor
  for x in select e ->> 0 as f from jsonb_array_elements(current_setting('prueba.casos')::jsonb -> 'bien') e loop
    perform pg_temp.igual('1 · bien «' || x.f || '»', public._lab_formula_error(x.f), null); end loop;
  n := 0;
  for x in select f from jsonb_array_elements_text(current_setting('prueba.casos')::jsonb -> 'mal') f loop
    n := n + 1; if public._lab_formula_error(x.f) is null then raise exception 'NOM1b · 1: admite «%»', x.f; end if; end loop;
  if n < 50 then raise exception 'NOM1b · 1: la lista de fórmulas malas no ha llegado (%).', n; end if;
  perform pg_temp.igual('1 · 501 letras', public._lab_formula_error('1' || repeat('+1', 250)), 'La fórmula pasa de 500 caracteres.');

  -- 2 · El juego de base se puede calcular siempre, y sus límites son los del día
  for x in select f::date as f from unnest(array['2023-01-01', '2023-07-16', '2023-07-17', '2025-12-31', '2027-12-31', '2031-05-05']) f loop
    perform pg_temp.igual('2 · problemas el ' || x.f, (select string_agg(p.codigo || p.mensaje, ' ') from public._lab_concepto_problemas(null, x.f) p), null); end loop;
  perform pg_temp.igual('2 · kilómetro', concat_ws(' ', public._lab_regla_valor('exento_kilometro', '{}', '2023-07-16'), public._lab_regla_valor('exento_kilometro', '{}', '2023-07-17')), '0.19 0.26');
  perform pg_temp.igual('2 · lo que manda la ley', (select string_agg(codigo || ':' || cotiza_cc || '/' || cotiza_at || '/' || tributa, ' ' order by codigo) from public.lab_concepto_base
     where codigo in ('salario_base', 'horas_extra', 'paga_extra', 'it_empresa', 'dieta', 'vale_comida', 'plus_transporte', 'indemnizacion_despido', 'anticipo')),
    'anticipo:no/no/no dieta:exceso/exceso/exceso horas_extra:no/si/si indemnizacion_despido:exceso/exceso/exceso it_empresa:no/no/si paga_extra:prorrata/prorrata/si plus_transporte:si/si/si salario_base:si/si/si vale_comida:si/si/exceso');

  -- 3 · Lo de Cegid: de qué nace cada uno, y lo dudoso por revisar
  perform pg_temp.igual('3 · propuesta', (select string_agg(codigo || '>' || padre || case when por_revisar then '?' else '' end || case when activo then '' else '-' end, ' ' order by codigo)
     from public.lab_concepto_version where account_id = pg_temp.i('a0')),
    '1>salario_base 24>plus_transporte 51>indemnizacion_pactada? 60>prorrata_pagas 63>horas_extra? 64>otro_descuento?- 705>kilometraje? 71>it_empresa 81>indemnizacion_despido? 901>prorrata_pagas 902>prorrata_pagas 903>paga_extra 904>plus_variable? 905>retribucion_anual? 906>atrasos_convenio? 907>incentivo 999>complemento_puesto?');
  perform pg_temp.igual('3 · hereda y conserva su nombre', concat_ws(' ', pg_temp.c('1') ->> 'nombre', pg_temp.c('1') ->> 'cotiza_cc', pg_temp.c('1') ->> 'cra'), 'SALARIO si 0001');
  perform pg_temp.igual('3 · el quitado no sale', pg_temp.c('64')::text, null);
  perform pg_temp.igual('3 · otra vez, ninguno', pg_temp.como('e1', 'select public.lab_concepto_proponer()') ->> 'propuestos', '0');
  insert into public.lab_concepto (account_id, codigo, nombre) values (pg_temp.i('a0'), '1000', 'ANTIGÜEDAD');
  perform pg_temp.igual('3 · uno nuevo', pg_temp.como('e1', 'select public.lab_concepto_proponer()') ->> 'propuestos', '1');

  -- 4 · Guardar: nace de otro, hereda y cambia solo lo que se dice
  r := pg_temp.guarda('{"codigo": "noche", "nombre": "Plus de noche", "desde": "2024-01-01", "padre": "complemento_puesto", "padre_base": true, "cambios": {"formula": "[1] * 25 %", "en_it": false}}');
  perform pg_temp.igual('4 · nuevo', concat_ws(' ', r ->> 'ok', r ->> 'nuevo'), 'true true');
  perform pg_temp.igual('4 · lo suyo y lo heredado', concat_ws(' ', pg_temp.c('noche') ->> 'nombre', pg_temp.c('noche') ->> 'formula', pg_temp.c('noche') ->> 'en_it', pg_temp.c('noche') ->> 'en_vacaciones', pg_temp.c('noche') ->> 'proporcional'),
    'Plus de noche [1] * 25 % false true dias');
  perform pg_temp.igual('4 · antes no existía', pg_temp.c('noche', '2023-12-31')::text, null);
  perform pg_temp.guarda('{"codigo": "noche_fija", "nombre": "Noche fija", "desde": "2024-01-01", "padre": "noche", "cambios": {"formula": null, "cuenta": "64000001"}}');
  perform pg_temp.igual('4 · nieto: quita la fórmula y hereda del padre', concat_ws(' ', coalesce(pg_temp.c('noche_fija') ->> 'formula', 'sin'), pg_temp.c('noche_fija') ->> 'en_it', pg_temp.c('noche_fija') ->> 'cuenta', pg_temp.c('noche_fija') ->> 'nombre'),
    'sin false 64000001 Noche fija');
  perform pg_temp.igual('4 · el historial', (select concat_ws(' ', campo, motivo, fecha_efecto, quien = pg_temp.i('e1')) from public.lab_cambio where tabla = 'lab_concepto_version' and campo = 'noche'), 'noche Concepto nuevo 2024-01-01 t');

  -- 5 · Con fecha: lo anterior no se mueve, y el nieto cambia con su padre desde ese día
  v_antes := pg_temp.c('noche', '2025-06-01');
  perform pg_temp.guarda('{"codigo": "noche", "nombre": "Plus de noche", "desde": "2026-01-01", "padre": "complemento_puesto", "padre_base": true, "cambios": {"formula": "[1] * 30 %", "en_it": true}}');
  perform pg_temp.igual('5 · 2025 sigue igual', pg_temp.c('noche', '2025-06-01')::text, v_antes::text);
  perform pg_temp.igual('5 · 2026', concat_ws(' ', pg_temp.c('noche', '2025-12-31') ->> 'formula', '|', pg_temp.c('noche', '2026-01-01') ->> 'formula'), '[1] * 25 % | [1] * 30 %');
  perform pg_temp.igual('5 · el nieto', concat_ws(' ', pg_temp.c('noche_fija', '2025-12-31') ->> 'en_it', pg_temp.c('noche_fija', '2026-01-01') ->> 'en_it'), 'false true');
  perform pg_temp.mal('5 · antes del último cambio', '{"codigo": "noche", "desde": "2025-05-01", "padre": "complemento_puesto", "padre_base": true}', 'desde', '01/01/2026');
  perform pg_temp.igual('5 · el mismo día se corrige', pg_temp.guarda('{"codigo": "noche", "nombre": "Noche", "desde": "2026-01-01", "padre": "complemento_puesto", "padre_base": true, "cambios": {"formula": "[1] * 35 %"}}') ->> 'nuevo', 'false');
  perform pg_temp.igual('5 · sin repetir la versión', (select count(*)::text from public.lab_concepto_version where account_id = pg_temp.i('a0') and codigo = 'noche'), '2');

  -- 5b · Los meses pasados, solo a sabiendas; lo previsto se puede quitar, y el nombre de antes no cambia
  r := pg_temp.guarda('{"codigo": "noche", "desde": "2026-02-01", "padre": "plus_variable", "padre_base": true, "confirma_pasado": false}');
  perform pg_temp.igual('5b · avisa', concat_ws(' ', r ->> 'ok', r ->> 'cambia_pasado', r -> 'faltan' -> 0 ->> 'campo'), 'false true confirma_pasado');
  perform pg_temp.igual('5b · y no guarda', (select count(*)::text from public.lab_concepto_version where account_id = pg_temp.i('a0') and codigo = 'noche'), '2');
  perform pg_temp.igual('5b · uno de base, también avisa', pg_temp.guarda('{"codigo": "antiguedad", "desde": "2024-01-01", "padre": "antiguedad", "padre_base": true, "confirma_pasado": false}') ->> 'cambia_pasado', 'true');
  perform pg_temp.igual('5b · una propuesta sin revisar, no', concat_ws(' ', r2 ->> 'ok', r2 ->> 'cambia_pasado'), 'true false')
     from (select pg_temp.guarda('{"codigo": "999", "desde": "2023-01-01", "padre": "incentivo", "padre_base": true, "confirma_pasado": false}') as r2) q;
  r := pg_temp.guarda(jsonb_build_object('codigo', 'noche', 'desde', current_date + 60, 'padre', 'plus_variable', 'padre_base', true, 'confirma_pasado', false));
  perform pg_temp.igual('5b · previsto', concat_ws(' ', r ->> 'ok', r ->> 'cambia_pasado', pg_temp.c('noche', current_date + 61) ->> 'proporcional', pg_temp.c('noche', current_date + 61) ->> 'nombre'), 'true false nada Noche');
  perform pg_temp.mal('5b · hay uno previsto', jsonb_build_object('codigo', 'noche', 'desde', current_date, 'padre', 'plus_variable', 'padre_base', true), 'desde', 'o quita antes ese');
  perform pg_temp.mal('5b · quitar uno que ya rige', '{"codigo": "noche", "desde": "2026-01-01", "quitar": true}', 'desde', 'si aún no ha empezado');
  perform pg_temp.igual('5b · quitado', pg_temp.guarda(jsonb_build_object('codigo', 'noche', 'desde', current_date + 60, 'quitar', true)) ->> 'ok', 'true');
  perform pg_temp.igual('5b · vuelve lo de antes', concat_ws(' ', pg_temp.c('noche', current_date + 61) ->> 'proporcional', (select count(*) from public.lab_cambio where tabla = 'lab_concepto_version' and motivo = 'Cambio previsto, quitado')), 'dias 1');
  perform pg_temp.guarda(jsonb_build_object('codigo', 'previsto', 'desde', current_date + 30, 'padre', 'incentivo', 'padre_base', true));
  perform pg_temp.guarda(jsonb_build_object('codigo', 'hijo', 'desde', current_date + 30, 'padre', 'previsto'));
  perform pg_temp.mal('5b · quitar del que nace otro', jsonb_build_object('codigo', 'previsto', 'desde', current_date + 30, 'quitar', true), 'padre', 'hijo');
  perform pg_temp.mal('5b · demasiado lejos', '{"codigo": "lejos", "desde": "2062-01-01", "padre": "incentivo", "padre_base": true}', 'desde', 'más de dos años');
  update public.lab_concepto set nombre = 'OTRO' where account_id = pg_temp.i('a0') and codigo = '1';
  perform pg_temp.igual('5b · Cegid cambia el nombre', pg_temp.c('1', '2024-01-01') ->> 'nombre', 'SALARIO');

  -- 6 · Lo que no se puede guardar, y no se guarda
  n := (select count(*) from public.lab_concepto_version) + (select count(*) from public.lab_concepto) + (select count(*) from public.lab_cambio);
  perform pg_temp.mal('6 · se nombra', '{"codigo": "a", "desde": "2026-01-01", "padre": "incentivo", "padre_base": true, "cambios": {"formula": "[a] + 1"}}', 'formula', 'se nombra a sí misma');
  perform pg_temp.mal('6 · nombra a quien no existe', '{"codigo": "a", "desde": "2026-01-01", "padre": "incentivo", "padre_base": true, "cambios": {"formula": "[nadie]"}}', 'formula', 'no existe ese día');
  perform pg_temp.mal('6 · nombra a quien aún no existe', '{"codigo": "a", "desde": "2023-06-01", "padre": "incentivo", "padre_base": true, "cambios": {"formula": "[noche]"}}', 'formula', 'no existe ese día');
  perform pg_temp.mal('6 · mal escrita', '{"codigo": "a", "desde": "2026-01-01", "padre": "incentivo", "padre_base": true, "cambios": {"formula": "importe * 1.5"}}', 'formula', 'signo que no se admite');
  perform pg_temp.mal('6 · SQL', '{"codigo": "a", "desde": "2026-01-01", "padre": "incentivo", "padre_base": true, "cambios": {"formula": "(select 1)"}}', 'formula', 'No se conoce «select»');
  perform pg_temp.mal('6 · ciclo', '{"codigo": "1", "desde": "2026-01-01", "padre": "salario_base", "padre_base": true, "cambios": {"formula": "[noche] * 2"}}', 'formula', 'da la vuelta');
  perform pg_temp.mal('6 · ciclo solo más adelante', '{"codigo": "1", "desde": "2023-01-01", "padre": "salario_base", "padre_base": true, "cambios": {"formula": "[noche] * 2"}}', 'formula', 'da la vuelta');
  perform pg_temp.mal('6 · reparte dos veces', '{"codigo": "a", "desde": "2026-01-01", "padre": "salario_base", "padre_base": true, "cambios": {"formula": "importe * dias / dias_mes"}}', 'proporcional', 'dos veces');
  perform pg_temp.guarda('{"codigo": "por_dias", "desde": "2024-01-01", "padre": "salario_base", "padre_base": true, "cambios": {"formula": "importe * dias / dias_mes", "proporcional": "nada"}}');
  n := (select count(*) from public.lab_concepto_version) + (select count(*) from public.lab_concepto) + (select count(*) from public.lab_cambio);
  perform pg_temp.mal('6 · reparte dos veces por medio de otro', '{"codigo": "a", "desde": "2026-01-01", "padre": "salario_base", "padre_base": true, "cambios": {"formula": "[por_dias] * 5 %"}}', 'proporcional', 'en un concepto que nombra');
  perform pg_temp.mal('6 · comunes sin accidentes', '{"codigo": "a", "desde": "2026-01-01", "padre": "incentivo", "padre_base": true, "cambios": {"cotiza_at": "no"}}', 'cotiza_at', 'cotizan igual');
  perform pg_temp.mal('6 · hora extra sin su tipo', '{"codigo": "a", "desde": "2026-01-01", "padre": "horas_extra", "padre_base": true, "cambios": {"hora_extra": null}}', 'cotiza_at', 'cotizan igual');
  perform pg_temp.mal('6 · límite de otra cosa', '{"codigo": "a", "desde": "2026-01-01", "padre": "kilometraje", "padre_base": true, "cambios": {"exento_por": "dia"}}', 'exento_clave', 'no es de lo que dice');
  perform pg_temp.mal('6 · límite inventado', '{"codigo": "a", "desde": "2026-01-01", "padre": "dieta", "padre_base": true, "cambios": {"exento_clave": "tope_max_mes", "exento_ambito": {}}}', 'exento_clave', 'límite exento');
  perform pg_temp.mal('6 · antes de 2023', '{"codigo": "a", "desde": "2022-01-01", "padre": "incentivo", "padre_base": true}', 'desde', 'Antes de 2023');
  perform pg_temp.mal('6 · padre que no existe', '{"codigo": "a", "desde": "2026-01-01", "padre": "nadie", "padre_base": true}', 'padre', 'no existe');
  perform pg_temp.mal('6 · padre de sí mismo', '{"codigo": "a", "desde": "2026-01-01", "padre": "a"}', 'padre', 'él mismo');
  perform pg_temp.mal('6 · nacen uno del otro', '{"codigo": "noche", "desde": "2026-01-01", "padre": "noche_fija"}', 'padre', 'nace de él mismo');
  perform pg_temp.mal('6 · quitar al padre de otro', '{"codigo": "noche", "desde": "2026-02-01", "padre": "complemento_puesto", "padre_base": true, "activo": false}', 'padre', 'noche_fija');
  perform pg_temp.mal('6 · clase inventada', '{"codigo": "a", "desde": "2026-01-01", "padre": "incentivo", "padre_base": true, "cambios": {"clase": "otra"}}', 'clase', 'La clase');
  perform pg_temp.mal('6 · exceso sin límite', '{"codigo": "a", "desde": "2026-01-01", "padre": "incentivo", "padre_base": true, "cambios": {"tributa": "exceso"}}', 'exento_clave', 'límite exento');
  perform pg_temp.mal('6 · descuento que cotiza', '{"codigo": "a", "desde": "2026-01-01", "padre": "anticipo", "padre_base": true, "cambios": {"cotiza_cc": "si"}}', 'tributa', 'Un descuento');
  perform pg_temp.mal('6 · hora extra en comunes', '{"codigo": "a", "desde": "2026-01-01", "padre": "horas_extra", "padre_base": true, "cambios": {"cotiza_cc": "si"}}', 'hora_extra', 'Una hora extra');
  perform pg_temp.mal('6 · clave desconocida', '{"codigo": "a", "desde": "2026-01-01", "padre": "incentivo", "padre_base": true, "cambios": {"cotisa": "si"}}', 'cambios', 'No se conoce: cotisa');
  perform pg_temp.mal('6 · tipo de dato', '{"codigo": "a", "desde": "2026-01-01", "padre": "incentivo", "padre_base": true, "cambios": {"en_it": "si", "orden": 1.5}}', 'cambios', 'Mal escrito: en_it, orden');
  perform pg_temp.mal('6 · obligatorio a null', '{"codigo": "a", "desde": "2026-01-01", "padre": "incentivo", "padre_base": true, "cambios": {"proporcional": null}}', 'proporcional', 'Se reparte');
  perform pg_temp.mal('6 · fecha', '{"codigo": "a", "desde": "01/01/2026", "padre": "incentivo", "padre_base": true}', 'desde', 'Falta desde');
  perform pg_temp.mal('6 · código', '{"codigo": "a b", "desde": "2026-01-01", "padre": "incentivo", "padre_base": true}', 'codigo', 'El código lleva');
  perform pg_temp.igual('6 · nada guardado', ((select count(*) from public.lab_concepto_version) + (select count(*) from public.lab_concepto) + (select count(*) from public.lab_cambio))::text, n::text);
  perform pg_temp.igual('6 · la jornada parcial sí puede contar días si no se reparte', pg_temp.guarda('{"codigo": "a", "desde": "2026-01-01", "padre": "salario_base", "padre_base": true, "cambios": {"formula": "importe * dias / dias_mes", "proporcional": "nada"}}') ->> 'ok', 'true');

  -- Un límite que se acaba más adelante deja sin poder calcular desde ese día: se dice al guardar.
  insert into public.lab_regla (clave, ambito, valor, unidad, desde, hasta, norma, articulo, enlace, consultado, estado)
  values ('exento_dieta', '{"pais": "caduca"}', 10, 'eur_dia', '2023-01-01', '2026-12-31', 'x', 'x', 'https://x.example', '2026-12-27', 'publicado');
  perform pg_temp.mal('6 · límite que caduca', '{"codigo": "cad", "desde": "2026-01-01", "padre": "dieta", "padre_base": true, "cambios": {"exento_ambito": {"pais": "caduca"}}}', 'exento_clave', 'límite exento');
  delete from public.lab_regla where ambito = '{"pais": "caduca"}';

  -- 7 · Uno de base, a la manera del despacho; solo en el suyo
  perform pg_temp.guarda('{"codigo": "salario_base", "desde": "2026-01-01", "padre": "salario_base", "padre_base": true, "cambios": {"cuenta": "64000000"}}');
  perform pg_temp.igual('7 · el suyo', concat_ws(' ', pg_temp.c('salario_base') ->> 'cuenta', pg_temp.c('salario_base') ->> 'nombre', pg_temp.c('salario_base') ->> 'propio'), '64000000 Salario base true');
  perform pg_temp.igual('7 · una sola vez', (select count(*)::text from public._lab_concepto_resolver(pg_temp.i('a0'), '2026-06-01') where codigo = 'salario_base'), '1');
  perform pg_temp.igual('7 · en otro despacho', pg_temp.c('salario_base', '2026-06-01', 'b0') ->> 'cuenta', '640');

  -- 8 · Revisar uno dudoso
  perform pg_temp.guarda('{"codigo": "705", "desde": "2023-01-01", "padre": "kilometraje", "padre_base": true}');
  perform pg_temp.igual('8 · revisado', pg_temp.c('705') ->> 'por_revisar', 'false');
  perform pg_temp.guarda('{"codigo": "h63", "desde": "2026-01-01", "padre": "63"}');
  perform pg_temp.igual('8 · el hijo de uno dudoso, también', pg_temp.c('h63') ->> 'por_revisar', 'true');
  -- Lo que ya estaba mal no impide guardar otra cosa, pero sí guardarlo otra vez mal
  insert into public.lab_concepto (account_id, codigo, nombre) values (pg_temp.i('a0'), 'roto', 'Roto');
  insert into public.lab_concepto_version (account_id, codigo, desde, padre, padre_base) values (pg_temp.i('a0'), 'roto', '2023-01-01', 'nadie', true);
  perform pg_temp.igual('8 · con otro roto', pg_temp.guarda('{"codigo": "24", "desde": "2026-01-01", "padre": "plus_transporte", "padre_base": true}') ->> 'ok', 'true');

  perform pg_temp.mal('8 · el roto', '{"codigo": "roto", "desde": "2023-01-01", "padre": "nadie", "padre_base": true}', 'padre', 'no existe');
  perform pg_temp.guarda('{"codigo": "24", "nombre": "Transporte", "desde": "2026-06-01", "padre": "plus_transporte", "padre_base": true}');
  perform pg_temp.igual('8 · lo traído de Cegid, como vino', (select nombre from public.lab_concepto where account_id = pg_temp.i('a0') and codigo = '24'), 'PLUS: TRANSPORTE');
  perform pg_temp.igual('8 · el nombre de ese día', concat_ws(' · ', pg_temp.c('24', '2026-05-31') ->> 'nombre', pg_temp.c('24', '2026-06-01') ->> 'nombre'), 'PLUS: TRANSPORTE · Transporte');

  -- 9 · Quién puede
  perform pg_temp.igual('9 · laboral de todas guarda', pg_temp.guarda('{"codigo": "b", "desde": "2026-01-01", "padre": "incentivo", "padre_base": true}', 'e2') ->> 'ok', 'true');
  perform pg_temp.falla('e3', $q$select public.lab_concepto_guardar('{"codigo": "z"}')$q$, 'NO_AUTORIZADO');
  perform pg_temp.falla('e4', $q$select public.lab_concepto_guardar('{"codigo": "z"}')$q$, 'NO_AUTORIZADO');
  perform pg_temp.falla('e5', $q$select public.lab_concepto_guardar('{"codigo": "z"}')$q$, 'NO_AUTORIZADO');
  perform pg_temp.falla('e4', 'select public.lab_concepto_proponer()', 'NO_AUTORIZADO');
  perform pg_temp.falla('e5', $q$select to_jsonb(count(*)) from public.lab_concepto_en('2026-06-01')$q$, 'NO_AUTORIZADO');
  for x in select u from unnest(array['e1', 'e2', 'e3', 'e4']) u loop
    perform pg_temp.igual('9 · ' || x.u || ' los ve', pg_temp.como(x.u, $q$select to_jsonb(nombre) from public.lab_concepto_en('2026-06-01') where codigo = 'noche'$q$) #>> '{}', 'Noche'); end loop;
  perform pg_temp.igual('9 · el otro despacho no', pg_temp.como('e6', $q$select to_jsonb(count(*)) from public.lab_concepto_en('2026-06-01') where propio$q$) #>> '{}', '0');
  perform pg_temp.falla('e1', 'select to_jsonb(count(*)) from public.lab_concepto_version', 'permission denied');
  perform pg_temp.falla('e1', $q$with b as (update public.lab_concepto_base set nombre = 'x' returning 1) select to_jsonb(count(*)) from b$q$, 'permission denied');
  perform pg_temp.falla('e1', $q$select to_jsonb(public._lab_concepto_proponer('1b1b0000-0000-4000-8000-0000000000a0'))$q$, 'permission denied');
  perform pg_temp.igual('9 · sin entrar, nada', (select string_agg(p.proname, ' ') from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ '^_?lab_(concepto|formula)' and has_function_privilege('anon', p.oid, 'execute')), null);
  perform pg_temp.igual('9 · la API los conoce', (select string_agg(recurso || ':' || nivel, ' ' order by recurso) from public.conta_acceso_recurso where tipo = 'rpc' and recurso like 'lab\_concepto%'), 'lab_concepto_en:1 lab_concepto_guardar:2 lab_concepto_proponer:2');
end $$;

-- 10 · Con algo guardado por una persona, la vuelta atrás se para
savepoint antes_de_volver;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261227T1300_sywlkz_nom1b_conceptos.down.sql
\set fallo :SQLSTATE
rollback to savepoint antes_de_volver;
\set ON_ERROR_STOP 1
-- 25P02 es «la transacción ya está cortada»: sale solo si algo de la vuelta atrás ha fallado. Sin el freno, aquí llega 00000.
select set_config('prueba.fallo', :'fallo', true) as fallo;
do $$ begin if current_setting('prueba.fallo') <> '25P02' then raise exception 'NOM1b · 10: la vuelta atrás no se ha parado (%)', current_setting('prueba.fallo'); end if; end $$;
\echo NOM1b: todo bien
rollback;

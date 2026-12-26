-- supabase/staging/sql/20261226_azc5lc_cn6_cuadre_sociedades_nuevas_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261226T1000_azc5lc_cn6_cuadre_sociedades_nuevas (CN6 · el cuadre de cada noche, también para las
-- sociedades dadas de alta desde ERP10), con \i dentro de la transacción y ROLLBACK: staging no cambia. En la gestoría del núcleo (semilla K02), todo inventado (T11).
--   1. Una sociedad con su alta «dentro» se cuadra; a medias, anulada, de pruebas, apagada a mano o con libro de ingresos, no.
--   2. Va en su cola y no en la de QBO; la que emite con el plan general, al revés.
--   3. El turno: la lectura a medias primero, luego la que lleva más sin cuadrar; la que cayó espera 20 minutos y a los 6 intentos se deja.
--   4. No llama con otra reservada, ni con un alta leyendo ERP10.
--   5. El correo: la última vuelta dice la que lleva más de tres noches; la que cuadró hace dos, no.
--   6. La pantalla: las del despacho, y solo a quien es de él. Permisos, y la vuelta atrás.

-- sin usuario: las funciones son solo del servicio; la de la pantalla (punto 6) se prueba con las claims de quien no es del despacho, y sus permisos, aparte.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CN6: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
create temp table cn6_antes as
  select t.f, coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261226T1000_azc5lc_cn6_cuadre_sociedades_nuevas' and r.firma = t.f), md5(pg_get_functiondef(t.f::regprocedure))) as huella
    from (values ('public.conta_erp10_cuadre_es_sociedad(uuid)'), ('public.conta_erp10_cuadre_sociedades_pendientes(date)'), ('public.conta_erp10_cuadre_avisar(date, boolean)')) t(f);
\i supabase/migrations/20261226T1000_azc5lc_cn6_cuadre_sociedades_nuevas.sql
\i supabase/migrations/20261226T1000_azc5lc_cn6_cuadre_sociedades_nuevas.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  -- Tres sociedades inventadas, traídas de ERP10.
  x constant uuid := 'c6000000-0000-4000-8000-0000000000a1'; y constant uuid := 'c6000000-0000-4000-8000-0000000000a2'; z constant uuid := 'c6000000-0000-4000-8000-0000000000a3';
  n constant date := (now() at time zone 'Europe/Madrid')::date; v uuid[]; j jsonb; m text; i integer;
begin
  update public.conta_erp10_salida_empresa set encendida = false, es_pruebas = true where company_id <> emp;
  delete from public.conta_erp10_cuadre_reserva;
  insert into public.company (id, account_id, legal_name, trade_name, created_at)
  values (x, a, 'Sociedad Inventada Uno, S.L.', 'Inventada Uno', now() - interval '30 days'), (y, a, 'Sociedad Inventada Dos, S.L.', 'Inventada Dos', now() - interval '30 days'),
         (z, a, 'Sociedad Inventada Tres, S.L.', 'Inventada Tres', now() - interval '30 days');
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre)
  select u.c, a, false, u.k, 8, date '2026-10-01', 'prueba CN6' from (values (x, '99911'), (y, '99912'), (z, '99913')) u(c, k)
  on conflict (company_id) do update set codigo_erp10 = excluded.codigo_erp10, encendida = false;
  update public.conta_erp10_salida_empresa set es_pruebas = false where company_id in (x, y, z);
  insert into public.conta_alta_sociedad (account_id, codigo, orden, inicio, ejercicios, ok_por, ok_por_nombre, ok_texto, company_id, estado, paso)
  select a, u.k, u.o, date '2026-10-01', '{2025,2026}', 'c0e20000-0000-4000-8000-0000000000e1', 'prueba CN6', 'Prueba CN6: adelante con estas.', u.c, 'dentro', 'hecho'
    from (values (x, '99911', 1), (y, '99912', 2), (z, '99913', 3)) u(c, k, o);

  -- 1 · Cuáles
  if not public.conta_erp10_cuadre_es_traida(x) or not public.conta_erp10_cuadre_es_sociedad(x) then raise exception 'PRUEBA CN6 · 1: con el alta dentro, se cuadra.'; end if;
  foreach m in array array['en_curso', 'anulada', 'fallo'] loop
    update public.conta_alta_sociedad set estado = m where company_id = x;
    if public.conta_erp10_cuadre_es_traida(x) then raise exception 'PRUEBA CN6 · 1: con el alta «%», no.', m; end if;
  end loop;
  update public.conta_alta_sociedad set estado = 'dentro' where company_id = x;
  update public.conta_erp10_salida_empresa set es_pruebas = true where company_id = x;
  if public.conta_erp10_cuadre_es_traida(x) then raise exception 'PRUEBA CN6 · 1: la de pruebas, no.'; end if;
  update public.conta_erp10_salida_empresa set es_pruebas = false where company_id = x;
  insert into public.conta_erp10_cuadre_sociedad_ajuste (company_id, account_id, se_cuadra, motivo) values (x, a, false, 'Prueba CN6');
  if public.conta_erp10_cuadre_es_traida(x) then raise exception 'PRUEBA CN6 · 1: apagada a mano, no.'; end if;
  -- Y puesta a mano sin alta (como Frango), sí, con el día de sus facturas.
  update public.conta_erp10_cuadre_sociedad_ajuste set se_cuadra = true, facturas_desde = date '2026-10-01' where company_id = x;
  update public.conta_alta_sociedad set company_id = null where company_id = x;
  if public.conta_erp10_cuadre_sociedad_opciones(x) <> '{"traida": true, "facturas_desde": "2026-10-01"}'::jsonb then raise exception 'PRUEBA CN6 · 1: a mano, sí: %', public.conta_erp10_cuadre_sociedad_opciones(x); end if;
  insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo) values (x, a, 'plan_general');
  if public.conta_erp10_cuadre_es_traida(x) then raise exception 'PRUEBA CN6 · 1: la que tiene su libro de ingresos va por su camino.'; end if;
  delete from public.conta_erp10_libro_ingresos where company_id = x;
  if public.conta_erp10_cuadre_sociedad_opciones(y) <> '{"traida": true, "facturas_desde": null}'::jsonb then raise exception 'PRUEBA CN6 · 1: sin ajuste, todas sus facturas.'; end if;
  raise notice 'PRUEBA CN6 · 1 OK';

  -- 2 · Cada una en su cola
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre)
  values (emp, a, true, '99901', 8, '2026-11-01', 'prueba CN6') on conflict (company_id) do update set encendida = true, codigo_erp10 = excluded.codigo_erp10;
  update public.conta_erp10_salida_empresa set es_pruebas = false where company_id = emp;
  insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo) values (emp, a, 'plan_general') on conflict (company_id) do update set modo = 'plan_general';
  insert into public.party (id, account_id, name, tax_id) values ('c6000000-0000-4000-8000-0000000000b1', a, 'Cliente de Prueba CN6, S.L.', 'CN6E00000');
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, customer, base, tax, total)
  values ('c6000000-0000-4000-8000-0000000000c1', a, emp, 'emitida', 'factura', 'automatica', 'CN6E', 2026, 1, 'CN6E/1', '2026-12-04', 'c6000000-0000-4000-8000-0000000000b1', '{"nif": " "}', 100, 21, 121);
  delete from public.conta_erp10_cuadre where company_id in (emp, x, y, z);
  select array_agg(company_id) into v from public.conta_erp10_cuadre_sociedades_pendientes(n);
  if v is distinct from array[emp] then raise exception 'PRUEBA CN6 · 2: en la cola de las 03:00, solo la que emite: %', v; end if;
  select array_agg(company_id) into v from public.conta_erp10_cuadre_traidas_pendientes(n);
  if v is distinct from array[x, y, z] then raise exception 'PRUEBA CN6 · 2: en la de las 00:00, solo las traídas: %', v; end if;
  raise notice 'PRUEBA CN6 · 2 OK';

  -- 3 · El turno
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, estado, ejercicios, niveles, recuentos, motivo, intento, empezado_en, terminado_en)
  select a, u.c, u.d, 'noche', u.e, '{2025,2026}', '{1}', '{}', case when u.e = 'no_se_pudo' then 'Prueba CN6' end, 1, now() - interval '1 day', now() - interval '1 day' from (values (x, n - 1, 'cuadra'), (y, n - 2, 'cuadra'), (z, n - 2, 'no_se_pudo')) u(c, d, e);
  select array_agg(company_id) into v from (select * from public.conta_erp10_cuadre_traidas_pendientes(n)) q;
  if v is distinct from array[z, y, x] then raise exception 'PRUEBA CN6 · 3: la que nunca ha cuadrado, y la que lleva más: %', v; end if;
  perform public.conta_erp10_cuadre_sociedad_mes_guardar(x, 'noche', n, '{"desde": "2026-01-01", "hasta": "2026-12-31", "leidoEn": "2026-12-26T00:01:00Z"}');
  select array_agg(company_id) into v from (select * from public.conta_erp10_cuadre_traidas_pendientes(n)) q;
  if v is distinct from array[x, z, y] then raise exception 'PRUEBA CN6 · 3: la que está a medias se acaba antes: %', v; end if;
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, estado, ejercicios, niveles, recuentos, motivo, intento, empezado_en, terminado_en)
  values (a, z, n, 'noche', 'no_se_pudo', '{2026}', '{1}', '{}', 'Prueba CN6', 1, now() - interval '6 minutes', now() - interval '5 minutes'),
         (a, y, n, 'noche', 'cuadra', '{2026}', '{1}', '{}', null, 1, now() - interval '6 minutes', now() - interval '5 minutes');
  select array_agg(company_id) into v from public.conta_erp10_cuadre_traidas_pendientes(n);
  if v is distinct from array[x] then raise exception 'PRUEBA CN6 · 3: la que acaba de caer espera y la que cuadró no vuelve: %', v; end if;
  update public.conta_erp10_cuadre set terminado_en = now() - interval '21 minutes' where company_id = z and noche = n;
  select array_agg(company_id) into v from (select * from public.conta_erp10_cuadre_traidas_pendientes(n)) q;
  if v is distinct from array[x, z] then raise exception 'PRUEBA CN6 · 3: a los 20 minutos vuelve, detrás: %', v; end if;
  update public.conta_erp10_cuadre set intento = 6 where company_id = z and noche = n;
  if exists (select 1 from public.conta_erp10_cuadre_traidas_pendientes(n) where company_id = z) then raise exception 'PRUEBA CN6 · 3: a los seis intentos se deja para mañana.'; end if;
  raise notice 'PRUEBA CN6 · 3 OK';

  -- 4 · Una lectura de ERP10 cada vez (en local y en la transacción no hay a quién llamar: se mira que no llega a intentarlo)
  j := public.conta_erp10_cuadre_sociedad_reservar(x);
  if j ->> 'company_id' is distinct from x::text then raise exception 'PRUEBA CN6 · 4: una traída se puede reservar: %', j; end if;
  if public.conta_erp10_cuadre_traidas_despertar(true) then raise exception 'PRUEBA CN6 · 4: con una reservada no se llama.'; end if;
  perform public.conta_erp10_cuadre_liberar(x);
  update public.conta_alta_sociedad set estado = 'en_curso', reservada_en = now() where company_id = z;
  if public.conta_erp10_cuadre_traidas_despertar(true) then raise exception 'PRUEBA CN6 · 4: con un alta leyendo ERP10, tampoco.'; end if;
  update public.conta_alta_sociedad set estado = 'dentro', reservada_en = null where company_id = z;
  raise notice 'PRUEBA CN6 · 4 OK';

  -- 5 · El correo de la última vuelta
  delete from public.conta_erp10_cuadre where company_id in (x, y, z);
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, estado, ejercicios, niveles, recuentos, intento, empezado_en, terminado_en)
  values (a, x, n - 2, 'noche', 'cuadra', '{2026}', '{1}', '{}', 1, now() - interval '2 days', now() - interval '2 days'),
         (a, y, n - 4, 'noche', 'cuadra', '{2026}', '{1}', '{}', 1, now() - interval '4 days', now() - interval '4 days');
  delete from public.system_alert_queue where debounce_kind like 'cuadre_erp10-%';
  if (public.conta_erp10_cuadre_avisar(n, false) ->> 'enviado')::boolean then raise exception 'PRUEBA CN6 · 5: con la de las 03:00 por cuadrar, todavía no.'; end if;
  j := public.conta_erp10_cuadre_avisar(n, true);
  select q.message::text into m from public.system_alert_queue q where q.debounce_kind = 'cuadre_erp10-' || to_char(n, 'YYYY-MM-DD');
  if m is null or m not like '%• 2 sociedades de ERP10 llevan más de tres noches sin cuadrar: Inventada Dos, Inventada Tres.%' or m like '%Inventada Uno%' then
    raise exception 'PRUEBA CN6 · 5: dice las dos que llevan más de tres noches, y no la otra: % %', j, m; end if;
  raise notice 'PRUEBA CN6 · 5 OK';

  -- 6 · La pantalla
  select array_agg(company_id order by company_id) into v from public.conta_erp10_cuadre_sociedades(a);
  if v is distinct from array[x, y, z] then raise exception 'PRUEBA CN6 · 6: las tres del despacho: %', v; end if;
  perform set_config('request.jwt.claims', '{"sub":"c6000000-0000-4000-8000-0000000000ff","role":"authenticated"}', true);
  begin
    perform public.conta_erp10_cuadre_sociedades(a); i := 1;
  exception when insufficient_privilege then i := 0; end;
  if i = 1 then raise exception 'PRUEBA CN6 · 6: quien no es del despacho no las ve.'; end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.conta_erp10_cuadre_es_traida(uuid)', 'public.conta_erp10_cuadre_sociedad_opciones(uuid)', 'public.conta_erp10_cuadre_traidas_pendientes(date)', 'public.conta_erp10_cuadre_traidas_despertar(boolean)',
                           'public.conta_erp10_cuadre_es_sociedad(uuid)', 'public.conta_erp10_cuadre_sociedades_pendientes(date)', 'public.conta_erp10_cuadre_avisar(date, boolean)'] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') or not has_function_privilege('service_role', f, 'execute') then raise exception 'PRUEBA CN6 · 6: % es solo del servicio.', f; end if;
  end loop;
  if has_function_privilege('anon', 'public.conta_erp10_cuadre_sociedades(uuid)', 'execute') or not has_function_privilege('authenticated', 'public.conta_erp10_cuadre_sociedades(uuid)', 'execute') then raise exception 'PRUEBA CN6 · 6: las de la pantalla, con sesión.'; end if;
  if has_table_privilege('anon', 'public.conta_erp10_cuadre_sociedad_ajuste', 'select') or has_table_privilege('authenticated', 'public.conta_erp10_cuadre_sociedad_ajuste', 'insert') then raise exception 'PRUEBA CN6 · 6: el ajuste solo se lee.'; end if;
end $$;
\i supabase/vuelta-atras/20261226T1000_azc5lc_cn6_cuadre_sociedades_nuevas.down.sql
do $$ begin
  if exists (select 1 from cn6_antes t where md5(pg_get_functiondef(t.f::regprocedure)) is distinct from t.huella) then raise exception 'PRUEBA CN6 · 6: la vuelta atrás tiene que dejar las tres como estaban.'; end if;
  if to_regprocedure('public.conta_erp10_cuadre_es_traida(uuid)') is not null or to_regclass('public.conta_erp10_cuadre_sociedad_ajuste') is not null then raise exception 'PRUEBA CN6 · 6: y quitar lo nuevo.'; end if;
  raise notice 'PRUEBA CN6: comprobaciones en verde';
end $$;
rollback;

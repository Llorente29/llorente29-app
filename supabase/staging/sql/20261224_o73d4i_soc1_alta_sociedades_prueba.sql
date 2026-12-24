-- supabase/staging/sql/20261224_o73d4i_soc1_alta_sociedades_prueba.sql
--
-- PRUEBA de SOC1 (20261224T1100_o73d4i_soc1_alta_sociedades.sql). Todo dentro de una transacción que se deshace. Datos inventados.
-- Una sociedad inventada entra de punta a punta como lo hará SOC2: cola → turno → lectura por páginas → comprobar → empresa inactiva → ejercicios
-- cargados, comparados y dados por buenos → lo nuevo desde el día de inicio → activa, con el mismo saldo en cada cuenta.
--   1 · se aplica dos veces, permisos, y una carga a mano sin fichero sigue sin compararse
--   2 · la cola: solo un administrador, todas o ninguna
--   3 · el turno: uno a la vez, el caducado ya no escribe, y con un autónomo por entrar no se da
--   4 · la lectura: la página que no toca, un mes a medias, un asiento repetido, un descuadre de un céntimo, sin facturas, sin nada, cuentas de fuera
--   5 · la empresa: inactiva y con su día de inicio
--   6 · los libros: cargar, comparar, dar por bueno, lo nuevo
--   7 · activar: con un céntimo de diferencia, con una factura de menos o con ERP10 cambiado, no; igual, sí
--   8 · una persona física con el plan general, a medias: la vuelta atrás se para, y anular la elimina entera
--   8b · releer tiene tope, el freno, seguir y anular
--   9 · la vuelta atrás
--
-- sin usuario: lo del servidor se llama como service_role; la cola, como «authenticated» (2 y 8), dentro del bloque.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA SOC1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA SOC1: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;
set local statement_timeout = '180s';

-- 1 ─────────────────────────────────────────────────────────────────────────────────────
create temp table _s1f on commit drop as
  select coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261224T1100_o73d4i_soc1_alta_sociedades' and r.firma = 'public._conta_traer_comparar(uuid)'),
                  md5(pg_get_functiondef('public._conta_traer_comparar(uuid)'::regprocedure))) as antes, null::text as despues;
\i supabase/migrations/20261224T1100_o73d4i_soc1_alta_sociedades.sql
update _s1f set despues = md5(pg_get_functiondef('public._conta_traer_comparar(uuid)'::regprocedure));
\i supabase/migrations/20261224T1100_o73d4i_soc1_alta_sociedades.sql
do $$ declare f record; begin
  if md5(pg_get_functiondef('public.conta_alta_bloque_reservar(timestamptz)'::regprocedure)) = (select r.huella from public.funcion_respaldo r where r.migracion = '20261224T1100_o73d4i_soc1_alta_sociedades' and r.firma like 'public.conta_alta_bloque_reservar%') then
    raise exception 'PRUEBA SOC1 · 1: la de los autónomos no cambia.'; end if;
  if exists (select 1 from _s1f where despues = antes or despues <> md5(pg_get_functiondef('public._conta_traer_comparar(uuid)'::regprocedure))) then
    raise exception 'PRUEBA SOC1 · 1: no cambia comparar, o la segunda vez la vuelve a cambiar.';
  end if;
  for f in select p.oid::regprocedure::text firma, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ '^_?conta_alta_sociedad_' loop
    if has_function_privilege('anon', f.firma, 'execute') then raise exception 'PRUEBA SOC1 · 1: % se puede llamar sin sesión.', f.firma; end if;
    if has_function_privilege('authenticated', f.firma, 'execute') <> (f.proname in ('conta_alta_sociedad_crear', 'conta_alta_sociedad_seguir', 'conta_alta_sociedad_anular')) then
      raise exception 'PRUEBA SOC1 · 1: % con sesión, al revés de lo que toca.', f.firma; end if;
    if f.proname !~ '^_' and not has_function_privilege('service_role', f.firma, 'execute') then raise exception 'PRUEBA SOC1 · 1: el servidor no puede llamar a %.', f.firma; end if;
  end loop;
  if has_table_privilege('authenticated', 'public.conta_alta_sociedad_pagina', 'select') or has_table_privilege('authenticated', 'public.conta_alta_sociedad', 'insert')
     or has_table_privilege('anon', 'public.conta_alta_sociedad', 'select') then raise exception 'PRUEBA SOC1 · 1: las tablas se leen o se escriben de más.'; end if;
  raise notice 'PRUEBA SOC1 · 1: dos veces y permisos. OK';
end $$;

-- Lo inventado: tres sociedades (dos con el mismo N.I.F.) y una persona en la lista de ERP10 del despacho, y un autónomo.
insert into public.conta_despacho_empresa (account_id, codigo, erp10)
select 'd5ac0000-0000-4000-8000-0000000000a0', x.codigo, jsonb_build_object('nif', x.nif, 'nombre', 'SOCIEDAD INVENTADA SOC1 ' || x.codigo, 'comercial', '', 'poblacion', 'Madrid', 'provincia', 'Madrid', 'contabilidad', x.lleva)
  from (values ('99201', 'B00000000', 'general'), ('99202', '00000000T', 'general'), ('99203', 'B00000000', 'general'), ('99204', 'A00000000', 'general'),
               ('99209', '00000000T', 'estimacion')) x(codigo, nif, lleva);

create temp table _t (k text primary key, v text) on commit drop;
grant all on _t to public;
-- Las nueve de la noche de hoy en Madrid: siempre en ventana.
insert into _t values ('ahora', ((((now() at time zone 'Europe/Madrid')::date + time '21:00') at time zone 'Europe/Madrid'))::text);
create function pg_temp.t(p text) returns text language sql as $f$ select v from pg_temp._t where k = p $f$;
create function pg_temp.pon(p text, q text) returns void language sql as $f$ insert into pg_temp._t values (p, q) on conflict (k) do update set v = q $f$;
create function pg_temp.reserva() returns jsonb language sql as $f$ select public.conta_alta_sociedad_reservar((select v from pg_temp._t where k = 'ahora')::timestamptz) $f$;
-- Lo que la prueba toca a mano en las tablas, como dueño.
create function pg_temp.a_mano(p_sql text) returns void language plpgsql security definer as $f$ begin execute p_sql; end $f$;
-- Que falle, y con ese aviso (hint) o ese código.
create function pg_temp.falla(p_sql text, p_que text) returns void language plpgsql as $f$
declare v_hint text; v_estado text; v_msg text;
begin
  begin execute p_sql;
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint, v_estado = returned_sqlstate, v_msg = message_text;
    if p_que in (v_hint, v_estado) then return; end if;
    raise exception 'PRUEBA SOC1: «%» debía fallar por %, y falla por % % %', p_sql, p_que, v_estado, v_hint, v_msg;
  end;
  raise exception 'PRUEBA SOC1: «%» debía fallar por %, y ha pasado.', p_sql, p_que;
end $f$;

-- Un asiento como lo guarda la lectura (erp10Traer.ts: ApunteT), en céntimos. p_l: [[cuenta, debe, haber], …]
create function pg_temp.pag(p_serie text, p_doc text, p_fecha date, p_l jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('serie', p_serie, 'documento', p_doc, 'fecha', to_char(p_fecha, 'YYYYMMDD')::int, 'lineas',
    (select jsonb_agg(jsonb_build_object('cuenta', l->>0, 'concepto', 'Inventado SOC1', 'debe', (l->>1)::int, 'haber', (l->>2)::int) order by o) from jsonb_array_elements(p_l) with ordinality q(l, o))) $f$;
create function pg_temp.recibida(p_doc text, p_fecha date, p_base int) returns jsonb language sql as $f$
  select pg_temp.pag('2', p_doc, p_fecha, jsonb_build_array(jsonb_build_array('62900000', p_base, 0), jsonb_build_array('47200000', round(p_base * 0.21), 0), jsonb_build_array('41000911', 0, p_base + round(p_base * 0.21)))) $f$;
create function pg_temp.emitida(p_doc text, p_fecha date, p_base int) returns jsonb language sql as $f$
  select pg_temp.pag('1', p_doc, p_fecha, jsonb_build_array(jsonb_build_array('43000921', p_base + round(p_base * 0.21), 0), jsonb_build_array('70500000', 0, p_base), jsonb_build_array('47700000', 0, round(p_base * 0.21)))) $f$;
-- Los mismos asientos en la forma de la carga (la que hace leerCarga): con su IVA y su factura.
create function pg_temp.datos(p_filas jsonb) returns jsonb language sql as $f$
  with a as (select f, (f->>'serie') || '.' || (f->>'documento') clave, to_char(to_date(f->>'fecha', 'YYYYMMDD'), 'YYYY-MM-DD') fecha,
      (select sum((l->>'debe')::int - (l->>'haber')::int) from jsonb_array_elements(f->'lineas') l where l->>'cuenta' in ('62900000', '64300000', '70500000')) base,
      (select sum((l->>'debe')::int - (l->>'haber')::int) from jsonb_array_elements(f->'lineas') l where l->>'cuenta' in ('47200000', '47700000')) cuota
    from jsonb_array_elements(p_filas) f)
  select jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[8]'::jsonb,
    'asientos', (select jsonb_agg(jsonb_build_object('clave', clave, 'serie', f->>'serie', 'documento', f->>'documento', 'fecha', fecha, 'concepto', 'Inventado SOC1', 'apuntesLeidos', jsonb_array_length(f->'lineas'),
        'apuntes', (select jsonb_agg((l || case when cuota <> 0 and l->>'cuenta' in ('47200000', '47700000')
                                  then jsonb_build_object('iva', jsonb_build_object('tipo', 21, 'base', abs(base), 'libro', case when l->>'cuenta' = '47200000' then 'received' else 'issued' end)) else '{}'::jsonb end) order by o)
                      from jsonb_array_elements(f->'lineas') with ordinality q(l, o))) order by fecha, clave) from a),
    'facturas', (select coalesce(jsonb_agg(jsonb_build_object('libro', case when base > 0 then 'recibidas' else 'emitidas' end, 'numero', 'S1-' || (f->>'documento'), 'serie', 'S1', 'numeroSolo', f->>'documento', 'fecha', fecha,
        'nif', 'B00000000', 'nombre', 'INVENTADO', 'tramos', jsonb_build_array(jsonb_build_object('base', abs(base), 'tipo', 21, 'cuota', abs(cuota))), 'base', abs(base), 'cuota', abs(cuota), 'total', abs(base + cuota),
        'retencion', null, 'asiento', clave || '|' || fecha, 'pendiente', abs(base + cuota))), '[]') from a where cuota <> 0),
    'cuentas', (select jsonb_agg(jsonb_build_object('codigo', c, 'nombre', n)) from (values ('41000911', 'PROVEEDOR INVENTADO SOC1'), ('43000921', 'CLIENTE INVENTADO SOC1'), ('62900000', 'Otros servicios'), ('64300000', 'Aportaciones a planes de pensiones'), ('47200000', 'IVA soportado'),
        ('47700000', 'IVA repercutido'), ('70500000', 'Prestaciones de servicios'), ('57200000', 'Banco'), ('10000000', 'Capital')) y(c, n)
        where c ~ '^4[13]' or exists (select 1 from jsonb_array_elements(p_filas) f, jsonb_array_elements(f->'lineas') l where l->>'cuenta' = c)),
    'terceros', jsonb_build_array(jsonb_build_object('clase', 'proveedor', 'codigo', '41000911', 'nombre', 'PROVEEDOR INVENTADO SOC1', 'nombreComercial', '', 'nif', 'B00000000'),
        jsonb_build_object('clase', 'cliente', 'codigo', '43000921', 'nombre', 'CLIENTE INVENTADO SOC1', 'nombreComercial', '', 'nif', 'B00000000')),
    'aprendido', '[]'::jsonb, 'pendientesNoExactos', '[]'::jsonb, 'raros', '[]'::jsonb, 'sumas', '[]'::jsonb, 'inmovilizado', null, 'frases', '[]'::jsonb) $f$;
-- Lo que ERP10 cuenta de unas filas: líneas de cada mes.
create function pg_temp.resumen(p_filas jsonb) returns jsonb language sql as $f$
  select jsonb_agg(jsonb_build_object('ejercicio', left(m, 4), 'mes', substr(m, 5, 2)::int::text, 'tipo', 'N', 'nombre', '', 'lineas', n)) from (
    select left(f->>'fecha', 6) m, sum(jsonb_array_length(f->'lineas')) n from jsonb_array_elements(p_filas) f group by 1) x $f$;
-- Las facturas de unas filas, como las guarda la lectura: las que llevan IVA.
create function pg_temp.facturas(p_filas jsonb) returns jsonb language sql as $f$
  select coalesce(jsonb_agg(jsonb_build_object('serie', f->>'serie', 'documento', f->>'documento', 'fecha', f->'fecha')), '[]') from jsonb_array_elements(coalesce(p_filas, '[]')) f
   where exists (select 1 from jsonb_array_elements(f->'lineas') l where l->>'cuenta' in ('47200000', '47700000')) $f$;
-- Lee entera una sociedad que tiene el turno: las cuentas y, de cada mes, los asientos y las facturas, una página de cada.
create function pg_temp.lee(p_item uuid, p_turno uuid, p_nif text, p_filas jsonb, p_resumen jsonb default null, p_con_facturas boolean default true) returns void language plpgsql as $f$
declare v_partes jsonb; v_q jsonb; v_mes text; i int; v_de_mes jsonb;
begin
  perform public.conta_alta_sociedad_empezar(p_item, p_turno, coalesce(p_resumen, pg_temp.resumen(p_filas)), jsonb_build_object('nif', p_nif, 'nombre', 'SOCIEDAD INVENTADA SOC1', 'digitosPlan', 8));
  select jsonb_agg(jsonb_build_object('que', q, 'mes', m, 'pagina', 0) order by m, q) into v_partes
    from (select distinct to_char(to_date(f->>'fecha', 'YYYYMMDD'), 'YYYY-MM') m from jsonb_array_elements(p_filas) f) x, unnest(case when p_con_facturas then array['apuntes', 'facturas'] else array['apuntes'] end) q;
  perform public.conta_alta_sociedad_pagina_guardar(p_item, p_turno, jsonb_build_object('que', 'subcuentas', 'mes', '', 'ejercicio', '2026', 'pagina', 0, 'filas',
    (select jsonb_agg(jsonb_build_object('codigo', c, 'nombre', c)) from unnest(array['41000911', '43000921', '62900000', '64300000', '47200000', '47700000', '70500000', '57200000', '10000000', '99900000']) c)), v_partes->0);
  for i in 0..coalesce(jsonb_array_length(v_partes), 0) - 1 loop
    v_q := v_partes->i; v_mes := v_q->>'mes';
    select jsonb_agg(f) into v_de_mes from jsonb_array_elements(p_filas) f where to_char(to_date(f->>'fecha', 'YYYYMMDD'), 'YYYY-MM') = v_mes;
    perform public.conta_alta_sociedad_pagina_guardar(p_item, p_turno, v_q || jsonb_build_object('ejercicio', left(v_mes, 4),
        'filas', case v_q->>'que' when 'apuntes' then v_de_mes else pg_temp.facturas(v_de_mes) end), v_partes->(i + 1));
  end loop;
end $f$;

-- 2 ─────────────────────────────────────────────────────────────────────────────────────
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a2","role":"authenticated"}';
set local role authenticated;
do $$ begin
  perform pg_temp.falla($q$select public.conta_alta_sociedad_crear('d5ac0000-0000-4000-8000-0000000000a0', array['99201'], 'x')$q$, '42501');
  if exists (select 1 from public.conta_alta_sociedad) then raise exception 'PRUEBA SOC1 · 2: la encargada ve la cola.'; end if;
end $$;
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
do $$ declare r jsonb; d constant text := $q$select public.conta_alta_sociedad_crear('d5ac0000-0000-4000-8000-0000000000a0', array[%s], 'Dar de alta las de prueba', '{"99202":"directa_normal"}')$q$; begin
  perform pg_temp.falla(format(d, $q$'99201', '99209'$q$), '23514');   -- lleva estimación
  perform pg_temp.falla(format(d, $q$'99201', '99999'$q$), '23514');   -- no está en la lista
  perform pg_temp.falla(format(d, $q$'99201', '99201'$q$), '22023');   -- repetida
  perform pg_temp.falla(format(d, $q$'99201', '99203'$q$), '23514');   -- el mismo N.I.F.
  perform pg_temp.falla($q$select public.conta_alta_sociedad_crear('d5ac0000-0000-4000-8000-0000000000a0', array['99201', '99202'], 'x')$q$, '23514');   -- una persona sin régimen
  if exists (select 1 from public.conta_alta_sociedad) then raise exception 'PRUEBA SOC1 · 2: ha entrado alguna con las malas.'; end if;
  r := public.conta_alta_sociedad_crear('d5ac0000-0000-4000-8000-0000000000a0', array['99201', '99202'], 'Dar de alta las de prueba', '{"99202":"directa_normal"}');
  if (r->>'en_cola')::int <> 2 or (select count(*) from public.conta_alta_sociedad) <> 2 or (select regimen from public.conta_alta_sociedad where codigo = '99202') is distinct from 'directa_normal' then
    raise exception 'PRUEBA SOC1 · 2: no están las dos: %', r; end if;
  perform pg_temp.falla(format(d, $q$'99201'$q$), '23514');            -- ya en la cola
  perform pg_temp.pon('inicio', r->>'inicio');
  raise notice 'PRUEBA SOC1 · 2: la cola: %. OK', r;
end $$;
reset role;
do $$ begin
  if public._conta_alta_sociedad_inicio('2026-12-24') <> '2026-10-01' or public._conta_alta_sociedad_inicio('2027-01-30') <> '2026-10-01' or public._conta_alta_sociedad_inicio('2027-01-31') <> '2027-01-01' then
    raise exception 'PRUEBA SOC1 · 2: el día de inicio no es el del trimestre en plazo.'; end if;
end $$;

-- 3 ─────────────────────────────────────────────────────────────────────────────────────
set local request.jwt.claims = '{"role":"service_role"}';
set local role service_role;
do $$ declare a jsonb; b jsonb; begin
  -- En febrero de 2027, el día de inicio y los ejercicios son otros. Y se vuelve a hoy.
  a := public.conta_alta_sociedad_reservar('2027-02-05 21:00+01');
  if a->>'inicio' <> '2027-01-01' or a->>'ejercicios' <> '["2026", "2027"]' then raise exception 'PRUEBA SOC1 · 3: el día de inicio se queda en el de la cola: %', a; end if;
  perform public.conta_alta_sociedad_apuntar((a->>'item_id')::uuid, (a->>'turno')::uuid);
  a := pg_temp.reserva();
  if a->>'inicio' <> pg_temp.t('inicio') then raise exception 'PRUEBA SOC1 · 3: el día de inicio no es el de hoy: %', a; end if;
  perform public.conta_alta_sociedad_sigo((a->>'item_id')::uuid, (a->>'turno')::uuid);
  perform pg_temp.a_mano(format('update public.conta_alta_sociedad set reservada_en = %L where estado = ''en_curso''', pg_temp.t('ahora')));
  if a->>'codigo' <> '99201' or a->>'paso' <> 'leer' then raise exception 'PRUEBA SOC1 · 3: no da el turno a la primera: %', a; end if;
  if pg_temp.reserva() is not null then raise exception 'PRUEBA SOC1 · 3: dos turnos a la vez.'; end if;
  -- Diez minutos sin decir nada: el turno pasa a otra pasada y la primera ya no escribe.
  perform pg_temp.a_mano('update public.conta_alta_sociedad set reservada_en = reservada_en - interval ''10 minutes'' where estado = ''en_curso''');
  b := pg_temp.reserva();
  if b->>'item_id' is distinct from a->>'item_id' or b->>'turno' = a->>'turno' or (b->>'intentos')::int <> 1 then raise exception 'PRUEBA SOC1 · 3: el turno caducado no se da otra vez: %', b; end if;
  perform pg_temp.falla(format('select public.conta_alta_sociedad_apuntar(%L, %L)', a->>'item_id', a->>'turno'), 'sin_turno');
  perform public.conta_alta_sociedad_apuntar((b->>'item_id')::uuid, (b->>'turno')::uuid);
end $$;
reset role;
-- Con un autónomo por entrar, ERP10 es suyo.
do $$ declare v_lote uuid; begin
  insert into public.conta_alta_bloque (account_id, n_items, estado, ok_por, ok_por_nombre, ok_texto) values ('d5ac0000-0000-4000-8000-0000000000a0', 1, 'en_marcha', 'd5ac0000-0000-4000-8000-0000000000a1', 'Prueba', 'Prueba') returning id into v_lote;
  insert into public.conta_alta_bloque_item (lote_id, account_id, codigo, regimen, orden, leido_en) values (v_lote, 'd5ac0000-0000-4000-8000-0000000000a0', '99209', 'simplificada', 1, now());
  if pg_temp.reserva() is not null then raise exception 'PRUEBA SOC1 · 3: da el turno con un autónomo esperando.'; end if;
  -- Y al revés: con una sociedad leyéndose, el autónomo espera.
  insert into public.conta_semaforo_autonomo (account_id, codigo, nombre, nif, tipo_contabilidad, lectura, leido_en) values ('d5ac0000-0000-4000-8000-0000000000a0', '99209', 'PRUEBA SOC1', '00000000T', 1, '{}', now());
  update public.conta_alta_sociedad set estado = 'en_curso', reservada_en = pg_temp.t('ahora')::timestamptz where codigo = '99201';
  if public.conta_alta_bloque_reservar(pg_temp.t('ahora')::timestamptz) is not null then raise exception 'PRUEBA SOC1 · 3: da turno a un autónomo con una sociedad leyéndose.'; end if;
  update public.conta_alta_sociedad set estado = 'pendiente', reservada_en = null where codigo = '99201';
  if public.conta_alta_bloque_reservar(pg_temp.t('ahora')::timestamptz)->>'codigo' is distinct from '99209' then raise exception 'PRUEBA SOC1 · 3: el autónomo no recibe su turno.'; end if;
  delete from public.conta_alta_bloque where id = v_lote;
  delete from public.conta_semaforo_autonomo where codigo = '99209' and nombre = 'PRUEBA SOC1';
  raise notice 'PRUEBA SOC1 · 3: el turno. OK';
end $$;

-- 4 ─────────────────────────────────────────────────────────────────────────────────────
-- Cuatro asientos antes del día de inicio (dos del año anterior) y dos después. El de apertura lleva una línea sin cuenta y a cero, como las da ERP10.
do $$ declare i date := pg_temp.t('inicio')::date; begin
  perform pg_temp.pon('filas', jsonb_build_array(
    pg_temp.pag('0', '1', make_date(extract(year from i)::int - 1, 1, 1), '[["57200000",300000,0],["10000000",0,300000],["",0,0]]'),
    pg_temp.recibida('9201', make_date(extract(year from i)::int - 1, 5, 12), 10000),
    pg_temp.emitida('9202', i - 40, 50000), pg_temp.recibida('9203', i - 1, 7000),
    pg_temp.emitida('9204', i, 20000), pg_temp.recibida('9205', i + 20, 3000))::text);
end $$;
set local role service_role;
do $$ declare a jsonb := pg_temp.reserva(); i uuid := (a->>'item_id')::uuid; t uuid := (a->>'turno')::uuid; f jsonb := pg_temp.t('filas')::jsonb; r jsonb; v text; begin
  perform pg_temp.falla(format('select public.conta_alta_sociedad_empezar(%L, %L, %L, %L)', i, t, '[]', '{"nif":"A00000000","nombre":"X","digitosPlan":8}'), 'nif_distinto');
  perform pg_temp.falla(format('select public.conta_alta_sociedad_empezar(%L, %L, %L, %L)', i, t, '[]', '{"nif":"B00000000","nombre":"X","digitosPlan":0}'), 'sin_plan');
  perform pg_temp.falla(format('select public.conta_alta_sociedad_empezar(%L, %L, %L, %L)', i, t, '[{"ejercicio":"2019","mes":"5","lineas":3}]', '{"nif":"B00000000","nombre":"X","digitosPlan":8}'), 'ejercicio_partido');
  perform public.conta_alta_sociedad_empezar(i, t, pg_temp.resumen(f), '{"nif":"B00000000","nombre":"X","digitosPlan":8}');
  perform pg_temp.falla(format('select public.conta_alta_sociedad_pagina_guardar(%L, %L, %L, null)', i, t, '{"que":"apuntes","mes":"2026-01","ejercicio":"2026","pagina":0,"filas":[]}'), 'paso');
  perform pg_temp.falla(format('select public.conta_alta_sociedad_comprobar(%L, %L)', i, t), 'paso');
  -- Un mes con menos líneas de las que cuenta ERP10.
  perform pg_temp.lee(i, t, 'B00000000', f - 1, pg_temp.resumen(f));
  r := public.conta_alta_sociedad_comprobar(i, t);
  if r->>'causa' is distinct from 'lectura_cambiada' or jsonb_array_length(r->'meses_mal') <> 1 then raise exception 'PRUEBA SOC1 · 4: no ve el mes a medias: %', r; end if;
  -- El mismo asiento dos veces, aunque las líneas cuadren con el resumen.
  perform pg_temp.lee(i, t, 'B00000000', f || jsonb_build_array(f->1));
  r := public.conta_alta_sociedad_comprobar(i, t);
  if r->>'causa' is distinct from 'lectura_cambiada' or (r->>'repetidos')::int <> 2 then raise exception 'PRUEBA SOC1 · 4: no ve el repetido: %', r; end if;
  -- Un céntimo de diferencia.
  perform pg_temp.lee(i, t, 'B00000000', jsonb_set(f, '{1,lineas,0,debe}', '10001'));
  r := public.conta_alta_sociedad_comprobar(i, t);
  if r->>'causa' is distinct from 'descuadrada' or (r->>'descuadrados')::int <> 1 or (r->>'descuadre_mayor')::numeric <> 1 then raise exception 'PRUEBA SOC1 · 4: no ve el céntimo: %', r; end if;
  raise notice 'PRUEBA SOC1 · 4: %', r->>'texto';
  perform pg_temp.falla(format('select public.conta_alta_sociedad_empresa(%L, %L)', i, t), 'paso');
  -- Un importe en una línea sin cuenta.
  perform pg_temp.lee(i, t, 'B00000000', jsonb_set(f, '{1,lineas,0,cuenta}', '""'));
  r := public.conta_alta_sociedad_comprobar(i, t);
  if r->>'causa' is distinct from 'sin_cuenta' then raise exception 'PRUEBA SOC1 · 4: no ve la línea sin cuenta: %', r; end if;
  -- Sin las facturas de cada mes, sin ningún asiento, con una cuenta que no está en su plan o que no cuelga del oficial.
  perform pg_temp.lee(i, t, 'B00000000', f, null, false);
  r := public.conta_alta_sociedad_comprobar(i, t);
  if r->>'causa' is distinct from 'lectura_cambiada' or jsonb_array_length(r->'meses_sin_facturas') < 4 then raise exception 'PRUEBA SOC1 · 4: no ve que faltan las facturas: %', r; end if;
  perform pg_temp.lee(i, t, 'B00000000', '[]', '[]');
  r := public.conta_alta_sociedad_comprobar(i, t);
  if r->>'causa' is distinct from 'sin_movimientos' then raise exception 'PRUEBA SOC1 · 4: vacía, y pasa: %', r; end if;
  foreach v in array array['62900001', '99900000'] loop
    perform pg_temp.lee(i, t, 'B00000000', jsonb_set(f, '{1,lineas,0,cuenta}', to_jsonb(v)));
    r := public.conta_alta_sociedad_comprobar(i, t);
    if r->>'causa' is distinct from 'cuenta_fuera' or r->'cuentas_fuera' <> jsonb_build_array(v) then raise exception 'PRUEBA SOC1 · 4: no ve la cuenta %: %', v, r; end if;
  end loop;
  -- Bien leída.
  perform pg_temp.lee(i, t, 'B00000000', f);
  r := public.conta_alta_sociedad_comprobar(i, t);
  if (r->>'ok')::boolean is not true or (r->>'asientos')::int <> 6 or (r->>'facturas')::int <> 5 or r->>'plan' <> 'pymes' then raise exception 'PRUEBA SOC1 · 4: bien leída y no pasa: %', r; end if;
  perform pg_temp.pon('item', i::text); perform pg_temp.pon('turno', t::text);
  raise notice 'PRUEBA SOC1 · 4: la lectura: %. OK', r;
end $$;

-- 5 ─────────────────────────────────────────────────────────────────────────────────────
do $$ declare i uuid := pg_temp.t('item')::uuid; t uuid := pg_temp.t('turno')::uuid; r jsonb; begin
  perform pg_temp.falla(format('select public.conta_alta_sociedad_empresa(%L, %L, %L)', i, t, '{"modelos":["no_existe"]}'), '22023');
  r := public.conta_alta_sociedad_empresa(i, t, '{"modelos":["303","390"]}');
  perform pg_temp.pon('empresa', r->>'company_id');
  if (public.conta_alta_sociedad_empresa(i, t)->>'nueva')::boolean then raise exception 'PRUEBA SOC1 · 5: la segunda vez crea otra.'; end if;
end $$;
reset role;
do $$ declare c uuid := pg_temp.t('empresa')::uuid; i date := pg_temp.t('inicio')::date; v text; begin
  if (select is_active or legal_name <> 'SOCIEDAD INVENTADA SOC1' from public.company where id = c) then raise exception 'PRUEBA SOC1 · 5: nace activa o sin su nombre.'; end if;
  select concat_ws(' ', count(*), min(code), max(code)) into v from public.fiscal_year where company_id = c;
  if v <> concat_ws(' ', extract(year from now() at time zone 'Europe/Madrid')::int - extract(year from i)::int + 2, extract(year from i)::int - 1, extract(year from now() at time zone 'Europe/Madrid')::int) then
    raise exception 'PRUEBA SOC1 · 5: los ejercicios no son los que tocan: %', v; end if;
  if (select max(month) from public.fiscal_period_lock where company_id = c and kind = 'migrated' and reopened_at is null) is distinct from (i - interval '1 month')::date then raise exception 'PRUEBA SOC1 · 5: el día de inicio no está puesto.'; end if;
  if not exists (select 1 from public.company_account where company_id = c and code = '62900000')
     or not exists (select 1 from public.company_account_link where company_id = c)
     or exists (select 1 from public.company_account_link where company_id = c and entity = 'supplier') then raise exception 'PRUEBA SOC1 · 5: el plan no queda bien.'; end if;
  if current_setting('request.jwt.claims', true) <> '{"role":"service_role"}' then raise exception 'PRUEBA SOC1 · 5: no devuelve el usuario que había.'; end if;
  raise notice 'PRUEBA SOC1 · 5: la empresa nace inactiva, con % ejercicios. OK', v;
end $$;

-- 6 ─────────────────────────────────────────────────────────────────────────────────────
-- Una vuelta de la carga por ejercicio, como SOC2 y su tarea de cada 30 segundos.
create function pg_temp.carga_y_da(p_ej text, p_filas jsonb, p_dar boolean default true) returns void language plpgsql as $f$
declare i uuid := pg_temp.t('item')::uuid; t uuid := pg_temp.t('turno')::uuid; r jsonb; v_carga text; n int := 0;
begin
  set local role service_role;
  r := public.conta_alta_sociedad_traer(i, t, 'cargar', jsonb_build_object('ejercicio', p_ej, 'datos', pg_temp.datos(p_filas)));
  v_carga := r->>'carga';
  while coalesce((r->>'acabado')::boolean, true) is false and n < 200 loop r := public.conta_alta_sociedad_traer(i, t, 'seguir', jsonb_build_object('carga', v_carga)); n := n + 1; end loop;
  perform pg_temp.falla(format('select public.conta_alta_sociedad_traer(%L, %L, ''cargar'', %L)', i, t, jsonb_build_object('ejercicio', p_ej, 'datos', pg_temp.datos(p_filas))), 'ya_cargado');
  -- Sin las sumas de la lectura no compara nada, como una carga a mano sin fichero.
  if (public._conta_traer_comparar_prueba(v_carga::uuid)->>'comparado')::boolean then raise exception 'PRUEBA SOC1 · 6: compara sin tener con qué.'; end if;
  r := public.conta_alta_sociedad_traer(i, t, 'comparar', jsonb_build_object('carga', v_carga));
  if (r->>'comparado')::boolean is not true or jsonb_array_length(r->'diferencias') <> 0 then raise exception 'PRUEBA SOC1 · 6: % no cuadra: %', p_ej, r; end if;
  if not p_dar then reset role; return; end if;
  r := public.conta_alta_sociedad_traer(i, t, 'dar_por_bueno', jsonb_build_object('carga', v_carga));
  reset role;
  perform public.conta_traer_dar_trabajar(v_carga::uuid);
  set local role service_role;
  r := public.conta_alta_sociedad_traer(i, t, 'avance', jsonb_build_object('carga', v_carga));
  reset role;
  if r->>'estado' is distinct from 'hecho' then raise exception 'PRUEBA SOC1 · 6: % no se da por bueno: % · %', p_ej, r, (select tecnico from public.conta_traer_dar where import_run_id = v_carga::uuid); end if;
  raise notice 'PRUEBA SOC1 · 6: % cargado, comparado y dado por bueno.', p_ej;
end $f$;
-- Solo para esta prueba: comparar sin poner las sumas (la de dentro no la puede llamar el servidor).
create function public._conta_traer_comparar_prueba(uuid) returns jsonb language sql security definer as 'select public._conta_traer_comparar($1)';
do $$ declare i date := pg_temp.t('inicio')::date; f jsonb := pg_temp.t('filas')::jsonb; y int; v jsonb; begin
  for y in select g from generate_series(extract(year from i)::int - 1, extract(year from i - 1)::int) g loop
    select jsonb_agg(x) into v from jsonb_array_elements(f) x where left(x->>'fecha', 4) = y::text and (x->>'fecha')::int < to_char(i, 'YYYYMMDD')::int;
    perform pg_temp.carga_y_da(y::text, v);
  end loop;
end $$;
do $$ declare c uuid := pg_temp.t('empresa')::uuid; v text; begin
  select concat_ws(' ', count(*), count(*) filter (where status = 'borrador'), min(source_type)) into v from public.journal_entry where company_id = c;
  if v <> '4 0 migrated' then raise exception 'PRUEBA SOC1 · 6: los asientos de antes del día de inicio no están bien: %', v; end if;
  select concat_ws(' ', (select count(*) from public.supplier_invoice where company_id = c), (select count(*) from public.customer_invoice where company_id = c)) into v;
  if v <> '2 1' then raise exception 'PRUEBA SOC1 · 6: las facturas no están bien: %', v; end if;
end $$;

-- 7 ─────────────────────────────────────────────────────────────────────────────────────
set local role service_role;
do $$ declare i uuid := pg_temp.t('item')::uuid; t uuid := pg_temp.t('turno')::uuid; f jsonb := pg_temp.t('filas')::jsonb; d date := pg_temp.t('inicio')::date; r jsonb; begin
  -- Falta lo nuevo: no se activa.
  r := public.conta_alta_sociedad_activar(i, t, pg_temp.resumen(f));
  if (r->>'hecho')::boolean or r->>'causa' <> 'no_cuadra' or (r->>'asientos_erp10')::int <> 6 or (r->>'asientos')::int <> 4 then raise exception 'PRUEBA SOC1 · 7: se activa sin estar entera: %', r; end if;
  raise notice 'PRUEBA SOC1 · 7: %', r->>'texto';
  r := public.conta_alta_sociedad_traer(i, t, 'lo_nuevo', jsonb_build_object('desde', d, 'hasta', d + 30, 'datos', pg_temp.datos(jsonb_build_array(f->4, f->5))));
  if (r->>'asientos')::int <> 2 then raise exception 'PRUEBA SOC1 · 7: lo nuevo no entra: %', r; end if;
end $$;
reset role;
-- Un céntimo distinto en ERP10: no se activa. Y con lo que ERP10 dice de verdad, sí.
do $$ declare i uuid := pg_temp.t('item')::uuid; t uuid := pg_temp.t('turno')::uuid; c uuid := pg_temp.t('empresa')::uuid; r jsonb; v_antes jsonb; m text; f jsonb := pg_temp.t('filas')::jsonb; begin
  select filas, mes into v_antes, m from public.conta_alta_sociedad_pagina where item_id = i and que = 'apuntes' order by mes desc limit 1;
  update public.conta_alta_sociedad_pagina set filas = jsonb_set(jsonb_set(filas, '{0,lineas,0,debe}', '3001'), '{0,lineas,2,haber}', '3631') where item_id = i and que = 'apuntes' and mes = m;
  r := public.conta_alta_sociedad_activar(i, t, pg_temp.resumen(f));
  if (r->>'hecho')::boolean or (r->>'cuentas_distintas')::int <> 2 then raise exception 'PRUEBA SOC1 · 7: se activa con un céntimo de diferencia: %', r; end if;
  update public.conta_alta_sociedad_pagina set filas = v_antes where item_id = i and que = 'apuntes' and mes = m;
  -- Una factura de ERP10 que aquí no está: no se activa sin su motivo.
  update public.conta_alta_sociedad_pagina set filas = filas || '[{"serie":"9","documento":"1","fecha":20260101}]' where item_id = i and que = 'facturas' and mes = m;
  r := public.conta_alta_sociedad_activar(i, t, pg_temp.resumen(f));
  if (r->>'hecho')::boolean or r->>'causa' <> 'faltan_facturas' then raise exception 'PRUEBA SOC1 · 7: se activa con una factura de menos: %', r; end if;
  raise notice 'PRUEBA SOC1 · 7: %', r->>'texto';
  -- Algo de antes del día de inicio que ha cambiado en ERP10 desde que se leyó: no se activa. Lo de después, sí: ya entra solo.
  r := public.conta_alta_sociedad_activar(i, t, pg_temp.resumen(f || jsonb_build_array(f->1)), '[{"motivo":"Sin número en ERP10","n":1}]');
  if (r->>'hecho')::boolean or r->>'causa' <> 'ha_cambiado' then raise exception 'PRUEBA SOC1 · 7: se activa con ERP10 cambiado: %', r; end if;
  set local role service_role;
  r := public.conta_alta_sociedad_activar(i, t, pg_temp.resumen(f || jsonb_build_array(f->5)), '[{"motivo":"Sin número en ERP10","n":1}]');
  reset role;
  if (r->>'hecho')::boolean is not true then raise exception 'PRUEBA SOC1 · 7: cuadra y no se activa: %', r; end if;
  if (select not is_active or setup_step <> 'hecho' from public.company where id = c)
     or (select chart_kind <> 'pymes' from public.company_tax_profile where company_id = c)
     or (select encendida or codigo_erp10 <> '99201' from public.conta_erp10_salida_empresa where company_id = c)
     or (select company_id from public.conta_despacho_empresa where account_id = 'd5ac0000-0000-4000-8000-0000000000a0' and codigo = '99201') is distinct from c
     or not coalesce((select encendida from public.conta_erp10_traida_sola where company_id = c), false)
     or exists (select 1 from public.conta_alta_sociedad_pagina where item_id = i)
     or (select estado <> 'dentro' or ficha is not null from public.conta_alta_sociedad where id = i) then raise exception 'PRUEBA SOC1 · 7: activada a medias.'; end if;
  raise notice 'PRUEBA SOC1 · 7: %. OK', r->>'texto';
end $$;

-- 8 ─────────────────────────────────────────────────────────────────────────────────────
-- Una persona física que usa una cuenta que solo tiene el plan general. Se queda a medias: un ejercicio dado por bueno y otro en prueba.
do $$ declare a jsonb; r jsonb; c uuid; v text; f jsonb := pg_temp.t('filas')::jsonb; i date := pg_temp.t('inicio')::date; y int; d jsonb; begin
  f := jsonb_set(f, '{1,lineas,0,cuenta}', '"64300000"');
  set local role service_role;
  a := pg_temp.reserva();
  perform pg_temp.pon('item', a->>'item_id'); perform pg_temp.pon('turno', a->>'turno');
  perform pg_temp.lee((a->>'item_id')::uuid, (a->>'turno')::uuid, '00000000T', f);
  r := public.conta_alta_sociedad_comprobar((a->>'item_id')::uuid, (a->>'turno')::uuid);
  if a->>'codigo' <> '99202' or (r->>'ok')::boolean is not true or r->>'plan' <> 'normal' then raise exception 'PRUEBA SOC1 · 8: la persona con plan general no pasa: %', r; end if;
  c := (public.conta_alta_sociedad_empresa((a->>'item_id')::uuid, (a->>'turno')::uuid)->>'company_id')::uuid;
  reset role;
  select concat_ws(' ', c1.entity_kind, p.chart_kind, p.tax_regime) into v from public.company c1 join public.company_tax_profile p on p.company_id = c1.id where c1.id = c;
  if v <> 'self_employed normal directa_normal' then raise exception 'PRUEBA SOC1 · 8: la persona no queda como toca: %', v; end if;
  for y in select g from generate_series(extract(year from i)::int - 1, extract(year from i - 1)::int) g loop
    select jsonb_agg(x) into d from jsonb_array_elements(f) x where left(x->>'fecha', 4) = y::text and (x->>'fecha')::int < to_char(i, 'YYYYMMDD')::int;
    perform pg_temp.carga_y_da(y::text, d, y = extract(year from i)::int - 1);
  end loop;
  r := public.conta_alta_sociedad_apuntar((a->>'item_id')::uuid, (a->>'turno')::uuid, '{"causa":"no_cuadra","texto":"No cuadra."}');
  if r->>'estado' <> 'fallo' then raise exception 'PRUEBA SOC1 · 8: no se para: %', r; end if;
  perform pg_temp.pon('empresa2', c::text);
end $$;
-- La vuelta atrás, con una a medias, se para en su primera sentencia.
\set guarda `sed -n '/^do [$][$]/,/^end [$][$];/p' supabase/vuelta-atras/20261224T1100_o73d4i_soc1_alta_sociedades.down.sql`
select pg_temp.falla(:'guarda', 'P0001');
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
do $$ declare r jsonb; c uuid := pg_temp.t('empresa2')::uuid; begin
  r := public.conta_alta_sociedad_anular('d5ac0000-0000-4000-8000-0000000000a0', array[pg_temp.t('item')::uuid]);
  if (r->>'empresas')::int <> 1 or exists (select 1 from public.company where id = c) or public._conta_empresa_filas(c) <> '{}' then raise exception 'PRUEBA SOC1 · 8: anular no la elimina entera: %', r; end if;
  if not (select is_active from public.company where id = pg_temp.t('empresa')::uuid) or (select count(*) from public.journal_entry where company_id = pg_temp.t('empresa')::uuid) <> 6 then
    raise exception 'PRUEBA SOC1 · 8: anular una toca otra.'; end if;
  -- Y se puede volver a poner.
  perform public.conta_alta_sociedad_crear('d5ac0000-0000-4000-8000-0000000000a0', array['99202'], 'Otra vez', '{"99202":"directa_normal"}');
  raise notice 'PRUEBA SOC1 · 8: %. OK', r->>'texto';
end $$;

-- 8b ────────────────────────────────────────────────────────────────────────────────────
set local request.jwt.claims = '{"role":"service_role"}';
set local role service_role;
do $$ declare a jsonb; r jsonb; begin
  -- Un mes que ERP10 cuenta siempre distinto: se relee dos veces y a la tercera se queda, aunque entre medias se guarden páginas.
  for i in 1..3 loop
    a := pg_temp.reserva();
    perform pg_temp.lee((a->>'item_id')::uuid, (a->>'turno')::uuid, '00000000T', pg_temp.t('filas')::jsonb - 1, pg_temp.resumen(pg_temp.t('filas')::jsonb));
    r := public.conta_alta_sociedad_comprobar((a->>'item_id')::uuid, (a->>'turno')::uuid);
    r := public.conta_alta_sociedad_apuntar((a->>'item_id')::uuid, (a->>'turno')::uuid, jsonb_build_object('causa', r->>'causa', 'texto', r->>'texto', 'pasajero', true));
    if r->>'estado' is distinct from (case when i < 3 then 'pendiente' else 'fallo' end) then raise exception 'PRUEBA SOC1 · 8b: la lectura %: %', i, r; end if;
    perform pg_temp.a_mano('update public.conta_alta_sociedad set siguiente_intento = null where estado = ''pendiente''');
  end loop;
  if pg_temp.reserva() is not null then raise exception 'PRUEBA SOC1 · 8b: queda alguna por hacer.'; end if;
end $$;
reset role;
insert into public.conta_despacho_empresa (account_id, codigo, erp10)
select 'd5ac0000-0000-4000-8000-0000000000a0', x.codigo, jsonb_build_object('nif', x.nif, 'nombre', 'SOCIEDAD INVENTADA SOC1 ' || x.codigo, 'contabilidad', 'general') from (values ('99207', 'C00000000'), ('99208', 'D00000000')) x(codigo, nif);
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
select public.conta_alta_sociedad_crear('d5ac0000-0000-4000-8000-0000000000a0', array['99204', '99207', '99208'], 'Dar de alta las de prueba') is not null as puestas;
set local request.jwt.claims = '{"role":"service_role"}';
do $$ declare a jsonb; r jsonb; v_id uuid; begin
  -- Un fallo pasajero vuelve a la cola, y al tercero seguido se queda.
  for i in 1..3 loop
    a := pg_temp.reserva();
    r := public.conta_alta_sociedad_apuntar((a->>'item_id')::uuid, (a->>'turno')::uuid, '{"causa":"erp10_no_contesta","texto":"ERP10 no contesta.","pasajero":true}');
    if a->>'codigo' <> '99204' or r->>'estado' <> (case when i < 3 then 'pendiente' else 'fallo' end) then raise exception 'PRUEBA SOC1 · 8b: el fallo pasajero %: % %', i, a->>'codigo', r; end if;
    update public.conta_alta_sociedad set siguiente_intento = null where estado = 'pendiente';
  end loop;
  -- Con otras dos por lo mismo, la cola se para.
  for i in 1..2 loop
    a := pg_temp.reserva();
    r := public.conta_alta_sociedad_apuntar((a->>'item_id')::uuid, (a->>'turno')::uuid, '{"causa":"erp10_no_contesta","texto":"ERP10 no contesta."}');
  end loop;
  if r->>'freno' is distinct from 'erp10_no_contesta' then raise exception 'PRUEBA SOC1 · 8b: tres iguales no frenan: %', r; end if;
  select id into v_id from public.conta_alta_sociedad where codigo = '99204';
  perform set_config('request.jwt.claims', '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
  r := public.conta_alta_sociedad_seguir('d5ac0000-0000-4000-8000-0000000000a0', array[v_id]);
  if (r->>'otra_vez')::int <> 1 or (pg_temp.reserva()->>'codigo') is distinct from '99204' then raise exception 'PRUEBA SOC1 · 8b: seguir no suelta la cola: %', r; end if;
  -- Tres pasadas cortadas también acaban en fallo.
  for i in 1..3 loop
    update public.conta_alta_sociedad set reservada_en = reservada_en - interval '10 minutes' where estado = 'en_curso';
    a := pg_temp.reserva();
  end loop;
  if a is not null or (select causa from public.conta_alta_sociedad where id = v_id) is distinct from 'cortada' then raise exception 'PRUEBA SOC1 · 8b: cortada tres veces y sigue: %', a; end if;
  -- La que ya está dentro no se saca; las paradas, sí.
  perform pg_temp.falla($q$select public.conta_alta_sociedad_anular('d5ac0000-0000-4000-8000-0000000000a0', (select array_agg(id) from public.conta_alta_sociedad where codigo = '99201'))$q$, '23514');
  r := public.conta_alta_sociedad_anular('d5ac0000-0000-4000-8000-0000000000a0', (select array_agg(id) from public.conta_alta_sociedad where estado in ('pendiente', 'fallo')));
  if (r->>'anuladas')::int <> 4 or exists (select 1 from public.conta_alta_sociedad_pagina) then raise exception 'PRUEBA SOC1 · 8b: anular deja algo: %', r; end if;
  perform pg_temp.falla($q$select public.conta_alta_sociedad_crear('d5ac0000-0000-4000-8000-0000000000a0', array['99201'], 'x')$q$, '23514');   -- ya en Sumied
  perform pg_temp.falla($q$select public.conta_alta_sociedad_crear('d5ac0000-0000-4000-8000-0000000000a0', array['99203'], 'x')$q$, '23514');   -- su N.I.F. ya está
  raise notice 'PRUEBA SOC1 · 8b: releer, el freno, seguir y anular. OK';
end $$;

-- 9 ─────────────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261224T1100_o73d4i_soc1_alta_sociedades.down.sql
do $$ begin
  if to_regclass('public.conta_alta_sociedad') is not null or exists (select 1 from pg_proc where proname ~ '^_?conta_alta_sociedad_') then raise exception 'PRUEBA SOC1 · 9: queda algo.'; end if;
  if (select antes from _s1f) <> md5(pg_get_functiondef('public._conta_traer_comparar(uuid)'::regprocedure)) then raise exception 'PRUEBA SOC1 · 9: comparar no vuelve a como estaba.'; end if;
  raise notice 'PRUEBA SOC1 · 9: la vuelta atrás. OK';
end $$;
rollback;
\echo 'PRUEBA SOC1: todo OK, y no queda nada.'

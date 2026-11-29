-- supabase/staging/sql/20261129_x14m_dar_por_bueno_en_segundo_plano_prueba.sql
--
-- SOLO STAGING. Prueba del X14m (20261129T2215_x14m_dar_por_bueno_en_segundo_plano y 20261129T2216_x14m_dar_por_bueno_dice_
-- por_donde_va), que el ensayo de staging pone delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no
-- cambia. Lo que cambia: public.conta_traer_dar_por_bueno (llama a _conta_traer_dar_va cada 100 asientos); lo nuevo:
-- conta_traer_dar, conta_traer_dar_por_bueno_pedir, conta_traer_dar_avance, conta_traer_dar_trabajar y _conta_traer_dar_va.
--
-- En dos empresas NUEVAS de la cuenta A, como el administrador a1, con lo leído INVENTADO del 2024:
--   la grande, 9.000 asientos de 121,00 (más que los 8.260 del 2025 de QBO, que no cupieron en los 8 s de la API) y 2 emitidas;
--   la pequeña, 2 asientos.
--   1. ANTES: la llamada de siempre, con los 8 s de la API, se corta («canceling statement due to statement timeout») y no deja
--      nada: la carga sigue en prueba y sin un asiento validado.
--   2. Pedirlo: queda en cola, con sus 9.000 asientos; pedirlo otra vez no pide dos.
--   3. DESPUÉS: el trabajo (lo que llama el cron, con sus 30 minutos) la da por buena entera: dada_por_buena, los 9.000
--      validados a nombre de a1, las 2 emitidas, history_imported_at puesto; la pantalla lee «hecho» con la frase de la base.
--   4. Por dónde va: con la sesión del trabajo en una carga, la pantalla lee «en marcha» y cuántos lleva.
--   5. Si falla (la pequeña, que deja de cuadrar después de pedirla): no da nada por bueno, la carga sigue en prueba y la
--      pantalla lee «fallo» con la frase de la base, en palabras.
--   6. Sin ser administrador no se pide.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA X14m: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_traer_dar_trabajar(uuid)') is null or to_regprocedure('public._conta_traer_dar_va(uuid,integer)') is null then
    raise exception 'PRUEBA X14m · 0: falta la 20261129T2215 delante.';
  end if;
  if strpos(pg_get_functiondef('public.conta_traer_dar_por_bueno(uuid,text)'::regprocedure), '_conta_traer_dar_va') = 0 then
    raise exception 'PRUEBA X14m · 0: falta la 20261129T2216 delante.';
  end if;
end $$;
set local statement_timeout = '30min';
create temp table _x14m (k text primary key, v text) on commit drop;
grant all on _x14m to authenticated;
create function pg_temp.p(k text) returns text language sql as $$ select v from _x14m where _x14m.k = $1 $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);

-- Las dos empresas nuevas, con solo 2026, y sus cargas inventadas del 2024.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c uuid; d jsonb; d7 text; s int; x int; n int; k text;
begin
  foreach k in array array['grande', 'pequena'] loop
    n := case k when 'grande' then 9000 else 2 end;
    -- Un CIF inventado al azar con su dígito de control (como cifInventado de las e2e): el de la cuenta tiene que ser único.
    d7 := lpad(floor(random() * 1e7)::bigint::text, 7, '0'); s := 0;
    for i in 1..7 loop
      x := substr(d7, i, 1)::int;
      if i % 2 = 1 then x := x * 2; s := s + x / 10 + x % 10; else s := s + x; end if;
    end loop;
    insert into public.company (account_id, legal_name, tax_id, tax_id_type, entity_kind, setup_step, setup_completed_at)
    values (v_acc, 'Prueba X14m ' || k || ' inventada', 'B' || d7 || ((10 - s % 10) % 10)::text, 'nif_es', 'company', 'hecho', now()) returning id into c;
    insert into public.company_tax_profile (account_id, company_id, tax_territory, chart_kind, account_digits, tax_forms)
    values (v_acc, c, 'peninsula_baleares', 'pymes', 8, array['303']);
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (v_acc, c, '2026', '2026-01-01', '2026-12-31');
    d := jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[8]'::jsonb,
      'cuentas', jsonb_build_array(jsonb_build_object('codigo', '43000901', 'nombre', 'CLIENTE INVENTADO X14M'), jsonb_build_object('codigo', '70500000', 'nombre', 'Prestaciones de servicios')),
      'terceros', '[]'::jsonb,
      'asientos', (select jsonb_agg(jsonb_build_object('clave', 'X14M-' || i, 'serie', '1', 'documento', i::text, 'fecha', (date '2024-01-01' + (i - 1) % 366)::text,
          'concepto', 'Inventado X14m ' || i, 'apuntesLeidos', 2,
          'apuntes', jsonb_build_array(jsonb_build_object('cuenta', '43000901', 'nombre', '', 'concepto', 'Inventado', 'debe', 12100, 'haber', 0),
                                       jsonb_build_object('cuenta', '70500000', 'nombre', '', 'concepto', 'Inventado', 'debe', 0, 'haber', 12100))) order by i)
        from generate_series(1, n) i),
      'facturas', case k when 'grande' then (select jsonb_agg(jsonb_build_object('libro', 'expedidas', 'numero', 'P-' || f, 'serie', 'P', 'numeroSolo', f::text, 'fecha', '2024-03-15',
          'operacion', null, 'periodo', null, 'ejercicio', '2024', 'nif', null, 'nombre', 'CLIENTE INVENTADO X14M',
          'tramos', jsonb_build_array(jsonb_build_object('base', 10000, 'tipo', 21, 'cuota', 2100)), 'base', 10000, 'cuota', 2100, 'total', 12100,
          'retencion', null, 'asiento', null, 'pendiente', null) order by f) from generate_series(1, 2) f) else '[]'::jsonb end,
      'aprendido', '[]'::jsonb, 'pendientesNoExactos', '[]'::jsonb, 'raros', '[]'::jsonb,
      'sumas', jsonb_build_array(jsonb_build_object('cuenta', '43000901', 'nombre', 'Calculado', 'debe', 12100 * n, 'haber', 0),
                                 jsonb_build_object('cuenta', '70500000', 'nombre', 'Calculado', 'debe', 0, 'haber', 12100 * n)),
      'inmovilizado', null, 'frases', '[]'::jsonb);
    insert into _x14m values ('empresa_' || k, c), ('datos_' || k, d::text), ('n_' || k, n::text);
  end loop;
end $$;
set local role authenticated;

-- Las dos cargas, en prueba y comparadas con su sumas y saldos (cuadran).
do $$
declare r jsonb; k text; v_r public.import_run; n bigint; t0 timestamptz := clock_timestamp();
begin
  foreach k in array array['grande', 'pequena'] loop
    r := public.conta_traer_cargar(pg_temp.p('empresa_' || k)::uuid, '2024', pg_temp.p('datos_' || k)::jsonb, 'Prueba X14m');
    while coalesce((r->>'acabado')::boolean, true) is false loop r := public.conta_traer_seguir((r->>'carga')::uuid); end loop;
    select * into v_r from public.import_run where id = (r->>'carga')::uuid;
    if v_r.status <> 'en_prueba' then raise exception 'PRUEBA X14m: la carga % no ha entrado en prueba: %', k, r; end if;
    n := pg_temp.p('n_' || k)::bigint;
    perform public.conta_traer_poner_sumas(v_r.id, jsonb_build_array(jsonb_build_object('cuenta', '43000901', 'nombre', 'Inventado', 'debe', 12100 * n, 'haber', 0),
                                                                     jsonb_build_object('cuenta', '70500000', 'nombre', 'Inventado', 'debe', 0, 'haber', 12100 * n)), 'Prueba X14m');
    if not (public.conta_traer_antes_de_dar_por_bueno(v_r.id)->>'puede')::boolean then raise exception 'PRUEBA X14m: la carga % no se puede dar por buena: %', k, public.conta_traer_antes_de_dar_por_bueno(v_r.id); end if;
    insert into _x14m values ('carga_' || k, v_r.id);
  end loop;
  raise notice 'PRUEBA X14m: las dos cargas en prueba (% y % asientos), cuadran; traídas en % s.', pg_temp.p('n_grande'), pg_temp.p('n_pequena'),
    round(extract(epoch from clock_timestamp() - t0)::numeric, 1);
end $$;

-- La grande, con su día de inicio el 01/01/2025 (como QBO): su 2024 es traído de ERP10 («migrated»), y al darla por buena se
-- queda con history_imported_at.
select public.conta_fijar_corte(pg_temp.p('empresa_grande')::uuid, '2024-12-31', 'erp10') is not null;

-- 1 · ANTES: la llamada de siempre, con los 8 s de la API -----------------------------------------------------------------------
set local statement_timeout = '8s';
do $$
declare t0 timestamptz := clock_timestamp(); v_cortada boolean := false;
begin
  begin
    perform public.conta_traer_dar_por_bueno(pg_temp.p('carga_grande')::uuid, 'Prueba X14m');
  exception when query_canceled then v_cortada := true;
  end;
  insert into _x14m values ('antes_cortada', v_cortada), ('antes_s', round(extract(epoch from clock_timestamp() - t0)::numeric, 1));
end $$;
set local statement_timeout = '30min';
do $$ begin
  if not pg_temp.p('antes_cortada')::boolean then
    raise exception 'PRUEBA X14m · 1: con 8 s, la llamada de siempre NO se ha cortado (ha tardado % s): esta prueba no demuestra nada. Súbele los asientos.', pg_temp.p('antes_s');
  end if;
  if (select status from public.import_run where id = pg_temp.p('carga_grande')::uuid) <> 'en_prueba'
     or exists (select 1 from public.journal_entry where import_run_id = pg_temp.p('carga_grande')::uuid and status <> 'borrador')
     or exists (select 1 from public.customer_invoice where import_run_id = pg_temp.p('carga_grande')::uuid) then
    raise exception 'PRUEBA X14m · 1: cortada, ha dejado algo a medias.';
  end if;
  raise notice 'PRUEBA X14m · 1: ANTES, con los 8 s de la API, «Darlo por bueno» de % asientos se corta a los % s y no deja nada (en prueba, 0 validados).',
    pg_temp.p('n_grande'), pg_temp.p('antes_s');
end $$;

-- 2 · Pedirlo --------------------------------------------------------------------------------------------------------------------
do $$
declare a jsonb; b jsonb;
begin
  a := public.conta_traer_dar_por_bueno_pedir(pg_temp.p('carga_grande')::uuid, 'Prueba X14m');
  b := public.conta_traer_dar_por_bueno_pedir(pg_temp.p('carga_grande')::uuid, 'Prueba X14m');
  if a->>'estado' <> 'en_cola' or (a->>'de')::int <> pg_temp.p('n_grande')::int or b->>'estado' <> 'en_cola' then
    raise exception 'PRUEBA X14m · 2: pedido, no queda en cola con sus asientos: % / %', a, b;
  end if;
  if (select status from public.import_run where id = pg_temp.p('carga_grande')::uuid) <> 'en_prueba' then
    raise exception 'PRUEBA X14m · 2: pedirlo ya ha hecho algo.';
  end if;
  raise notice 'PRUEBA X14m · 2: pedido, en cola con sus % asientos; pedirlo dos veces no pide dos.', a->>'de';
end $$;
reset role;
do $$ begin
  if (select count(*) from public.conta_traer_dar where import_run_id = pg_temp.p('carga_grande')::uuid) <> 1 then
    raise exception 'PRUEBA X14m · 2: hay más de un pedido.';
  end if;
end $$;

-- 3 · DESPUÉS: el trabajo, como lo llama el cron (con sus 30 minutos) -------------------------------------------------------
-- Como el cron: sin el usuario de la pantalla (el trabajo se pone el de quien lo pidió). Con su carga: staging puede tener otros
-- pedidos de verdad (las e2e), y la prueba no los toca.
select set_config('request.jwt.claims', '', true);
do $$
declare t0 timestamptz := clock_timestamp(); v text; v_p public.conta_traer_dar;
begin
  v := public.conta_traer_dar_trabajar(pg_temp.p('carga_grande')::uuid);
  select * into v_p from public.conta_traer_dar where import_run_id = pg_temp.p('carga_grande')::uuid;
  if v_p.estado <> 'hecho' then raise exception 'PRUEBA X14m · 3: el trabajo no la ha dado por buena: % (%; %)', v, v_p.mensaje, v_p.tecnico; end if;
  insert into _x14m values ('despues_s', round(extract(epoch from clock_timestamp() - t0)::numeric, 1)), ('texto', v);
end $$;
do $$
declare c uuid := pg_temp.p('carga_grande')::uuid; e uuid := pg_temp.p('empresa_grande')::uuid; n_v int; n_a1 int; n_e int;
begin
  if (select status from public.import_run where id = c) <> 'dada_por_buena' then raise exception 'PRUEBA X14m · 3: la carga no está dada_por_buena.'; end if;
  select count(*) filter (where status = 'validado'), count(*) filter (where validated_by = 'c01a0000-0000-4000-8000-0000000000a1')
    into n_v, n_a1 from public.journal_entry where import_run_id = c;
  select count(*) into n_e from public.customer_invoice where import_run_id = c;
  if n_v <> pg_temp.p('n_grande')::int or n_a1 <> n_v or n_e <> 2 then
    raise exception 'PRUEBA X14m · 3: % validados (% a nombre de a1) y % emitidas; se esperaban %, todos, y 2.', n_v, n_a1, n_e, pg_temp.p('n_grande');
  end if;
  if exists (select 1 from public.fiscal_year where company_id = e and code = '2024' and history_imported_at is null)
     or not exists (select 1 from public.fiscal_year where company_id = e and code = '2024') then
    raise exception 'PRUEBA X14m · 3: el 2024 no tiene history_imported_at.';
  end if;
  raise notice 'PRUEBA X14m · 3: DESPUÉS, el trabajo da por buenos los % asientos en % s, todo en una transacción: dada_por_buena, % validados a nombre de a1, 2 emitidas y history_imported_at puesto. «%»',
    n_v, pg_temp.p('despues_s'), n_v, pg_temp.p('texto');
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a jsonb := public.conta_traer_dar_avance(pg_temp.p('carga_grande')::uuid);
begin
  if a->>'estado' <> 'hecho' or a->>'texto' is distinct from pg_temp.p('texto') or (a->>'hechos')::int <> pg_temp.p('n_grande')::int then
    raise exception 'PRUEBA X14m · 3: la pantalla no lee «hecho» con su frase: %', a;
  end if;
  begin
    perform public.conta_traer_dar_por_bueno_pedir(pg_temp.p('carga_grande')::uuid, 'Prueba X14m');
    raise exception 'PRUEBA X14m · 3: deja pedir otra vez una carga ya dada por buena.';
  exception when check_violation then null;
  end;
  raise notice 'PRUEBA X14m · 3: la pantalla lee «hecho» con la frase de la base, y no deja pedirla otra vez.';
end $$;

-- 4 · Por dónde va ---------------------------------------------------------------------------------------------------------------
do $$
declare c uuid := pg_temp.p('carga_pequena')::uuid; a jsonb;
begin
  a := public.conta_traer_dar_por_bueno_pedir(c, 'Prueba X14m');
  if a->>'estado' <> 'en_cola' then raise exception 'PRUEBA X14m · 4: la pequeña no queda en cola: %', a; end if;
end $$;
reset role;
do $$
declare c uuid := pg_temp.p('carga_pequena')::uuid; a jsonb;
begin
  -- Fuera del trabajo, _conta_traer_dar_va no dice nada.
  perform public._conta_traer_dar_va(c, 1);
  perform pg_stat_clear_snapshot();
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  if public.conta_traer_dar_avance(c)->>'estado' <> 'en_cola' then raise exception 'PRUEBA X14m · 4: fuera del trabajo, _conta_traer_dar_va ha dicho algo.'; end if;
  -- La sesión del trabajo, a mano: con su marca, dice cuántos lleva.
  perform set_config('application_name', 'sumied-dar:' || c::text || ':0', true);
  perform public._conta_traer_dar_va(c, 1);
  perform pg_stat_clear_snapshot();
  a := public.conta_traer_dar_avance(c);
  if a->>'estado' <> 'en_marcha' or (a->>'hechos')::int <> 1 or (a->>'de')::int <> 2 then
    raise exception 'PRUEBA X14m · 4: con el trabajo en marcha, la pantalla no lo lee: %', a;
  end if;
  perform set_config('application_name', 'psql', true);
  raise notice 'PRUEBA X14m · 4: con el trabajo en marcha, la pantalla lee «en marcha», 1 de 2.';
end $$;

-- 5 · Si falla: la pequeña deja de cuadrar después de pedirla ------------------------------------------------------------------
set local role authenticated;
select public.conta_traer_poner_sumas(pg_temp.p('carga_pequena')::uuid, '[{"cuenta": "43000901", "nombre": "Inventado", "debe": 24100, "haber": 0},
                                                                         {"cuenta": "70500000", "nombre": "Inventado", "debe": 0, "haber": 24100}]', 'Prueba X14m') is not null;
reset role;
select set_config('request.jwt.claims', '', true);
do $$
declare c uuid := pg_temp.p('carga_pequena')::uuid; v_p public.conta_traer_dar; v text;
begin
  v := public.conta_traer_dar_trabajar(c);
  select * into v_p from public.conta_traer_dar where import_run_id = c;
  if v_p.estado <> 'fallo' or v_p.mensaje not like 'No cuadra con el sumas y saldos de ERP10 en %' or v_p.motivo <> 'no_cuadra' then
    raise exception 'PRUEBA X14m · 5: el fallo no queda escrito en palabras: % · % · %', v_p.estado, v_p.mensaje, v_p.motivo;
  end if;
  if (select status from public.import_run where id = c) <> 'en_prueba'
     or exists (select 1 from public.journal_entry where import_run_id = c and status <> 'borrador') then
    raise exception 'PRUEBA X14m · 5: al fallar ha dejado algo a medias.';
  end if;
  if public.conta_traer_dar_trabajar(c) <> 'Nada pedido.' then raise exception 'PRUEBA X14m · 5: el fallo se vuelve a intentar solo.'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a jsonb := public.conta_traer_dar_avance(pg_temp.p('carga_pequena')::uuid);
begin
  if a->>'estado' <> 'fallo' or a->>'texto' not like 'No cuadra con el sumas y saldos de ERP10 en %' then
    raise exception 'PRUEBA X14m · 5: la pantalla no lee el fallo: %', a;
  end if;
  raise notice 'PRUEBA X14m · 5: si falla, no da nada por bueno (sigue en prueba, 0 validados) y la pantalla lee «%».', a->>'texto';
end $$;

-- 6 · Sin ser administrador no se pide ---------------------------------------------------------------------------------------------
do $$
declare ok boolean := false;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-000000000000', 'role', 'authenticated')::text, true);
  begin perform public.conta_traer_dar_por_bueno_pedir(pg_temp.p('carga_pequena')::uuid, 'Prueba X14m');
  exception when sqlstate 'P0002' or sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'PRUEBA X14m · 6: alguien de fuera lo ha pedido.'; end if;
  raise notice 'PRUEBA X14m · 6: sin ser administrador de la cuenta no se pide.';
  raise notice 'PRUEBA X14m: 6 de 6 bien. Antes: % asientos, cortada a los % s. Después: % s.', pg_temp.p('n_grande'), pg_temp.p('antes_s'), pg_temp.p('despues_s');
end $$;
reset role;

rollback;

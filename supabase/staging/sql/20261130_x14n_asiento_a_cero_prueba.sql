-- supabase/staging/sql/20261130_x14n_asiento_a_cero_prueba.sql
--
-- SOLO STAGING. Prueba del X14n (20261130T0025_x14n_asiento_a_cero), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Lo que cambia: public.journal_line (external_zero, su
-- guarda y journal_line_debe_o_haber), public.conta_traer_cargar, public._conta_traer_seguir, public._journal_entry_proponer
-- y public.conta_motivos_para_validar.
--
-- Datos inventados (T11). Los caminos:
--   1. journal_line: una línea a 0 en los dos lados sin la marca, no; con la marca en un asiento a mano, no (la guarda);
--      la marca con importe, no.
--   2. Traer de ERP10 el 2026 (una empresa nueva, solo con 2026): un asiento SIN líneas (el 2662 del 01/07/2026, como el de
--      QBO), uno con una sola línea a 0, uno con una línea a 0 en medio y uno normal entran en prueba, tal cual: las líneas a
--      0 dentro, marcadas, en su sitio; nada en «lo que no ha entrado»; las sumas de cada cuenta, las de lo leído.
--   3. Darlo por bueno: los cuatro se validan, con su número y su huella; el 2662, sin líneas.
--   4. Un asiento que no cuadra (debe ≠ haber) sigue parando, con su frase; y uno con una sola línea con importe, también.
--   5. Lo apuntado a mano no cambia: un asiento a mano con una sola línea, o sin líneas, sigue sin validarse
--      («Un asiento lleva al menos dos apuntes.»).
--   6. La vuelta atrás (sin líneas a cero dentro): journal_line y las cuatro funciones de antes.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA X14n: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'journal_line' and column_name = 'external_zero') then
    raise exception 'PRUEBA X14n · 0: falta la 20261130T0025 delante.';
  end if;
  if (select count(*) from public.company_account where company_id = 'c0e20000-0000-4000-8000-0000000000e3' and code in ('57200001', '62800000')) <> 2 then
    raise exception 'PRUEBA X14n · 0: la gestoría de la semilla no tiene la 57200001 y la 62800000.';
  end if;
end $$;
savepoint antes;
set local statement_timeout = '120s';
create temp table _x14n (k text primary key, v text) on commit drop;
grant all on _x14n to authenticated;
create function pg_temp.p(k text) returns text language sql as $$ select v from _x14n where _x14n.k = $1 $$;

-- 1 y 5 · La gestoría de la semilla, como su administrador ------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_y uuid; v_e uuid; v_e0 uuid; v_c uuid; v_b uuid; ok boolean; v_m text;
begin
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-11-12' between starts_on and ends_on;
  select id into v_c from public.company_account where company_id = emp and code = '62800000';
  select id into v_b from public.company_account where company_id = emp and code = '57200001';
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, created_by_name)
  values (a, emp, v_y, 4, '2026-11-12', 'X14n a mano', 'manual', 'borrador', 'Prueba X14n') returning id into v_e;
  -- 1 · La regla de la tabla.
  ok := false;
  begin insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, is_common)
        values (a, emp, v_e, 1, v_c, 0, 0, 'X14n', true);
  exception when check_violation then ok := true; end;
  if not ok then raise exception 'PRUEBA X14n · 1: ha entrado una línea a 0 sin la marca.'; end if;
  ok := false;
  begin insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, is_common, external_zero)
        values (a, emp, v_e, 1, v_c, 0, 0, 'X14n', true, true);
  exception when others then
    get stacked diagnostics v_m = message_text;
    ok := v_m like 'Una línea con 0 en el debe y 0 en el haber solo entra con lo traído%';
  end;
  if not ok then raise exception 'PRUEBA X14n · 1: la marca de línea a cero ha entrado en un asiento a mano (o con otra frase: %).', v_m; end if;
  ok := false;
  begin insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, is_common, external_zero)
        values (a, emp, v_e, 1, v_c, 10, 0, 'X14n', true, true);
  exception when check_violation then ok := true; end;
  if not ok then raise exception 'PRUEBA X14n · 1: ha entrado la marca de línea a cero en una línea con importe.'; end if;
  raise notice 'PRUEBA X14n · 1: la línea a 0 sin la marca no entra; con la marca, ni en un asiento a mano ni con importe.';

  -- 5 · Lo apuntado a mano, como antes: una sola línea, o ninguna, no se valida (por journal_entry_validar, como la pantalla).
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, is_common)
  values (a, emp, v_e, 1, v_c, 10, 0, 'X14n', true);
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, created_by_name)
  values (a, emp, v_y, 4, '2026-11-12', 'X14n a mano sin líneas', 'manual', 'borrador', 'Prueba X14n') returning id into v_e0;
  for v_b in select unnest(array[v_e, v_e0]) loop
    v_m := null;
    begin perform public.journal_entry_validar(v_b, 'Prueba X14n');
    exception when others then get stacked diagnostics v_m = message_text; end;
    if v_m is distinct from 'Un asiento lleva al menos dos apuntes.' then
      raise exception 'PRUEBA X14n · 5: un asiento a mano % dice «%».', case when v_b = v_e then 'de una línea' else 'sin líneas' end, coalesce(v_m, 'nada: se ha validado');
    end if;
  end loop;
  raise notice 'PRUEBA X14n · 5: lo apuntado a mano, como antes: con una línea o sin ninguna, «Un asiento lleva al menos dos apuntes.».';
end $$;
reset role;

-- La empresa nueva, con solo 2026, y la carga inventada de 2026.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c uuid; d jsonb; d7 text; s int := 0; x int;
  ln jsonb := jsonb_build_object('nombre', '', 'concepto', 'Inventado');
begin
  -- Un CIF inventado al azar con su dígito de control (como cifInventado de las e2e): el de la cuenta tiene que ser único.
  d7 := lpad(floor(random() * 1e7)::bigint::text, 7, '0');
  for i in 1..7 loop
    x := substr(d7, i, 1)::int;
    if i % 2 = 1 then x := x * 2; s := s + x / 10 + x % 10; else s := s + x; end if;
  end loop;
  insert into public.company (account_id, legal_name, tax_id, tax_id_type, entity_kind, setup_step, setup_completed_at)
  values (v_acc, 'Prueba X14n inventada', 'B' || d7 || ((10 - s % 10) % 10)::text, 'nif_es', 'company', 'hecho', now()) returning id into c;
  insert into public.company_tax_profile (account_id, company_id, tax_territory, chart_kind, account_digits, tax_forms)
  values (v_acc, c, 'peninsula_baleares', 'pymes', 8, array['303']);
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (v_acc, c, '2026', '2026-01-01', '2026-12-31');
  d := jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[8]'::jsonb,
    'cuentas', jsonb_build_array(jsonb_build_object('codigo', '43000901', 'nombre', 'CLIENTE INVENTADO X14N'), jsonb_build_object('codigo', '70500000', 'nombre', 'Prestaciones de servicios')),
    'terceros', '[]'::jsonb,
    'asientos', jsonb_build_array(
      -- En céntimos, todo inventado. El 2662, sin líneas, como el de QBO del 01/07/2026.
      jsonb_build_object('clave', '1.1', 'serie', '1', 'documento', '1', 'fecha', '2026-03-15', 'concepto', 'Inventado X14n normal', 'apuntesLeidos', 2,
        'apuntes', jsonb_build_array(ln || jsonb_build_object('cuenta', '43000901', 'debe', 12100, 'haber', 0),
                                     ln || jsonb_build_object('cuenta', '70500000', 'debe', 0, 'haber', 12100))),
      jsonb_build_object('clave', '1.2662', 'serie', '1', 'documento', '2662', 'fecha', '2026-07-01', 'concepto', 'Inventado X14n sin líneas', 'apuntesLeidos', 0,
        'apuntes', '[]'::jsonb),
      jsonb_build_object('clave', '1.2663', 'serie', '1', 'documento', '2663', 'fecha', '2026-07-01', 'concepto', 'Inventado X14n una línea a cero', 'apuntesLeidos', 1,
        'apuntes', jsonb_build_array(ln || jsonb_build_object('cuenta', '70500000', 'debe', 0, 'haber', 0))),
      jsonb_build_object('clave', '1.2664', 'serie', '1', 'documento', '2664', 'fecha', '2026-07-02', 'concepto', 'Inventado X14n con un cero en medio', 'apuntesLeidos', 3,
        'apuntes', jsonb_build_array(ln || jsonb_build_object('cuenta', '43000901', 'debe', 5000, 'haber', 0),
                                     ln || jsonb_build_object('cuenta', '70500000', 'debe', 0, 'haber', 0),
                                     ln || jsonb_build_object('cuenta', '70500000', 'debe', 0, 'haber', 5000)))),
    'facturas', '[]'::jsonb, 'aprendido', '[]'::jsonb, 'pendientesNoExactos', '[]'::jsonb, 'raros', '[]'::jsonb, 'sumas', '[]'::jsonb, 'inmovilizado', null, 'frases', '[]'::jsonb);
  insert into _x14n values ('empresa', c), ('datos', d::text);
end $$;

-- 2 a 4 · Traer de ERP10 ---------------------------------------------------------------------------------------------------
set local role authenticated;
do $$
declare r jsonb; v_r public.import_run; v_mal text; v_m text; ok boolean; d jsonb;
begin
  -- 4 · Lo que no puede cuadrar sigue parando (antes que nada, y no deja nada).
  d := pg_temp.p('datos')::jsonb;
  ok := false;
  begin
    perform public.conta_traer_cargar(pg_temp.p('empresa')::uuid, '2026', jsonb_set(d, '{asientos,0,apuntes,1,haber}', '12000'), 'Prueba X14n');
  exception when others then
    get stacked diagnostics v_m = message_text;
    ok := v_m = 'El diario no cuadra: el asiento 1 del 15/03/2026 lleva 121,00 al debe y 120,00 al haber. Corrígelo en ERP10 y vuelve a sacar el diario.';
  end;
  if not ok then raise exception 'PRUEBA X14n · 4: el asiento que no cuadra dice «%».', v_m; end if;
  ok := false;
  begin
    perform public.conta_traer_cargar(pg_temp.p('empresa')::uuid, '2026',
      jsonb_set(d, '{asientos,2,apuntes,0}', jsonb_build_object('cuenta', '70500000', 'nombre', '', 'concepto', 'Inventado', 'debe', 700, 'haber', 700)), 'Prueba X14n');
  exception when others then
    get stacked diagnostics v_m = message_text;
    ok := v_m like 'El diario no cuadra: el asiento 2663 del 01/07/2026 lleva 7,00 al debe y 7,00 al haber.%';
  end;
  if not ok then raise exception 'PRUEBA X14n · 4: el asiento de una sola línea con importe dice «%».', v_m; end if;
  raise notice 'PRUEBA X14n · 4: lo que no cuadra sigue parando («%»), y una sola línea con importe también.', v_m;

  -- 2 · Lo de ERP10, tal cual.
  r := public.conta_traer_cargar(pg_temp.p('empresa')::uuid, '2026', d, 'Prueba X14n');
  while coalesce((r->>'acabado')::boolean, true) is false loop r := public.conta_traer_seguir((r->>'carga')::uuid); end loop;
  select * into v_r from public.import_run where id = (r->>'carga')::uuid;
  if v_r.status <> 'en_prueba' then raise exception 'PRUEBA X14n · 2: no ha entrado en prueba: %', r; end if;
  if (v_r.counts->>'asientos')::int <> 4 or (v_r.counts->>'lineas_a_cero')::int is distinct from 2 then
    raise exception 'PRUEBA X14n · 2: la carga no cuenta 4 asientos y 2 líneas a cero: %', v_r.counts;
  end if;
  if exists (select 1 from jsonb_array_elements(v_r.detail->'mirar') m where m->>'que' = 'no_ha_entrado') then
    raise exception 'PRUEBA X14n · 2: queda algo en «lo que no ha entrado»: %', v_r.detail->'mirar';
  end if;
  select string_agg(format('%s:%s', e.external_number, (select coalesce(string_agg(format('%s/%s/%s/%s', l.position, l.debit, l.credit, coalesce(l.external_zero::text, '-')), ' ' order by l.position), 'sin líneas')
                                                             from public.journal_line l where l.entry_id = e.id)), ' · ' order by e.entry_date, e.external_number::int)
    into v_m from public.journal_entry e where e.import_run_id = v_r.id;
  if v_m is distinct from '1:1/121.00/0.00/- 2/0.00/121.00/- · 2662:sin líneas · 2663:1/0.00/0.00/true · 2664:1/50.00/0.00/- 2/0.00/0.00/true 3/0.00/50.00/-' then
    raise exception 'PRUEBA X14n · 2: los asientos no son los de ERP10, tal cual: %', v_m;
  end if;
  -- Las sumas de cada cuenta, las de lo leído, al céntimo.
  select string_agg(format('%s: %s/%s y lo leído %s/%s', x.cuenta, coalesce(s.debe, 0), coalesce(s.haber, 0), x.debe, x.haber), ' · ') into v_mal
    from (select ap->>'cuenta' cuenta, sum((ap->>'debe')::numeric) / 100 debe, sum((ap->>'haber')::numeric) / 100 haber
            from jsonb_array_elements(d->'asientos') a, jsonb_array_elements(a->'apuntes') ap group by 1) x
    left join (select ca.code, sum(l.debit) debe, sum(l.credit) haber from public.journal_line l
                 join public.journal_entry e on e.id = l.entry_id join public.company_account ca on ca.id = l.company_account_id
                where e.import_run_id = v_r.id group by 1) s on s.code = x.cuenta
   where coalesce(s.debe, 0) <> x.debe or coalesce(s.haber, 0) <> x.haber;
  if v_mal is not null then raise exception 'PRUEBA X14n · 2: las sumas no son las de lo leído: %', v_mal; end if;
  raise notice 'PRUEBA X14n · 2: los 4 asientos entran tal cual (%), nada fuera, y las sumas de cada cuenta son las de lo leído.', v_m;

  -- 3 · Darlo por bueno: los cuatro, validados con su número y su huella.
  perform public.conta_traer_poner_sumas(v_r.id, '[{"cuenta": "43000901", "nombre": "Inventado", "debe": 17100, "haber": 0},
                                                 {"cuenta": "70500000", "nombre": "Inventado", "debe": 0, "haber": 17100}]', 'Prueba X14n');
  perform public.conta_traer_dar_por_bueno(v_r.id, 'Prueba X14n');
  if (select status from public.import_run where id = v_r.id) <> 'dada_por_buena' then raise exception 'PRUEBA X14n · 3: no se ha dado por buena.'; end if;
  select string_agg(format('%s→%s', e.external_number, e.number), ' ' order by e.number) into v_m from public.journal_entry e
   where e.import_run_id = v_r.id and e.status = 'validado' and e.hash is not null and e.hash <> 'pendiente' and e.chain_seq is not null;
  if v_m is distinct from '1→1 2662→2 2663→3 2664→4' then raise exception 'PRUEBA X14n · 3: lo validado es «%».', v_m; end if;
  raise notice 'PRUEBA X14n · 3: dado por bueno; validados en orden con su número y su huella: %.', v_m;
end $$;
reset role;

-- 6 · La vuelta atrás (sin líneas a cero dentro) ----------------------------------------------------------------------------
rollback to savepoint antes;
\i supabase/vuelta-atras/20261130T0025_x14n_asiento_a_cero.down.sql
do $$ begin
  if pg_get_constraintdef((select oid from pg_constraint where conname = 'journal_line_debe_o_haber')) like '%external_zero%'
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'journal_line' and column_name = 'external_zero')
     or exists (select 1 from pg_trigger where tgname = 'trg_journal_line_cero_de_fuera') then
    raise exception 'PRUEBA X14n · 6: la vuelta atrás no deja journal_line como antes.';
  end if;
  if strpos(pg_get_functiondef('public.conta_traer_cargar(uuid,text,jsonb,text)'::regprocedure), 'X14n') > 0
     or strpos(pg_get_functiondef('public._conta_traer_seguir(uuid,timestamp with time zone)'::regprocedure), 'X14n') > 0
     or strpos(pg_get_functiondef('public._journal_entry_proponer(uuid,jsonb,jsonb,jsonb,text,uuid)'::regprocedure), 'X14n') > 0
     or strpos(pg_get_functiondef('public.conta_motivos_para_validar(uuid)'::regprocedure), 'X14n') > 0 then
    raise exception 'PRUEBA X14n · 6: la vuelta atrás no deja las cuatro funciones de antes.';
  end if;
  raise notice 'PRUEBA X14n · 6: la vuelta atrás deja journal_line y las cuatro funciones de antes.';
  raise notice 'PRUEBA X14n: 6 de 6 bien.';
end $$;

rollback;

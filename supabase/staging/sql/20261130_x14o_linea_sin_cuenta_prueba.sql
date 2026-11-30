-- supabase/staging/sql/20261130_x14o_linea_sin_cuenta_prueba.sql
--
-- SOLO STAGING. Prueba del X14o (20261130T0515_x14o_linea_sin_cuenta), que el ensayo de staging pone delante en la misma
-- sesión, con el X14n ya en staging. Todo en una transacción con ROLLBACK: staging no cambia. Lo que cambia:
-- public.conta_traer_cargar y public._conta_traer_seguir.
--
-- Datos inventados (T11). Los caminos:
--   1. Una línea sin cuenta y con importe para, y dice cuál: el asiento, su fecha, la línea y el importe. No deja nada.
--   2. Una línea sin cuenta y a 0 (como la del 2026 de QBO): el asiento entra sin ella, dicha en lo que hay que mirar con su
--      asiento y su fecha; la cuenta vacía no se intenta crear; nada se inventa; el 2662 sin líneas entra igual.
--   3. Darlo por bueno: los tres se validan, con su número y su huella.
--   4. La vuelta atrás: las dos funciones de antes (las del X14n).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA X14o: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_traer_cargar(uuid,text,jsonb,text)'::regprocedure), 'X14o') = 0 then
    raise exception 'PRUEBA X14o · 0: falta la 20261130T0515 delante.';
  end if;
end $$;
savepoint antes;
set local statement_timeout = '120s';
create temp table _x14o (k text primary key, v text) on commit drop;
grant all on _x14o to authenticated;
create function pg_temp.p(k text) returns text language sql as $$ select v from _x14o where _x14o.k = $1 $$;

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
  values (v_acc, 'Prueba X14o inventada', 'B' || d7 || ((10 - s % 10) % 10)::text, 'nif_es', 'company', 'hecho', now()) returning id into c;
  insert into public.company_tax_profile (account_id, company_id, tax_territory, chart_kind, account_digits, tax_forms)
  values (v_acc, c, 'peninsula_baleares', 'pymes', 8, array['303']);
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (v_acc, c, '2026', '2026-01-01', '2026-12-31');
  d := jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[8]'::jsonb,
    'cuentas', jsonb_build_array(jsonb_build_object('codigo', '43000901', 'nombre', 'CLIENTE INVENTADO X14O'), jsonb_build_object('codigo', '70500000', 'nombre', 'Prestaciones de servicios'), jsonb_build_object('codigo', '', 'nombre', '')),
    'terceros', '[]'::jsonb,
    'asientos', jsonb_build_array(
      -- En céntimos, todo inventado. Como el 2026 de QBO: el 2662 sin líneas, y una línea sin cuenta a 0 (cuenta vacía).
      jsonb_build_object('clave', '1.1', 'serie', '1', 'documento', '1', 'fecha', '2026-05-15', 'concepto', 'Inventado X14o con una línea sin cuenta', 'apuntesLeidos', 3,
        'apuntes', jsonb_build_array(ln || jsonb_build_object('cuenta', '43000901', 'debe', 12100, 'haber', 0),
                                     ln || jsonb_build_object('cuenta', '', 'debe', 0, 'haber', 0),
                                     ln || jsonb_build_object('cuenta', '70500000', 'debe', 0, 'haber', 12100))),
      jsonb_build_object('clave', '1.2662', 'serie', '1', 'documento', '2662', 'fecha', '2026-07-01', 'concepto', 'Inventado X14o sin líneas', 'apuntesLeidos', 0,
        'apuntes', '[]'::jsonb),
      jsonb_build_object('clave', '1.2700', 'serie', '1', 'documento', '2700', 'fecha', '2026-07-03', 'concepto', 'Inventado X14o normal', 'apuntesLeidos', 2,
        'apuntes', jsonb_build_array(ln || jsonb_build_object('cuenta', '43000901', 'debe', 5000, 'haber', 0),
                                     ln || jsonb_build_object('cuenta', '70500000', 'debe', 0, 'haber', 5000)))),
    'facturas', '[]'::jsonb, 'aprendido', '[]'::jsonb, 'pendientesNoExactos', '[]'::jsonb, 'raros', '[]'::jsonb, 'sumas', '[]'::jsonb, 'inmovilizado', null, 'frases', '[]'::jsonb);
  insert into _x14o values ('empresa', c), ('datos', d::text);
end $$;

-- 1 a 3 · Traer de ERP10 -------------------------------------------------------------------------------------------------
set local role authenticated;
do $$
declare r jsonb; v_r public.import_run; v_m text; ok boolean; d jsonb; n int;
begin
  d := pg_temp.p('datos')::jsonb;
  -- 1 · Sin cuenta y con importe: para, con el asiento, la fecha, la línea y el importe.
  ok := false;
  begin
    perform public.conta_traer_cargar(pg_temp.p('empresa')::uuid, '2026',
      jsonb_set(jsonb_set(d, '{asientos,0,apuntes,1,debe}', '700'), '{asientos,0,apuntes,2,haber}', '12800'), 'Prueba X14o');
  exception when others then
    get stacked diagnostics v_m = message_text;
    ok := v_m = 'El asiento 1 del 15/05/2026 trae de ERP10 una línea sin cuenta (la 2.ª, con 7,00 al debe y 0,00 al haber): sin su cuenta no se puede traer, y Sumied no se la inventa. No se ha traído nada.';
  end;
  if not ok then raise exception 'PRUEBA X14o · 1: la línea sin cuenta con importe dice «%».', v_m; end if;
  if exists (select 1 from public.import_run where company_id = pg_temp.p('empresa')::uuid) then raise exception 'PRUEBA X14o · 1: ha dejado una carga.'; end if;
  raise notice 'PRUEBA X14o · 1: la línea sin cuenta con importe para: «%»', v_m;

  -- 2 · Sin cuenta y a 0: entra el asiento sin ella, y se dice.
  r := public.conta_traer_cargar(pg_temp.p('empresa')::uuid, '2026', d, 'Prueba X14o');
  while coalesce((r->>'acabado')::boolean, true) is false loop r := public.conta_traer_seguir((r->>'carga')::uuid); end loop;
  select * into v_r from public.import_run where id = (r->>'carga')::uuid;
  if v_r.status <> 'en_prueba' then raise exception 'PRUEBA X14o · 2: no ha entrado en prueba: %', r; end if;
  if (v_r.counts->>'asientos')::int <> 3 or (v_r.counts->>'lineas_sin_cuenta')::int is distinct from 1 then
    raise exception 'PRUEBA X14o · 2: la carga no cuenta 3 asientos y 1 línea sin cuenta: %', v_r.counts;
  end if;
  select string_agg(m->>'frase', ' | ') into v_m from jsonb_array_elements(v_r.detail->'mirar') m where m->>'que' = 'sin_cuenta';
  if v_m is distinct from 'El asiento 1 del 15/05/2026 trae de ERP10 una línea sin cuenta y a 0 en el debe y en el haber: no lleva nada y no entra.' then
    raise exception 'PRUEBA X14o · 2: lo que hay que mirar dice «%».', v_m;
  end if;
  if exists (select 1 from jsonb_array_elements(v_r.detail->'mirar') m where m->>'frase' like '%no tiene 8 dígitos%') then
    raise exception 'PRUEBA X14o · 2: ha intentado crear la cuenta vacía: %', v_r.detail->'mirar';
  end if;
  if exists (select 1 from public.company_account where company_id = pg_temp.p('empresa')::uuid and coalesce(code, '') !~ '^[0-9]{8}$') then
    raise exception 'PRUEBA X14o · 2: se ha inventado una cuenta.';
  end if;
  select string_agg(format('%s:%s', e.external_number, (select coalesce(string_agg(format('%s/%s/%s', ca.code, l.debit, l.credit), ' ' order by l.position), 'sin líneas')
                                                             from public.journal_line l join public.company_account ca on ca.id = l.company_account_id where l.entry_id = e.id)), ' · ' order by e.entry_date)
    into v_m from public.journal_entry e where e.import_run_id = v_r.id;
  if v_m is distinct from '1:43000901/121.00/0.00 70500000/0.00/121.00 · 2662:sin líneas · 2700:43000901/50.00/0.00 70500000/0.00/50.00' then
    raise exception 'PRUEBA X14o · 2: los asientos no son los de ERP10: %', v_m;
  end if;
  raise notice 'PRUEBA X14o · 2: entra sin la línea sin cuenta y a 0, y se dice; nada inventado: %', v_m;

  -- 3 · Darlo por bueno.
  perform public.conta_traer_poner_sumas(v_r.id, '[{"cuenta": "43000901", "nombre": "Inventado", "debe": 17100, "haber": 0},
                                                 {"cuenta": "70500000", "nombre": "Inventado", "debe": 0, "haber": 17100}]', 'Prueba X14o');
  perform public.conta_traer_dar_por_bueno(v_r.id, 'Prueba X14o');
  select count(*) into n from public.journal_entry where import_run_id = v_r.id and status = 'validado' and hash is not null and hash <> 'pendiente';
  if (select status from public.import_run where id = v_r.id) <> 'dada_por_buena' or n <> 3 then
    raise exception 'PRUEBA X14o · 3: no se ha dado por buena con los 3 validados (%).', n;
  end if;
  raise notice 'PRUEBA X14o · 3: dado por bueno, con los 3 asientos validados con su huella.';
end $$;
reset role;

-- 4 · La vuelta atrás ---------------------------------------------------------------------------------------------------------
rollback to savepoint antes;
\i supabase/vuelta-atras/20261130T0515_x14o_linea_sin_cuenta.down.sql
do $$ begin
  if strpos(pg_get_functiondef('public.conta_traer_cargar(uuid,text,jsonb,text)'::regprocedure), 'X14o') > 0
     or strpos(pg_get_functiondef('public._conta_traer_seguir(uuid,timestamp with time zone)'::regprocedure), 'X14o') > 0
     or strpos(pg_get_functiondef('public.conta_traer_cargar(uuid,text,jsonb,text)'::regprocedure), 'X14n') = 0 then
    raise exception 'PRUEBA X14o · 4: la vuelta atrás no deja las dos funciones de antes (las del X14n).';
  end if;
  raise notice 'PRUEBA X14o · 4: la vuelta atrás deja las dos funciones de antes, con el X14n.';
  raise notice 'PRUEBA X14o: 4 de 4 bien.';
end $$;

rollback;

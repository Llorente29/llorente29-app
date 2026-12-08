-- supabase/staging/sql/20261214_e6d_informe_cliente_prueba.sql
--
-- SOLO STAGING. Prueba del E6d (20261214T0300_e6d_informe_cliente), que el ensayo pone delante en la misma sesión. Todo
-- en una transacción con ROLLBACK: staging no cambia. Lo nuevo (solo lee): public._conta_informe_apuntes,
-- public._conta_informe_linea, public._conta_informe_estado y public.conta_informe_cliente.
--
-- Una cuenta y una empresa INVENTADAS (T11) con las cifras de Llorente29 Food de octubre de 2026 copiadas en sus cuentas
-- (son las del informe de demostración del 07/12, no sus apuntes): ingresos 75.803,36; compras 11.560,13; personal
-- 12.611,98; otros gastos de explotación 21.207,18; resultado 22.620,69; enero–octubre de 2026, −39.158,17; enero–octubre
-- de 2025, −5.410,69. El 2025 se cierra como lo trae ERP10 (serie 9, 'migrated': «Pérdidas y Ganancias», «Cierre del
-- ejercicio» y «Apertura del ejercicio» del 2026). Por sus caminos (regla 10):
--   1. Octubre de 2026: la PyG abreviada del mes, del año y del año anterior, al céntimo; los grupos; el balance cuadra y
--      los fondos propios llevan el resultado del año (la suma de los grupos 1 a 5 es −39.158,17).
--   2. Ratios: con fondos propios negativos, ROE y autonomía en null con su motivo; liquidez y fondo de maniobra.
--   3. La serie de 12 meses (sin regularización ni cierre) y la analítica del mes por local, marca y canal: lo común sin
--      repartir y lo sin asignar aparte, y cada eje suma el resultado del mes.
--   4. Los avisos: compras bajas (noviembre y diciembre de 2025, septiembre de 2026), nóminas que faltan (febrero),
--      sin amortizaciones con inmovilizado, un local con ingresos y sin personal, y el gasto sin local, que incluye lo
--      común sin regla de reparto (Julio, 08/12: «común» sin reparto es un hueco). 4b: con regla que suma 100, lo común
--      es común y sale de lo sin local.
--   5. Diciembre de 2025: la regularización y el cierre traídos de ERP10 no vacían ni la PyG del año ni el balance.
--   6. Quien no ve la empresa no lee nada (RLS); su administrador, sí.
--   7. La vuelta atrás quita las cuatro funciones.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA E6d: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_informe_cliente(uuid,date,text)') is null then raise exception 'PRUEBA E6d · 0: falta la 0300 delante.'; end if;
end $$;
set local statement_timeout = '180s';

-- Un asiento validado: lineas = [[cuenta, debe, haber, local (L1/L2), marca (M1), canal (C1), común]]
create function pg_temp.asiento(p_fecha date, p_serie int, p_concepto text, p_origen text, p_lineas jsonb) returns uuid
language plpgsql as $$
declare
  x constant uuid := 'e6d00000-0000-4000-8000-000000000010';
  e constant uuid := 'e6d00000-0000-4000-8000-000000000011';
  v uuid; v_y uuid; l jsonb; n int := 0;
begin
  select id into v_y from public.fiscal_year where company_id = e and p_fecha between starts_on and ends_on;
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, external_program, created_by_name)
  values (x, e, v_y, p_serie, p_fecha, p_concepto, p_origen, 'borrador', case when p_origen = 'migrated' then 'ERP10' end, 'Prueba E6d') returning id into v;
  for l in select * from jsonb_array_elements(p_lineas) loop
    n := n + 1;
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, location_id, brand_id, channel_id, is_common)
    select x, e, v, n, c.id, (l ->> 1)::numeric, (l ->> 2)::numeric,
           case l ->> 3 when 'L1' then 'e6d00000-0000-4000-8000-000000000021'::uuid when 'L2' then 'e6d00000-0000-4000-8000-000000000022'::uuid end,
           case l ->> 4 when 'M1' then 'e6d00000-0000-4000-8000-000000000031'::uuid end,
           case l ->> 5 when 'C1' then 'e6d00000-0000-4000-8000-000000000041'::uuid end,
           coalesce((l ->> 6)::boolean, false)
      from public.company_account c where c.company_id = e and c.code = l ->> 0;
    if not found then raise exception 'PRUEBA E6d: no existe la cuenta %.', l ->> 0; end if;
  end loop;
  perform public.journal_entry_validar(v, 'Prueba E6d');
  return v;
end $$;

-- 0 · La cuenta, su administrador, la empresa, dos ejercicios, dos locales, una marca y un canal ------------------------
do $$
declare
  u constant uuid := 'e6d00000-0000-4000-8000-000000000001';
  x constant uuid := 'e6d00000-0000-4000-8000-000000000010';
  e constant uuid := 'e6d00000-0000-4000-8000-000000000011';
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', u, 'authenticated', 'authenticated', 'informe@e6d-prueba.test',
    extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (x, 'Prueba E6d', 'e6d-prueba', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at)
  values (u, x, 'admin', true, 'Prueba E6d', now(), now());
  insert into public.company (id, account_id, legal_name, tax_id, setup_step) values (e, x, 'Prueba E6d Informe, S.L.', 'B00000000', 'nombre');
  insert into public.locations (id, account_id, name) values
    ('e6d00000-0000-4000-8000-000000000021', x, 'Local E6d uno'), ('e6d00000-0000-4000-8000-000000000022', x, 'Local E6d dos');
  insert into public.location_company (location_id, company_id, account_id) values
    ('e6d00000-0000-4000-8000-000000000021', e, x), ('e6d00000-0000-4000-8000-000000000022', e, x);
  insert into public.brand (id, account_id, name, slug) values ('e6d00000-0000-4000-8000-000000000031', x, 'Marca E6d', 'marca-e6d');
  insert into public.sales_channel (id, account_id, name, slug, channel_type) values ('e6d00000-0000-4000-8000-000000000041', x, 'Canal E6d', 'canal-e6d', 'delivery');
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values
    (x, e, '2025', date '2025-01-01', date '2025-12-31'), (x, e, '2026', date '2026-01-01', date '2026-12-31');
  insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits, sales_tax_rate_code) values (e, x, 'pymes', 8, 'iva_reducido');
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
  select x, e, 'pymes', c.code, c.t, c.n, 'own', 'manual' from (values
    ('10000000', '100', 'Capital'), ('12100000', '121', 'Resultados negativos de ejercicios anteriores'), ('12900000', '129', 'Resultado del ejercicio'), ('21300000', '213', 'Maquinaria'),
    ('40000001', '4000', 'Proveedor E6d'), ('43000001', '4300', 'Cliente E6d'), ('46500000', '465', 'Remuneraciones pendientes'),
    ('57200001', '572', 'Banco E6d'),
    ('60000000', '600', 'Compras'), ('62100000', '621', 'Arrendamientos'), ('62300000', '623', 'Servicios de profesionales'),
    ('62900000', '629', 'Otros servicios'), ('64000000', '640', 'Sueldos y salarios'), ('64200000', '642', 'Seguridad Social'),
    ('66230000', '6623', 'Intereses de deudas con entidades de crédito'), ('67800000', '678', 'Gastos excepcionales'),
    ('70000000', '700', 'Ventas'), ('70500000', '705', 'Prestaciones de servicios'), ('76900000', '769', 'Otros ingresos financieros'),
    ('77800000', '778', 'Ingresos excepcionales')) c(code, t, n);
end $$;

-- Los asientos (los valida el administrador de la cuenta) ----------------------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"e6d00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare m int;
begin
  -- 2025: capital, gastos hasta octubre (−5.410,69), octubre neutro y noviembre −1.000. Resultado del año: −6.410,69.
  perform pg_temp.asiento('2025-01-02', 4, 'Capital', 'manual', '[["57200001",3000,0],["10000000",0,3000]]');
  perform pg_temp.asiento('2025-05-15', 2, 'Servicios de mayo', 'manual', '[["62900000",5410.69,0],["40000001",0,5410.69]]');
  perform pg_temp.asiento('2025-10-10', 1, 'Octubre de 2025', 'manual', '[["60000000",1000,0],["43000001",1000,0],["70000000",0,1000],["40000001",0,1000]]');
  perform pg_temp.asiento('2025-11-20', 2, 'Servicios de noviembre', 'manual', '[["62900000",1000,0],["40000001",0,1000]]');
  -- Como lo trae ERP10: regularización y cierre el 31/12 (serie 9) y la apertura el 01/01.
  perform pg_temp.asiento('2025-12-31', 9, 'Pérdidas y Ganancias', 'migrated',
    '[["70000000",1000,0],["12900000",6410.69,0],["60000000",0,1000],["62900000",0,6410.69]]');
  perform pg_temp.asiento('2025-12-31', 9, 'Cierre del ejercicio', 'migrated',
    '[["10000000",3000,0],["40000001",7410.69,0],["12900000",0,6410.69],["57200001",0,3000],["43000001",0,1000]]');
  perform pg_temp.asiento('2026-01-01', 9, 'Apertura del ejercicio', 'migrated',
    '[["57200001",3000,0],["43000001",1000,0],["12900000",6410.69,0],["10000000",0,3000],["40000001",0,7410.69]]');
  -- 2026: la maquinaria (sin amortizar), el gasto de marzo, el resultado de 2025 a la 121 y los meses de enero a
  -- septiembre neutros (compras y nóminas que se compensan con prestaciones), septiembre de compras bajas y febrero sin
  -- nóminas.
  perform pg_temp.asiento('2026-01-15', 2, 'Maquinaria', 'manual', '[["21300000",4496,0],["40000001",0,4496]]');
  perform pg_temp.asiento('2026-03-10', 2, 'Servicios de marzo', 'manual', '[["62900000",61778.86,0],["40000001",0,61778.86]]');
  perform pg_temp.asiento('2026-06-30', 4, 'Aplicación del resultado de 2025', 'manual', '[["12100000",6410.69,0],["12900000",0,6410.69]]');
  for m in 1..9 loop
    perform pg_temp.asiento(make_date(2026, m, 20), 1, 'Mes neutro ' || m, 'manual', case when m = 2 then
      '[["60000000",10000,0],["43000001",10000,0],["70500000",0,10000],["40000001",0,10000]]'::jsonb
    else jsonb_build_array(
      jsonb_build_array('60000000', case when m = 9 then 500 else 10000 end, 0), jsonb_build_array('64000000', 500, 0),
      jsonb_build_array('43000001', case when m = 9 then 1000 else 10500 end, 0),
      jsonb_build_array('70500000', 0, case when m = 9 then 1000 else 10500 end),
      jsonb_build_array('40000001', 0, case when m = 9 then 1000 else 10500 end)) end);
  end loop;
  -- Octubre de 2026, con las cifras de Foodint.
  perform pg_temp.asiento('2026-10-31', 1, 'Ventas de octubre', 'manual', '[
    ["43000001",75803.36,0],
    ["70000000",0,40079.54,"L1","M1","C1"], ["70000000",0,2000,"L2","M1","C1"], ["70500000",0,33723.82]]');
  perform pg_temp.asiento('2026-10-31', 2, 'Gastos de octubre', 'manual', '[
    ["60000000",11560.13,0,"L1"], ["64000000",9000,0,"L1"], ["64200000",3611.98,0,"L1"], ["62100000",1591,0,"L2"],
    ["62300000",13685.28,0,null,null,null,true], ["62900000",5930.90,0], ["67800000",6808.03,0], ["66230000",1071.84,0],
    ["40000001",0,53259.16]]');
  perform pg_temp.asiento('2026-10-31', 4, 'Ingresos varios de octubre', 'manual', '[["57200001",76.49,0],["77800000",0,63.51],["76900000",0,12.98]]');
end $$;

select set_config('request.jwt.claims', '{"sub":"e6d00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;

-- 1 · Octubre de 2026 ---------------------------------------------------------------------------------------------------
create temp table _e6d on commit drop as select public.conta_informe_cliente('e6d00000-0000-4000-8000-000000000011', date '2026-10-15') as j;
do $$
declare j jsonb := (select j from _e6d); v text;
  pyg  constant text := 'select (l ->> $2)::numeric from jsonb_array_elements($1 -> ''pyg'' -> ''lineas'') l where l ->> ''codigo'' = $3';
  bal  constant text := 'select (l ->> $2)::numeric from jsonb_array_elements($1 -> ''balance'' -> ''lineas'') l where l ->> ''codigo'' = $3';
  grp  constant text := 'select (l ->> $2)::numeric from jsonb_array_elements($1 -> ''pyg'' -> ''grupos'') l where l ->> ''codigo'' = $3';
  n numeric;
  esperado record;
begin
  if j ->> 'mes' <> '2026-10' or j #>> '{periodos,anio,desde}' <> '2026-01-01' or j #>> '{periodos,anio_anterior,hasta}' <> '2025-10-31' then
    raise exception 'PRUEBA E6d · 1: los periodos (%).', j -> 'periodos';
  end if;
  for esperado in select * from (values
      ('pyg', 'mes', '1', 75803.36), ('pyg', 'mes', '4', -11560.13), ('pyg', 'mes', '6', -12611.98), ('pyg', 'mes', '7', -21207.18),
      ('pyg', 'mes', '=A', 23679.55), ('pyg', 'mes', '=B', -1058.86), ('pyg', 'mes', '=D', 22620.69),
      ('pyg', 'anio', '=D', -39158.17), ('pyg', 'anio_anterior', '=D', -5410.69), ('pyg', 'mes_anio_anterior', '=D', 0),
      ('pyg', 'mes_anio_anterior', '1', 1000),
      ('grp', 'mes', '62', -21207.18), ('grp', 'mes', '64', -12611.98), ('grp', 'mes', '70', 75803.36),
      ('bal', 'actual', 'PNP.A.A1.VII', -39158.17), ('bal', 'actual', 'PNP.A.A1.V', -6410.69), ('bal', 'actual', 'PNP.A.A1.I', 3000),
      ('bal', 'actual', 'PNP.A.A1', -42568.86), ('bal', 'actual', 'ACT.A.II', 4496), ('bal', 'anterior', 'PNP.A.A1.VII', -5410.69),
      ('bal', 'anterior', 'PNP.A.A1', -2410.69)) x(estado, col, codigo, cifra) loop
    execute case esperado.estado when 'pyg' then pyg when 'bal' then bal else grp end into n using j, esperado.col, esperado.codigo;
    if n is distinct from esperado.cifra then
      raise exception 'PRUEBA E6d · 1: % % «%» es % y tenía que ser %.', esperado.estado, esperado.col, esperado.codigo, n, esperado.cifra;
    end if;
  end loop;
  execute bal into n using j, 'actual', '=ACT.TOTAL';
  if n is distinct from (select (l ->> 'actual')::numeric from jsonb_array_elements(j -> 'balance' -> 'lineas') l where l ->> 'codigo' = '=PNP.TOTAL') then
    raise exception 'PRUEBA E6d · 1: el balance no cuadra (%).', j -> 'balance';
  end if;
  if jsonb_array_length(j #> '{balance,sin_sitio,actual}') <> 0 then raise exception 'PRUEBA E6d · 1: cuentas sin sitio: %.', j #> '{balance,sin_sitio,actual}'; end if;
  -- La suma de los grupos 1 a 5 a 31/10 es el resultado del año (lo que dice el resultado de los fondos propios).
  select round(sum(l.debit - l.credit), 2) into n
    from public.journal_line l join public.journal_entry e on e.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where e.company_id = 'e6d00000-0000-4000-8000-000000000011' and e.status = 'validado' and e.entry_date between '2026-01-01' and '2026-10-31' and a.code ~ '^[1-5]';
  if n <> -39158.17 then raise exception 'PRUEBA E6d · 1: la suma de los grupos 1 a 5 es %.', n; end if;
  raise notice '1 OK: octubre al céntimo (75.803,36 · −11.560,13 · −12.611,98 · −21.207,18 · 22.620,69; año −39.158,17; 2025 −5.410,69), el balance cuadra.';
end $$;

-- 2 · Ratios ------------------------------------------------------------------------------------------------------------
do $$
declare r jsonb := (select j -> 'ratios' -> 'actual' from _e6d);
begin
  if r -> 'roe' ->> 'valor' is not null or r -> 'roe' ->> 'motivo' is null or r -> 'autonomia' ->> 'valor' is not null then
    raise exception 'PRUEBA E6d · 2: con fondos propios negativos, ROE y autonomía van en null con su motivo (%).', r;
  end if;
  if (r -> 'fondo_maniobra' ->> 'valor')::numeric <> round((r ->> 'activo_corriente')::numeric - (r ->> 'pasivo_corriente')::numeric, 2)
     or (r -> 'liquidez' ->> 'valor')::numeric <> round((r ->> 'activo_corriente')::numeric / (r ->> 'pasivo_corriente')::numeric, 2)
     or (r ->> 'resultado')::numeric <> -39158.17 or (r ->> 'dias')::int <> 304 then
    raise exception 'PRUEBA E6d · 2: los ratios (%).', r;
  end if;
  if (select j -> 'ratios' -> 'anterior' -> 'roe' ->> 'valor' from _e6d) is not null then
    raise exception 'PRUEBA E6d · 2: en 2025 los fondos propios también son negativos: ROE null.';
  end if;
  raise notice '2 OK: ROE y autonomía en null con su motivo; liquidez y fondo de maniobra.';
end $$;

-- 3 · Serie y analítica -------------------------------------------------------------------------------------------------
do $$
declare j jsonb := (select j from _e6d); v text; eje text; n numeric;
begin
  select string_agg((s ->> 'mes') || '=' || (s ->> 'resultado'), ' ' order by s ->> 'mes') into v from jsonb_array_elements(j -> 'serie') s;
  if v is distinct from '2025-11=-1000.00 2025-12=0.00 2026-01=0.00 2026-02=0.00 2026-03=-61778.86 2026-04=0.00 2026-05=0.00 2026-06=0.00 2026-07=0.00 2026-08=0.00 2026-09=0.00 2026-10=22620.69' then
    raise exception 'PRUEBA E6d · 3: la serie (sin regularización): %.', v;
  end if;
  foreach eje in array array['por_local', 'por_marca', 'por_canal'] loop
    select sum((f ->> 'resultado')::numeric) into n from jsonb_array_elements(j -> 'analitica' -> eje) f;
    if n <> 22620.69 then raise exception 'PRUEBA E6d · 3: % no suma el resultado del mes (%).', eje, n; end if;
  end loop;
  select string_agg((f ->> 'nombre') || ':' || (f ->> 'tipo') || ':' || (f ->> 'ingresos') || '/' || (f ->> 'gastos'), ' | ') into v
    from jsonb_array_elements(j -> 'analitica' -> 'por_local') f;
  if v is distinct from 'Local E6d dos:asignado:2000.00/1591.00 | Local E6d uno:asignado:40079.54/24172.11 | Común sin repartir:comun_sin_repartir:0.00/13685.28 | Sin asignar:sin_asignar:33800.31/13810.77' then
    raise exception 'PRUEBA E6d · 3: por local: %.', v;
  end if;
  select string_agg((f ->> 'nombre') || ':' || (f ->> 'ingresos'), ' | ') into v from jsonb_array_elements(j -> 'analitica' -> 'por_canal') f;
  if v is distinct from 'Canal E6d:42079.54 | Sin asignar:33800.31' then raise exception 'PRUEBA E6d · 3: por canal: %.', v; end if;
  raise notice '3 OK: la serie sin regularización y la analítica por local, marca y canal, con lo común y lo sin asignar aparte.';
end $$;

-- 4 · Avisos ------------------------------------------------------------------------------------------------------------
do $$
declare a jsonb := (select j -> 'avisos' from _e6d); v text;
  de constant text := 'select x from jsonb_array_elements($1) x where x ->> ''tipo'' = $2';
  x jsonb;
begin
  execute de into x using a, 'compras_bajas';
  select string_agg(m ->> 'mes', ' ' order by m ->> 'mes') into v from jsonb_array_elements(x -> 'meses') m;
  if v is distinct from '2025-11 2025-12 2026-09' or (x ->> 'mediana')::numeric <> 10000 then raise exception 'PRUEBA E6d · 4: compras bajas: %.', x; end if;
  execute de into x using a, 'nominas_faltan';
  if x -> 'meses' is distinct from '["2026-02"]'::jsonb then raise exception 'PRUEBA E6d · 4: nóminas que faltan: %.', x; end if;
  execute de into x using a, 'sin_amortizaciones';
  if (x ->> 'inmovilizado')::numeric is distinct from 4496 then raise exception 'PRUEBA E6d · 4: sin amortizaciones: %.', x; end if;
  execute de into x using a, 'local_sin_personal';
  if (x -> 'locales' -> 0 ->> 'nombre') is distinct from 'Local E6d dos' or jsonb_array_length(x -> 'locales') <> 1 then raise exception 'PRUEBA E6d · 4: local sin personal: %.', x; end if;
  execute de into x using a, 'sin_local';
  -- Sin regla de reparto, lo común es un hueco: cuenta como sin local (13.810,77 sin nada + 13.685,28 común).
  if (x ->> 'gasto_sin_local')::numeric <> 27496.05 or (x ->> 'gasto_comun')::numeric <> 13685.28 or (x ->> 'pct_gasto_sin_local')::numeric <> 51.6
     or (x ->> 'comun_se_reparte')::boolean or x ->> 'nivel' <> 'aviso' or (x ->> 'ingreso_sin_marca')::numeric <> 33800.31 then
    raise exception 'PRUEBA E6d · 4: sin local: %.', x;
  end if;
  raise notice '4 OK: compras bajas, nóminas que faltan, sin amortizaciones, local sin personal y gasto sin local (lo común sin repartir, dentro).';
end $$;

-- 4b · Con regla de reparto (60 % y 40 %), lo común es común: fuera de lo sin local y aparte en la analítica ---------------
reset role;
insert into public.allocation_rule (account_id, company_id, location_id, pct, valid_from) values
  ('e6d00000-0000-4000-8000-000000000010', 'e6d00000-0000-4000-8000-000000000011', 'e6d00000-0000-4000-8000-000000000021', 60, date '2026-01-01'),
  ('e6d00000-0000-4000-8000-000000000010', 'e6d00000-0000-4000-8000-000000000011', 'e6d00000-0000-4000-8000-000000000022', 40, date '2026-01-01');
set local role authenticated;
do $$
declare j jsonb := public.conta_informe_cliente('e6d00000-0000-4000-8000-000000000011', date '2026-10-01'); x jsonb; v text;
begin
  select a into x from jsonb_array_elements(j -> 'avisos') a where a ->> 'tipo' = 'sin_local';
  if (x ->> 'gasto_sin_local')::numeric <> 13810.77 or not (x ->> 'comun_se_reparte')::boolean then raise exception 'PRUEBA E6d · 4b: sin local con reparto: %.', x; end if;
  select string_agg(f ->> 'tipo', ' ') into v from jsonb_array_elements(j -> 'analitica' -> 'por_local') f;
  if v is distinct from 'asignado asignado comun sin_asignar' then raise exception 'PRUEBA E6d · 4b: por local con reparto: %.', v; end if;
  raise notice '4b OK: con regla de reparto que suma 100, lo común es común y no cuenta como sin local.';
end $$;

-- 5 · Diciembre de 2025: la regularización y el cierre de ERP10 no vacían nada --------------------------------------------
do $$
declare j jsonb := public.conta_informe_cliente('e6d00000-0000-4000-8000-000000000011', date '2025-12-01'); n numeric; v numeric;
begin
  select (l ->> 'anio')::numeric, (l ->> 'mes')::numeric into n, v from jsonb_array_elements(j -> 'pyg' -> 'lineas') l where l ->> 'codigo' = '=D';
  if n <> -6410.69 or v <> 0 then raise exception 'PRUEBA E6d · 5: la PyG de 2025 (año %, diciembre %).', n, v; end if;
  select (l ->> 'actual')::numeric into n from jsonb_array_elements(j -> 'balance' -> 'lineas') l where l ->> 'codigo' = 'PNP.A.A1';
  select (l ->> 'actual')::numeric into v from jsonb_array_elements(j -> 'balance' -> 'lineas') l where l ->> 'codigo' = '=ACT.TOTAL';
  if n <> -3410.69 or v <> 4000 then raise exception 'PRUEBA E6d · 5: el balance a 31/12/2025 (fondos propios %, activo %).', n, v; end if;
  raise notice '5 OK: diciembre de 2025 con la regularización y el cierre traídos de ERP10 fuera.';
end $$;

-- 6 · RLS: quien no ve la empresa no lee nada -----------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '{"sub":"e6d00000-0000-4000-8000-0000000000ff","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_informe_cliente('e6d00000-0000-4000-8000-000000000011', date '2026-10-01');
    raise exception 'PRUEBA E6d · 6: alguien de fuera ha leído el informe.' using errcode = 'RR601';
  exception when insufficient_privilege then null;
  end;
  if exists (select 1 from public._conta_informe_apuntes('e6d00000-0000-4000-8000-000000000011', '2025-01-01', '2026-12-31')) then
    raise exception 'PRUEBA E6d · 6: alguien de fuera ve los apuntes.';
  end if;
  raise notice '6 OK: quien no ve la empresa no lee nada.';
end $$;
reset role;

-- 7 · La vuelta atrás -----------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261214T0300_e6d_informe_cliente.down.sql
do $$ begin
  if to_regprocedure('public.conta_informe_cliente(uuid,date,text)') is not null or to_regprocedure('public._conta_informe_apuntes(uuid,date,date)') is not null
     or to_regprocedure('public._conta_informe_linea(uuid,text,text,text,numeric)') is not null or to_regprocedure('public._conta_informe_estado(text,text,jsonb)') is not null then
    raise exception 'PRUEBA E6d · 7: la vuelta atrás no quita las cuatro funciones.';
  end if;
  raise notice '7 OK: la vuelta atrás las quita.';
end $$;

rollback;

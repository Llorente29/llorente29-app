-- supabase/staging/sql/20261216_e6an_analitica_meses_prueba.sql
--
-- SOLO STAGING. Prueba del E6an (20261216T0410_e6an_analitica_meses), que el ensayo pone delante en la misma sesión. Todo
-- en una transacción con ROLLBACK: staging no cambia. Lo nuevo (solo lee): public.conta_analitica_meses.
--
-- Una cuenta y una empresa INVENTADAS, con dos locales y una marca. Por sus caminos:
--   1. Octubre de 2026 por local: cada local con sus ingresos, materia prima (60), personal (64), alquiler (621),
--      comisiones (623), otros gastos y resultado; lo común sin regla de reparto, «comun_sin_repartir»; lo sin local,
--      «sin_asignar»; y cada eje suma el resultado de la empresa en el mes.
--   2. Los 24 meses: octubre de 2025 sale (el año pasado) y septiembre de 2024 no (fuera de la ventana); el primer mes con
--      local y con marca; la regularización no cuenta.
--   3. Por marca: lo que lleva marca, y lo demás sin asignar.
--   4. Con regla de reparto que suma 100, lo común es «comun».
--   5. Quien no ve la empresa no lee nada (RLS).
--   6. La vuelta atrás quita la función.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA E6an: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_analitica_meses(uuid,date)') is null then raise exception 'PRUEBA E6an · 0: falta la 0410 delante.'; end if;
end $$;
set local statement_timeout = '180s';

-- Un asiento validado: lineas = [[cuenta, debe, haber, local (L1/L2), marca (M1), común]]
create function pg_temp.asiento(p_fecha date, p_concepto text, p_origen text, p_lineas jsonb) returns uuid
language plpgsql as $$
declare
  x constant uuid := 'e6a00000-0000-4000-8000-000000000010';
  e constant uuid := 'e6a00000-0000-4000-8000-000000000011';
  v uuid; v_y uuid; l jsonb; n int := 0;
begin
  select id into v_y from public.fiscal_year where company_id = e and p_fecha between starts_on and ends_on;
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, external_program, created_by_name)
  values (x, e, v_y, case when p_origen = 'migrated' then 9 else 1 end, p_fecha, p_concepto, p_origen, 'borrador', case when p_origen = 'migrated' then 'ERP10' end, 'Prueba E6an')
  returning id into v;
  for l in select * from jsonb_array_elements(p_lineas) loop
    n := n + 1;
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, location_id, brand_id, is_common)
    select x, e, v, n, c.id, (l ->> 1)::numeric, (l ->> 2)::numeric,
           case l ->> 3 when 'L1' then 'e6a00000-0000-4000-8000-000000000021'::uuid when 'L2' then 'e6a00000-0000-4000-8000-000000000022'::uuid end,
           case l ->> 4 when 'M1' then 'e6a00000-0000-4000-8000-000000000031'::uuid end,
           coalesce((l ->> 5)::boolean, false)
      from public.company_account c where c.company_id = e and c.code = l ->> 0;
    if not found then raise exception 'PRUEBA E6an: no existe la cuenta %.', l ->> 0; end if;
  end loop;
  perform public.journal_entry_validar(v, 'Prueba E6an');
  return v;
end $$;

-- 0 · La cuenta, su administrador, la empresa, tres ejercicios, dos locales y una marca ---------------------------------
do $$
declare
  u constant uuid := 'e6a00000-0000-4000-8000-000000000001';
  x constant uuid := 'e6a00000-0000-4000-8000-000000000010';
  e constant uuid := 'e6a00000-0000-4000-8000-000000000011';
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', u, 'authenticated', 'authenticated', 'analitica@e6an-prueba.test',
    extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (x, 'Prueba E6an', 'e6an-prueba', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at)
  values (u, x, 'admin', true, 'Prueba E6an', now(), now());
  insert into public.company (id, account_id, legal_name, tax_id, setup_step) values (e, x, 'Prueba E6an Analítica, S.L.', 'B00000000', 'nombre');
  insert into public.locations (id, account_id, name) values
    ('e6a00000-0000-4000-8000-000000000021', x, 'Local E6an uno'), ('e6a00000-0000-4000-8000-000000000022', x, 'Local E6an dos');
  insert into public.location_company (location_id, company_id, account_id) values
    ('e6a00000-0000-4000-8000-000000000021', e, x), ('e6a00000-0000-4000-8000-000000000022', e, x);
  insert into public.brand (id, account_id, name, slug) values ('e6a00000-0000-4000-8000-000000000031', x, 'Marca E6an', 'marca-e6an');
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values
    (x, e, '2024', date '2024-01-01', date '2024-12-31'), (x, e, '2025', date '2025-01-01', date '2025-12-31'), (x, e, '2026', date '2026-01-01', date '2026-12-31');
  insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits, sales_tax_rate_code) values (e, x, 'pymes', 8, 'iva_reducido');
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
  select x, e, 'pymes', c.code, c.t, c.n, 'own', 'manual' from (values
    ('12900000', '129', 'Resultado del ejercicio'), ('40000001', '4000', 'Proveedor E6an'), ('43000001', '4300', 'Cliente E6an'),
    ('60000000', '600', 'Compras'), ('62100000', '621', 'Arrendamientos'), ('62300000', '623', 'Servicios de profesionales'),
    ('62900000', '629', 'Otros servicios'), ('64000000', '640', 'Sueldos y salarios'), ('70000000', '700', 'Ventas')) c(code, t, n);
end $$;

select set_config('request.jwt.claims', '{"sub":"e6a00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$ begin
  -- Octubre de 2026. Local uno: ventas 1.000 (marca), compras 300, personal 200, alquiler 100, comisión 50, otros 25 → 325.
  perform pg_temp.asiento('2026-10-05', 'Ventas uno', 'manual', '[["43000001",1000,0],["70000000",0,1000,"L1","M1"]]');
  perform pg_temp.asiento('2026-10-06', 'Gastos uno', 'manual',
    '[["60000000",300,0,"L1"],["64000000",200,0,"L1"],["62100000",100,0,"L1"],["62300000",50,0,"L1"],["62900000",25,0,"L1"],["40000001",0,675]]');
  -- Local dos: ventas 500 (sin marca), compras 400 → 100.
  perform pg_temp.asiento('2026-10-07', 'Ventas y compras dos', 'manual', '[["43000001",500,0],["70000000",0,500,"L2"],["60000000",400,0,"L2"],["40000001",0,400]]');
  -- Común (sin regla de reparto): otros 80. Sin local: otros 20.
  perform pg_temp.asiento('2026-10-08', 'Común', 'manual', '[["62900000",80,0,null,null,true],["62900000",20,0],["40000001",0,100]]');
  -- Octubre de 2025 (el año pasado): local uno, ventas 700.
  perform pg_temp.asiento('2025-10-10', 'Octubre 2025', 'manual', '[["43000001",700,0],["70000000",0,700,"L1"]]');
  -- Septiembre de 2024: fuera de los 24 meses.
  perform pg_temp.asiento('2024-09-10', 'Septiembre 2024', 'manual', '[["43000001",999,0],["70000000",0,999,"L2"]]');
  -- La regularización de 2025, como la trae ERP10 (serie 9, el último día, con la 129): no cuenta.
  perform pg_temp.asiento('2025-12-31', 'Pérdidas y Ganancias', 'migrated', '[["70000000",700,0,"L1"],["12900000",0,700]]');
end $$;

set local role authenticated;
do $$
declare
  j jsonb := public.conta_analitica_meses('e6a00000-0000-4000-8000-000000000011', date '2026-10-15');
  f jsonb; v text; s numeric;
begin
  -- 1 · Octubre por local
  select x into f from jsonb_array_elements(j -> 'filas') x where x ->> 'eje' = 'local' and x ->> 'mes' = '2026-10' and x ->> 'nombre' = 'Local E6an uno';
  if f is null or (f ->> 'ingresos')::numeric <> 1000 or (f ->> 'materia_prima')::numeric <> 300 or (f ->> 'personal')::numeric <> 200
     or (f ->> 'alquiler')::numeric <> 100 or (f ->> 'comisiones')::numeric <> 50 or (f ->> 'otros')::numeric <> 25 or (f ->> 'resultado')::numeric <> 325 then
    raise exception 'PRUEBA E6an · 1: local uno %.', f;
  end if;
  select string_agg(x ->> 'tipo' || ':' || trim_scale((x ->> 'resultado')::numeric), ' ' order by x ->> 'tipo', x ->> 'nombre') into v
    from jsonb_array_elements(j -> 'filas') x where x ->> 'eje' = 'local' and x ->> 'mes' = '2026-10';
  if v is distinct from 'asignado:100 asignado:325 comun_sin_repartir:-80 sin_asignar:-20' then raise exception 'PRUEBA E6an · 1: por local %.', v; end if;
  select sum((x ->> 'resultado')::numeric) into s from jsonb_array_elements(j -> 'filas') x where x ->> 'eje' = 'marca' and x ->> 'mes' = '2026-10';
  if s <> 325 then raise exception 'PRUEBA E6an · 1: por marca suma %.', s; end if;
  raise notice '1 OK: octubre por local, con lo común sin repartir y lo sin local aparte (%).', v;
  -- 2 · Los 24 meses
  if j ->> 'desde' <> '2024-11' or j ->> 'mes' <> '2026-10' then raise exception 'PRUEBA E6an · 2: ventana % – %.', j ->> 'desde', j ->> 'mes'; end if;
  if not exists (select 1 from jsonb_array_elements(j -> 'filas') x where x ->> 'mes' = '2025-10' and x ->> 'eje' = 'local' and (x ->> 'ingresos')::numeric = 700) then
    raise exception 'PRUEBA E6an · 2: falta octubre de 2025.';
  end if;
  if exists (select 1 from jsonb_array_elements(j -> 'filas') x where x ->> 'mes' < '2024-11' or x ->> 'mes' = '2025-12') then
    raise exception 'PRUEBA E6an · 2: sale algo fuera de la ventana o la regularización (%).', j -> 'filas';
  end if;
  if j ->> 'primer_mes_con_local' <> '2025-10' or j ->> 'primer_mes_con_marca' <> '2026-10' then
    raise exception 'PRUEBA E6an · 2: primeros meses % y %.', j ->> 'primer_mes_con_local', j ->> 'primer_mes_con_marca';
  end if;
  if (j ->> 'comun_se_reparte')::boolean then raise exception 'PRUEBA E6an · 2: sin regla, lo común no se reparte.'; end if;
  raise notice '2 OK: 24 meses, sin la regularización, y el primer mes con local y con marca.';
  -- 3 · Por marca
  select string_agg(x ->> 'tipo' || ':' || trim_scale((x ->> 'ingresos')::numeric), ' ' order by x ->> 'tipo') into v
    from jsonb_array_elements(j -> 'filas') x where x ->> 'eje' = 'marca' and x ->> 'mes' = '2026-10';
  if v is distinct from 'asignado:1000 sin_asignar:500' then raise exception 'PRUEBA E6an · 3: por marca %.', v; end if;
  raise notice '3 OK: por marca (%).', v;
end $$;
reset role;

-- 4 · Con regla de reparto que suma 100, lo común es común ----------------------------------------------------------------
insert into public.allocation_rule (account_id, company_id, location_id, pct, valid_from) values
  ('e6a00000-0000-4000-8000-000000000010', 'e6a00000-0000-4000-8000-000000000011', 'e6a00000-0000-4000-8000-000000000021', 70, date '2026-01-01'),
  ('e6a00000-0000-4000-8000-000000000010', 'e6a00000-0000-4000-8000-000000000011', 'e6a00000-0000-4000-8000-000000000022', 30, date '2026-01-01');
set local role authenticated;
do $$
declare j jsonb := public.conta_analitica_meses('e6a00000-0000-4000-8000-000000000011', date '2026-10-01');
begin
  if not (j ->> 'comun_se_reparte')::boolean
     or not exists (select 1 from jsonb_array_elements(j -> 'filas') x where x ->> 'mes' = '2026-10' and x ->> 'tipo' = 'comun' and x ->> 'nombre' = 'Común') then
    raise exception 'PRUEBA E6an · 4: con regla, %.', j;
  end if;
  raise notice '4 OK: con regla de reparto que suma 100, lo común es común.';
end $$;
reset role;

-- 5 · RLS: quien no ve la empresa no lee nada -------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"e6a00000-0000-4000-8000-0000000000ff","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_analitica_meses('e6a00000-0000-4000-8000-000000000011', date '2026-10-01');
    raise exception 'PRUEBA E6an · 5: alguien de fuera ha leído la analítica.' using errcode = 'RR601';
  exception when insufficient_privilege then null;
  end;
  raise notice '5 OK: quien no ve la empresa no lee nada.';
end $$;
reset role;

-- 6 · La vuelta atrás -------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261216T0410_e6an_analitica_meses.down.sql
do $$ begin
  if to_regprocedure('public.conta_analitica_meses(uuid,date)') is not null then raise exception 'PRUEBA E6an · 6: la vuelta atrás no quita la función.'; end if;
  raise notice '6 OK: la vuelta atrás la quita.';
end $$;

rollback;

-- supabase/staging/sql/20261216_mfc_marca_varias_subcuentas_prueba.sql
--
-- SOLO STAGING. Prueba de la MFC (20261216T1130_mfc_marca_varias_subcuentas y 20261216T1131_mfc_subcuentas_de_la_70000011),
-- que el ensayo pone delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que
-- cambia: public._conta_informe_apuntes (la marca de cada apunte) y public._journal_entry_validar (la marca al validar);
-- y lo nuevo: public._conta_marca_al_validar, public.conta_marca_subcuenta, public.conta_subcuenta_marca, public.conta_marca_de_apunte,
-- public.conta_marcas_subcuentas, public.conta_marca_subcuenta_poner y public.conta_marca_subcuenta_quitar.
--
-- Una cuenta INVENTADA (X, con su administrador U) y su empresa E, con dos marcas: L (principal 70000011 / 70800011 en
-- conta_ventas_marca) y M (principal 70000021). Otra cuenta Y con su usuario V, para la RLS. Por sus CAMINOS (regla 10):
--   1. Un asiento validado de octubre con 100 en la 70000012 y −5 en la 70800012, sin marca: «sin marca» en el informe.
--   2. Como el administrador: la 70000012 y la 70800012 a L con su nombre comercial. La pantalla lo lee. El informe
--      (conta_informe_cliente, analítica por marca) pone L = 95 y sin marca baja lo mismo; el apunte guardado NO cambia.
--      conta_marca_de_apunte da L; con marca propia, la suya.
--   3. Lo que no vale: la principal de L para M, una cuenta que no es de ventas, la 708 como ventas, la de L para M.
--   4. Validar un asiento nuevo con la 70000012 sin marca: el apunte se guarda con L; uno con marca M, se queda en M; la
--      cadena de huellas sigue íntegra.
--   5. Quitar: la principal no; la 70000012 sí, y el apunte del paso 1 vuelve a «sin marca» (el del 4 conserva L).
--   6. Quién: V (otra cuenta) no ve las filas, ni lee ni escribe las de E; sin sesión no se llama.
--   7. La 1131 en staging no hace nada (su empresa no está).
--   8. La vuelta atrás (1131 y 1130): todo fuera y _conta_informe_apuntes y _journal_entry_validar como antes; y otra vez delante.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA MFC: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_marca_subcuenta') is null or to_regprocedure('public.conta_marca_de_apunte(uuid,uuid,uuid)') is null then
    raise exception 'PRUEBA MFC · 0: falta la 1130 delante.';
  end if;
end $$;
set local statement_timeout = '180s';

create temp table _mfc (clave text primary key, id uuid, x jsonb) on commit drop;
grant all on _mfc to authenticated, anon;

-- ── 0 · La cuenta X, su administrador U, la empresa E, las marcas L y M; la cuenta Y con V ────────────────────────────
do $$
declare
  u constant uuid := 'a3fc0000-0000-4000-8000-000000000001';
  v constant uuid := 'a3fc0000-0000-4000-8000-000000000002';
  x constant uuid := 'a3fc0000-0000-4000-8000-000000000010';
  y constant uuid := 'a3fc0000-0000-4000-8000-000000000011';
  e constant uuid := 'a3fc0000-0000-4000-8000-000000000020';
  l constant uuid := 'a3fc0000-0000-4000-8000-000000000031';
  m constant uuid := 'a3fc0000-0000-4000-8000-000000000032';
  fy uuid;
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', u, 'authenticated', 'authenticated', 'u@mfc-prueba.test',
          extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
         ('00000000-0000-0000-0000-000000000000', v, 'authenticated', 'authenticated', 'v@mfc-prueba.test',
          extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values
    (x, 'Prueba MFC', 'mfc-prueba', 'active', 'otra_actividad', 'contabilidad'),
    (y, 'Prueba MFC otra', 'mfc-prueba-otra', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at)
  values (u, x, 'admin', true, 'Prueba MFC', now(), now()), (v, y, 'admin', true, 'Prueba MFC otra', now(), now());
  insert into public.company (id, account_id, legal_name, tax_id, setup_step) values (e, x, 'Prueba MFC, S.L.', 'A00000000', 'nombre');
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (x, e, '2026', date '2026-01-01', date '2026-12-31') returning id into fy;
  insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits, sales_tax_rate_code) values (e, x, 'pymes', 8, 'iva_reducido');
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source) values
    (x, e, 'pymes', '70000000', '700', 'Ventas de mercaderías', 'template', 'serie'),
    (x, e, 'pymes', '70000011', '700', 'Ventas marca L', 'own', 'manual'),
    (x, e, 'pymes', '70000012', '700', 'Ventas nombre comercial de L', 'own', 'manual'),
    (x, e, 'pymes', '70000021', '700', 'Ventas marca M', 'own', 'manual'),
    (x, e, 'pymes', '70800000', '7080', 'Devoluciones de ventas', 'template', 'serie'),
    (x, e, 'pymes', '70800011', '7080', 'Devoluciones marca L', 'own', 'manual'),
    (x, e, 'pymes', '70800012', '7080', 'Devoluciones nombre comercial de L', 'own', 'manual'),
    (x, e, 'pymes', '57000000', '570', 'Caja, efectivo', 'template', 'serie');
  insert into public.brand (id, account_id, name, slug, ownership_type) values
    (l, x, 'Marca L de prueba', 'mfc-l', 'own'), (m, x, 'Marca M de prueba', 'mfc-m', 'own');
  insert into public.conta_ventas_marca (company_id, account_id, brand_id, papel, company_account_id, created_by_name)
  select e, x, l, 'ventas', id, 'Prueba MFC' from public.company_account where company_id = e and code = '70000011'
  union all select e, x, l, 'devoluciones', id, 'Prueba MFC' from public.company_account where company_id = e and code = '70800011'
  union all select e, x, m, 'ventas', id, 'Prueba MFC' from public.company_account where company_id = e and code = '70000021';
  insert into _mfc values ('fy', fy, null);
end $$;

-- Un asiento manual en borrador: [(código, debe, haber, marca)].
create or replace function pg_temp.mfc_asiento(p_dia date, p_lineas jsonb) returns uuid language plpgsql as $$
declare x constant uuid := 'a3fc0000-0000-4000-8000-000000000010'; e constant uuid := 'a3fc0000-0000-4000-8000-000000000020';
        r jsonb; v_id uuid; n int := 0;
begin
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status)
  values (x, e, (select id from _mfc where clave = 'fy'), 1, p_dia, 'Prueba MFC', 'manual', 'borrador') returning id into v_id;
  for r in select * from jsonb_array_elements(p_lineas) loop
    n := n + 1;
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, brand_id)
    values (x, e, v_id, n, (select id from public.company_account where company_id = e and code = r ->> 0),
            (r ->> 1)::numeric, (r ->> 2)::numeric, nullif(r ->> 3, '')::uuid);
  end loop;
  return v_id;
end $$;

-- Lo de octubre por marca, del informe: {marca o «sin»: ingresos}.
create or replace function pg_temp.mfc_por_marca() returns jsonb language sql as $$
  select coalesce(jsonb_object_agg(coalesce(f ->> 'id', 'sin'), (f ->> 'ingresos')::numeric), '{}')
    from jsonb_array_elements(public.conta_informe_cliente('a3fc0000-0000-4000-8000-000000000020', date '2026-10-01') -> 'analitica' -> 'por_marca') f
$$;

-- ── 1 · Un asiento validado sin marca, antes de nada ─────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"a3fc0000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare e1 uuid; p jsonb;
begin
  e1 := pg_temp.mfc_asiento(date '2026-10-15', '[["57000000", 95, 0, ""], ["70000012", 0, 100, ""], ["70800012", 5, 0, ""]]');
  perform public.journal_entry_validar(e1);
  insert into _mfc values ('e1', e1, null);
  if exists (select 1 from public.journal_line where entry_id = e1 and brand_id is not null) then
    raise exception 'PRUEBA MFC · 1: sin subcuentas adicionales, validar puso marca.';
  end if;
  p := pg_temp.mfc_por_marca();
  if (p ->> 'sin')::numeric is distinct from 95 or p ? 'a3fc0000-0000-4000-8000-000000000031' then
    raise exception 'PRUEBA MFC · 1: antes de nada, el informe debía dar 95 sin marca y nada en L: %', p;
  end if;
  raise notice 'PRUEBA MFC · 1: validado sin marca; el informe: %', p;
end $$;

-- ── 2 · Como el administrador: la 70000012 y la 70800012 a L ─────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare e constant uuid := 'a3fc0000-0000-4000-8000-000000000020'; l constant uuid := 'a3fc0000-0000-4000-8000-000000000031';
        r jsonb; s jsonb; p jsonb; c12 uuid; c812 uuid;
begin
  select id into c12 from public.company_account where company_id = e and code = '70000012';
  select id into c812 from public.company_account where company_id = e and code = '70800012';
  r := public.conta_marca_subcuenta_poner(e, l, c12, 'Nombre comercial de prueba');
  if r ->> 'papel' <> 'ventas' or strpos(r ->> 'texto', '1 apuntes ya validados') = 0 then raise exception 'PRUEBA MFC · 2: poner la 70000012: %', r; end if;
  r := public.conta_marca_subcuenta_poner(e, l, c812, '  Nombre comercial de prueba ');
  if r ->> 'papel' <> 'devoluciones' then raise exception 'PRUEBA MFC · 2: la 70800012 debía ir como devoluciones: %', r; end if;
  s := public.conta_marcas_subcuentas(e);
  if not (s ->> 'puede')::boolean or jsonb_array_length(s -> 'marcas') <> 2
     or (select jsonb_array_length(x -> 'subcuentas') from jsonb_array_elements(s -> 'marcas') x where x ->> 'id' = l::text) <> 4
     or exists (select 1 from jsonb_array_elements(s -> 'libres') z where z ->> 'cuenta' in ('70000012', '70800012', '70000011')) then
    raise exception 'PRUEBA MFC · 2: la pantalla no lo lee como se espera: %', s;
  end if;
  if (select (z ->> 'importe')::numeric from jsonb_array_elements(s -> 'marcas') x, jsonb_array_elements(x -> 'subcuentas') z
       where x ->> 'id' = l::text and z ->> 'cuenta' = '70000012') <> 100 then
    raise exception 'PRUEBA MFC · 2: la 70000012 debía decir 100 en el año: %', s;
  end if;
  p := pg_temp.mfc_por_marca();
  if (p ->> l::text)::numeric is distinct from 95 or p ? 'sin' then
    raise exception 'PRUEBA MFC · 2: el informe debía dar 95 en L y nada sin marca: %', p;
  end if;
  if exists (select 1 from public.journal_line where entry_id = (select id from _mfc where clave = 'e1') and brand_id is not null) then
    raise exception 'PRUEBA MFC · 2: poner una subcuenta tocó un apunte validado.';
  end if;
  if public.conta_marca_de_apunte(e, c12, null) is distinct from l
     or public.conta_marca_de_apunte(e, c12, 'a3fc0000-0000-4000-8000-000000000032') <> 'a3fc0000-0000-4000-8000-000000000032'
     or public.conta_marca_de_apunte(e, (select id from public.company_account where company_id = e and code = '57000000'), null) is not null then
    raise exception 'PRUEBA MFC · 2: conta_marca_de_apunte no da la marca de cada apunte.';
  end if;
  raise notice 'PRUEBA MFC · 2: puestas a L; el informe: %', p;
end $$;

-- ── 3 · Lo que no vale ───────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare e constant uuid := 'a3fc0000-0000-4000-8000-000000000020'; m constant uuid := 'a3fc0000-0000-4000-8000-000000000032';
        k text; c uuid;
begin
  foreach k in array array['70000011', '57000000', '70000012'] loop
    select id into c from public.company_account where company_id = e and code = k;
    begin
      perform public.conta_marca_subcuenta_poner(e, m, c, 'No debería');
      raise exception 'PRUEBA MFC · 3: la % se dejó poner a M.', k;
    exception when sqlstate '22023' or unique_violation then null;
    end;
  end loop;
  begin
    perform public.conta_marca_subcuenta_poner(e, m, (select id from public.company_account where company_id = e and code = '70000000'), '');
    raise exception 'PRUEBA MFC · 3: sin nombre comercial se dejó poner.';
  exception when sqlstate '22023' then null;
  end;
  raise notice 'PRUEBA MFC · 3: la principal de otra, una que no es de ventas, la de otra marca y sin nombre: no.';
end $$;
reset role;

-- ── 4 · Validar con la 70000012 sin marca: se guarda con L ───────────────────────────────────────────────────────────
do $$
declare l constant uuid := 'a3fc0000-0000-4000-8000-000000000031'; m constant uuid := 'a3fc0000-0000-4000-8000-000000000032';
        e2 uuid;
begin
  e2 := pg_temp.mfc_asiento(date '2026-10-20', format('[["57000000", 70, 0, ""], ["70000012", 0, 50, ""], ["70000012", 0, 20, "%s"]]', m)::jsonb);
  perform public.journal_entry_validar(e2);
  insert into _mfc values ('e2', e2, null);
  if (select brand_id from public.journal_line where entry_id = e2 and position = 2) is distinct from l
     or (select brand_id from public.journal_line where entry_id = e2 and position = 3) is distinct from m
     or (select brand_id from public.journal_line where entry_id = e2 and position = 1) is not null then
    raise exception 'PRUEBA MFC · 4: al validar, la 70000012 sin marca debía quedar en L, la de M en M y la caja sin marca.';
  end if;
  if (select status from public.journal_entry where id = e2) <> 'validado' or public._conta_cadena_rota('a3fc0000-0000-4000-8000-000000000020') <> 0 then
    raise exception 'PRUEBA MFC · 4: el asiento no quedó validado o la cadena de huellas se rompió.';
  end if;
  raise notice 'PRUEBA MFC · 4: al validar, L en la 70000012 sin marca, M donde se puso; la cadena, íntegra.';
end $$;

-- ── 5 · Quitar ───────────────────────────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare e constant uuid := 'a3fc0000-0000-4000-8000-000000000020'; l constant uuid := 'a3fc0000-0000-4000-8000-000000000031';
        r jsonb; p jsonb;
begin
  begin
    perform public.conta_marca_subcuenta_quitar(e, (select id from public.company_account where company_id = e and code = '70000011'));
    raise exception 'PRUEBA MFC · 5: se dejó quitar la principal.';
  exception when sqlstate '22023' then null;
  end;
  r := public.conta_marca_subcuenta_quitar(e, (select id from public.company_account where company_id = e and code = '70000012'));
  if strpos(r ->> 'texto', 'Quitada') = 0 then raise exception 'PRUEBA MFC · 5: quitar no lo dice: %', r; end if;
  p := pg_temp.mfc_por_marca();
  -- e1: 100 vuelve a sin marca; su −5 (70800012) sigue en L; e2: 50 en L (guardado) y 20 en M.
  if (p ->> 'sin')::numeric is distinct from 100 or (p ->> l::text)::numeric is distinct from 45
     or (p ->> 'a3fc0000-0000-4000-8000-000000000032')::numeric is distinct from 20 then
    raise exception 'PRUEBA MFC · 5: después de quitar, el informe debía dar sin 100, L 45 y M 20: %', p;
  end if;
  raise notice 'PRUEBA MFC · 5: la principal no se quita; la 70000012 sí, y el informe: %', p;
end $$;
reset role;

-- ── 6 · Quién ────────────────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"a3fc0000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
do $$
declare e constant uuid := 'a3fc0000-0000-4000-8000-000000000020';
begin
  if exists (select 1 from public.conta_marca_subcuenta) or exists (select 1 from public.conta_subcuenta_marca where company_id = e) then
    raise exception 'PRUEBA MFC · 6: V ve las subcuentas de E.';
  end if;
  begin
    perform public.conta_marcas_subcuentas(e);
    raise exception 'PRUEBA MFC · 6: V lee las de E.';
  exception when sqlstate 'P0002' then null;
  end;
  begin
    perform public.conta_marca_subcuenta_poner(e, 'a3fc0000-0000-4000-8000-000000000031', (select id from public.company_account where code = '70000012' limit 1), 'X');
    raise exception 'PRUEBA MFC · 6: V escribe en E.';
  exception when sqlstate 'P0002' or sqlstate '22023' then null;
  end;
  begin
    insert into public.conta_marca_subcuenta (account_id, company_id, brand_id, papel, company_account_id, nombre_comercial)
    values ('a3fc0000-0000-4000-8000-000000000011', e, 'a3fc0000-0000-4000-8000-000000000031', 'ventas', gen_random_uuid(), 'X');
    raise exception 'PRUEBA MFC · 6: V inserta en la tabla.';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
do $$ begin
  begin
    perform public.conta_marcas_subcuentas('a3fc0000-0000-4000-8000-000000000020');
    raise exception 'PRUEBA MFC · 6: sin sesión se puede llamar.';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PRUEBA MFC · 6: V no ve ni toca lo de E; sin sesión no se llama.';
end $$;
reset role;

-- ── 7 · La 1131 en staging no hace nada ──────────────────────────────────────────────────────────────────────────────
do $$ begin
  if exists (select 1 from public.conta_marca_subcuenta where company_id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9') then
    raise exception 'PRUEBA MFC · 7: la 1131 escribió en staging.';
  end if;
  raise notice 'PRUEBA MFC · 7: la 1131 no hace nada en staging.';
end $$;

-- ── 8 · La vuelta atrás, y otra vez delante ──────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261216T1131_mfc_subcuentas_de_la_70000011.down.sql
\i supabase/vuelta-atras/20261216T1130_mfc_marca_varias_subcuentas.down.sql
do $$ begin
  if to_regclass('public.conta_marca_subcuenta') is not null or to_regclass('public.conta_subcuenta_marca') is not null
     or to_regprocedure('public.conta_marca_de_apunte(uuid,uuid,uuid)') is not null
     or strpos((select prosrc from pg_proc where oid = 'public._journal_entry_validar(uuid,text)'::regprocedure), '_conta_marca_al_validar') > 0
     or to_regprocedure('public._conta_marca_al_validar(uuid)') is not null
     or strpos((select prosrc from pg_proc where oid = 'public._conta_informe_apuntes(uuid,date,date)'::regprocedure), 'conta_subcuenta_marca') > 0 then
    raise exception 'PRUEBA MFC · 8: la vuelta atrás no lo deja todo como antes.';
  end if;
  raise notice 'PRUEBA MFC · 8: la vuelta atrás quita todo y _conta_informe_apuntes vuelve a la del E6d.';
end $$;
\i supabase/migrations/20261216T1130_mfc_marca_varias_subcuentas.sql
\i supabase/migrations/20261216T1131_mfc_subcuentas_de_la_70000011.sql
do $$ begin
  if to_regclass('public.conta_marca_subcuenta') is null or strpos((select prosrc from pg_proc where oid = 'public._conta_informe_apuntes(uuid,date,date)'::regprocedure), 'conta_subcuenta_marca') = 0 then
    raise exception 'PRUEBA MFC · 8: otra vez delante, no queda.';
  end if;
end $$;

rollback;

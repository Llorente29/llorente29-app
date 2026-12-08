-- supabase/staging/sql/20261215_e6t_tesoreria_prevision_prueba.sql
--
-- SOLO STAGING. Prueba del E6t (20261215T0310_e6t_tesoreria_prevision), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. Lo nuevo (solo lee): public.conta_tesoreria_prevision.
--
-- Una cuenta y una empresa INVENTADAS, «hoy» el 08/12/2026. Por sus caminos:
--   1. En bancos: el último extracto de cada cuenta (no uno anterior); la cuenta sin extracto, sin saldo.
--   2. El ritmo de las 12 semanas: un cobro y un pago a proveedor cuentan; un traspaso entre bancos propios, el pago de
--      la nómina y la cuota del préstamo, no.
--   3. Lo que sale con fecha: nóminas (la 465 del asiento con 640) y seguros sociales (la 476 de esos asientos) a fin
--      de mes, por la media de septiembre a noviembre; retenciones del 4.º trimestre (la 4751 apuntada, estimado) el
--      20/01; el IVA del 4.º con el importe ya calculado del modelo en Obligaciones, su día (no estimado); la cuota del préstamo de su cuadro (no la ya pasada ni
--      la de fuera de los 90 días); el alquiler con su IVA y su retención el día del contrato.
--   4. Un modelo que no hay que pagar (sin obligación) no sale.
--   5. Quien no ve la empresa no lee nada (RLS).
--   6. La vuelta atrás quita la función.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA E6t: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_tesoreria_prevision(uuid,date)') is null then raise exception 'PRUEBA E6t · 0: falta la 0310 delante.'; end if;
end $$;
set local statement_timeout = '180s';

-- Un asiento validado: lineas = [[cuenta, debe, haber, base de la retención (solo la 4751: tipo «trabajo», modelo 111)]]
create function pg_temp.asiento(p_fecha date, p_concepto text, p_lineas jsonb) returns uuid
language plpgsql as $$
declare
  x constant uuid := 'e6700000-0000-4000-8000-000000000010';
  e constant uuid := 'e6700000-0000-4000-8000-000000000011';
  v uuid; v_y uuid; l jsonb; n int := 0;
begin
  select id into v_y from public.fiscal_year where company_id = e and p_fecha between starts_on and ends_on;
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, created_by_name)
  values (x, e, v_y, 1, p_fecha, p_concepto, 'manual', 'borrador', 'Prueba E6t') returning id into v;
  for l in select * from jsonb_array_elements(p_lineas) loop
    n := n + 1;
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, withholding_rate_id, withholding_base, withholding_model)
    select x, e, v, n, c.id, (l ->> 1)::numeric, (l ->> 2)::numeric,
           case when l ->> 3 is not null then (select id from public.withholding_rate where code = 'trabajo' and is_system and valid_to is null limit 1) end,
           (l ->> 3)::numeric, case when l ->> 3 is not null then '111' end
      from public.company_account c where c.company_id = e and c.code = l ->> 0;
    if not found then raise exception 'PRUEBA E6t: no existe la cuenta %.', l ->> 0; end if;
  end loop;
  perform public.journal_entry_validar(v, 'Prueba E6t');
  return v;
end $$;

-- 0 · La cuenta, su administrador, la empresa, el ejercicio, las cuentas, los bancos, los contratos y el modelo ---------
do $$
declare
  u constant uuid := 'e6700000-0000-4000-8000-000000000001';
  x constant uuid := 'e6700000-0000-4000-8000-000000000010';
  e constant uuid := 'e6700000-0000-4000-8000-000000000011';
  b1 constant uuid := 'e6700000-0000-4000-8000-000000000021';
  b2 constant uuid := 'e6700000-0000-4000-8000-000000000022';
  b3 constant uuid := 'e6700000-0000-4000-8000-000000000023';
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', u, 'authenticated', 'authenticated', 'tesoreria@e6t-prueba.test',
    extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (x, 'Prueba E6t', 'e6t-prueba', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at)
  values (u, x, 'admin', true, 'Prueba E6t', now(), now());
  insert into public.company (id, account_id, legal_name, tax_id, setup_step) values (e, x, 'Prueba E6t Tesorería, S.L.', 'B00000000', 'nombre');
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (x, e, '2026', date '2026-01-01', date '2026-12-31');
  insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits, sales_tax_rate_code) values (e, x, 'pymes', 8, 'iva_reducido');
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
  select x, e, 'pymes', c.code, c.t, c.n, 'own', 'manual' from (values
    ('40000001', '4000', 'Proveedor E6t'), ('41000001', '4100', 'Arrendador E6t'), ('43000001', '4300', 'Cliente E6t'),
    ('46500000', '465', 'Remuneraciones pendientes'), ('47200000', '472', 'IVA soportado'), ('47510000', '4751', 'Retenciones'),
    ('47600000', '476', 'Seguridad Social acreedora'), ('47700000', '477', 'IVA repercutido'), ('52000001', '5200', 'Préstamo E6t'),
    ('57200001', '572', 'Banco uno'), ('57200002', '572', 'Banco dos'), ('60000000', '600', 'Compras'), ('62100000', '621', 'Arrendamientos'),
    ('64000000', '640', 'Sueldos y salarios'), ('64200000', '642', 'Seguridad Social'), ('66230000', '6623', 'Intereses'),
    ('70000000', '700', 'Ventas')) c(code, t, n);

  insert into public.treasury_account (id, account_id, company_id, kind, name, iban, pgc_hint, is_active) values
    (b1, x, e, 'bank', 'Banco uno', 'ES9121000418450200051332', '572', true),
    (b2, x, e, 'bank', 'Banco dos', 'ES7921000813610123456789', '572', true),
    (b3, x, e, 'bank', 'Banco sin extracto', 'ES6000491500051234567892', '572', true);
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, opening_balance, closing_balance,
                                     balanced, movements_count, new_count, repeated_count, continuity) values
    (x, e, b1, 'fichero', 'csv:prueba', '2026-10-01', '2026-11-01', 0, 5000, true, 0, 0, 0, 'primero'),
    (x, e, b1, 'fichero', 'csv:prueba', '2026-11-02', '2026-12-05', 5000, 1000, true, 0, 0, 0, 'sigue'),
    (x, e, b1, 'fichero', 'csv:prueba', '2026-12-09', '2026-12-10', 1000, 77, true, 0, 0, 0, 'sigue'),   -- después de «hoy»: no cuenta
    (x, e, b2, 'fichero', 'csv:prueba', '2026-11-01', '2026-12-07', 0, 250, true, 0, 0, 0, 'primero');

  insert into public.recurring_contract (account_id, company_id, kind, name, concept_contains, amount, capital_account, short_capital_account, interest_account,
                                         principal, installments, schedule, is_active) values
    (x, e, 'prestamo', 'Préstamo E6t', 'PRESTAMO', 300, '52000001', '52000001', '66230000', 900, 3,
     '[{"fecha":"2026-12-03","cuota":300},{"fecha":"2027-01-03","cuota":300},{"fecha":"2027-04-03","cuota":300}]', true);
  insert into public.recurring_contract (account_id, company_id, kind, name, concept_contains, amount, expense_account, creditor_account, day_of_month,
                                         vat_rate_id, withholding_rate_id, is_active)
  values (x, e, 'alquiler', 'Alquiler E6t', 'ALQUILER', 1000, '62100000', '41000001', 5,
          (select id from public.tax_rate where code = 'iva_general' and rate = 21 limit 1),
          (select id from public.withholding_rate where code = 'alquiler' and is_system and valid_to is null limit 1), true);
  -- El IVA del 4.º trimestre ya calculado en Obligaciones (160 a ingresar): sale ese importe, el día del modelo.
  insert into public.tax_return (account_id, company_id, form_code, fiscal_year, cadence, period, due_date, status, result_kind, amount)
  values (x, e, '303', 2026, 'quarterly', '4T', '2027-02-01', 'draft', 'to_pay', 160);
end $$;

-- Los asientos (los valida el administrador de la cuenta) ------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"e6700000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
declare m date;
begin
  -- Las nóminas de septiembre, octubre y noviembre: 465 700 (neto), 476 500 (trabajador y empresa), 4751 100.
  foreach m in array array[date '2026-09-30', date '2026-10-31', date '2026-11-30'] loop
    perform pg_temp.asiento(m, 'Nómina', '[["64000000",1000,0],["64200000",300,0],["46500000",0,700],["47600000",0,500],["47510000",0,100,1000]]');
  end loop;
  -- En el banco, dentro de las 12 semanas: un cobro y un pago a proveedor (cuentan); un traspaso, el pago de la nómina
  -- y la cuota del préstamo (no).
  perform pg_temp.asiento('2026-10-01', 'Cobro', '[["57200001",1200,0],["43000001",0,1200]]');
  perform pg_temp.asiento('2026-10-02', 'Pago a proveedor', '[["40000001",600,0],["57200001",0,600]]');
  perform pg_temp.asiento('2026-10-03', 'Traspaso', '[["57200002",500,0],["57200001",0,500]]');
  perform pg_temp.asiento('2026-10-05', 'Pago de la nómina', '[["46500000",700,0],["57200001",0,700]]');
  perform pg_temp.asiento('2026-11-03', 'Cuota del préstamo', '[["52000001",280,0],["66230000",20,0],["57200001",0,300]]');
  -- Fuera de las 12 semanas: no cuenta.
  perform pg_temp.asiento('2026-09-01', 'Cobro viejo', '[["57200001",9999,0],["43000001",0,9999]]');
end $$;

set local role authenticated;
do $$
declare
  r jsonb := public.conta_tesoreria_prevision('e6700000-0000-4000-8000-000000000011', date '2026-12-08');
  s jsonb := r -> 'salidas';
  de jsonb;
  esperado numeric;
begin
  -- 1 · Bancos
  if jsonb_array_length(r -> 'bancos') <> 3 then raise exception 'PRUEBA E6t · 1: % bancos.', jsonb_array_length(r -> 'bancos'); end if;
  select b into de from jsonb_array_elements(r -> 'bancos') b where b ->> 'nombre' = 'Banco uno';
  if (de ->> 'saldo')::numeric <> 1000 or de ->> 'fecha' <> '2026-12-05' then raise exception 'PRUEBA E6t · 1: Banco uno %.', de; end if;
  select b into de from jsonb_array_elements(r -> 'bancos') b where b ->> 'nombre' = 'Banco sin extracto';
  if de -> 'saldo' <> 'null'::jsonb then raise exception 'PRUEBA E6t · 1: el banco sin extracto tiene saldo %.', de; end if;
  raise notice '1 OK: el último extracto de cada banco (%).', r -> 'bancos';

  -- 2 · Ritmo
  if (r #>> '{ritmo,entradas}')::numeric <> 100 or (r #>> '{ritmo,salidas}')::numeric <> 50 then
    raise exception 'PRUEBA E6t · 2: ritmo %.', r -> 'ritmo';
  end if;
  raise notice '2 OK: el ritmo, sin traspasos, nómina ni préstamo (%).', r -> 'ritmo';

  -- 3 · Lo que sale con fecha
  if jsonb_array_length(s) <> 12 then raise exception 'PRUEBA E6t · 3: % salidas: %.', jsonb_array_length(s), s; end if;
  if (select count(*) from jsonb_array_elements(s) x where x ->> 'tipo' = 'nominas' and (x ->> 'importe')::numeric = -700 and x ->> 'cuenta' = '465') <> 3
     or not exists (select 1 from jsonb_array_elements(s) x where x ->> 'tipo' = 'nominas' and x ->> 'fecha' = '2026-12-31' and x ->> 'mes' = '2026-12') then
    raise exception 'PRUEBA E6t · 3: nóminas %.', s;
  end if;
  if (select count(*) from jsonb_array_elements(s) x where x ->> 'tipo' = 'seguridad_social' and (x ->> 'importe')::numeric = -500) <> 3
     or not exists (select 1 from jsonb_array_elements(s) x where x ->> 'tipo' = 'seguridad_social' and x ->> 'fecha' = '2026-12-31' and x ->> 'mes' = '2026-11') then
    raise exception 'PRUEBA E6t · 3: seguros sociales %.', s;
  end if;
  if not exists (select 1 from jsonb_array_elements(s) x where x ->> 'tipo' = 'hacienda' and x ->> 'cuenta' = '4751' and x ->> 'fecha' = '2027-01-20'
                   and (x ->> 'importe')::numeric = -200 and (x ->> 'estimado')::boolean) then
    raise exception 'PRUEBA E6t · 3: retenciones %.', s;
  end if;
  if not exists (select 1 from jsonb_array_elements(s) x where x ->> 'tipo' = 'hacienda' and x ->> 'cuenta' = '477' and x ->> 'fecha' = '2027-02-01'
                   and (x ->> 'importe')::numeric = -160 and x ->> 'concepto' = 'Modelo 303 · 4.º trimestre' and not (x ->> 'estimado')::boolean) then
    raise exception 'PRUEBA E6t · 3: IVA %.', s;
  end if;
  if (select count(*) from jsonb_array_elements(s) x where x ->> 'tipo' = 'prestamo') <> 1
     or not exists (select 1 from jsonb_array_elements(s) x where x ->> 'tipo' = 'prestamo' and x ->> 'fecha' = '2027-01-03' and (x ->> 'importe')::numeric = -300 and x ->> 'cuenta' = '52000001') then
    raise exception 'PRUEBA E6t · 3: préstamo %.', s;
  end if;
  -- 1.000 + 21 % de IVA − la retención del alquiler (19 %, si staging la tiene como producción).
  select round(1000 * (1 + coalesce((select rate from public.tax_rate where code = 'iva_general' and rate = 21 limit 1), 0) / 100
                         - coalesce((select rate from public.withholding_rate where code = 'alquiler' and is_system and valid_to is null limit 1), 0) / 100), 2)
    into esperado;
  if (select count(*) from jsonb_array_elements(s) x where x ->> 'tipo' = 'alquiler' and (x ->> 'importe')::numeric = -esperado and x ->> 'cuenta' = '41000001') <> 3
     or not exists (select 1 from jsonb_array_elements(s) x where x ->> 'tipo' = 'alquiler' and x ->> 'fecha' = '2027-01-05') then
    raise exception 'PRUEBA E6t · 3: alquiler (esperado %) %.', esperado, s;
  end if;
  raise notice '3 OK: lo que sale con fecha (%).', s;
end $$;
reset role;

-- 4 · Un modelo que no hay que pagar no sale: el 111 del 4.º, «sin obligación» en Obligaciones ------------------------
insert into public.tax_return (account_id, company_id, form_code, fiscal_year, cadence, period, due_date, status, not_required_reason)
values ('e6700000-0000-4000-8000-000000000010', 'e6700000-0000-4000-8000-000000000011', '111', 2026, 'quarterly', '4T', '2027-01-20', 'not_required', 'Prueba E6t');
set local role authenticated;
do $$ begin
  if exists (select 1 from jsonb_array_elements(public.conta_tesoreria_prevision('e6700000-0000-4000-8000-000000000011', date '2026-12-08') -> 'salidas') x
              where x ->> 'cuenta' = '4751') then
    raise exception 'PRUEBA E6t · 4: las retenciones sin obligación siguen saliendo.';
  end if;
  raise notice '4 OK: el modelo sin obligación no sale.';
end $$;
reset role;

-- 5 · RLS: quien no ve la empresa no lee nada -------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"e6700000-0000-4000-8000-0000000000ff","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_tesoreria_prevision('e6700000-0000-4000-8000-000000000011', date '2026-12-08');
    raise exception 'PRUEBA E6t · 5: alguien de fuera ha leído la tesorería.' using errcode = 'RR601';
  exception when insufficient_privilege then null;
  end;
  raise notice '5 OK: quien no ve la empresa no lee nada.';
end $$;
reset role;

-- 6 · La vuelta atrás -------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261215T0310_e6t_tesoreria_prevision.down.sql
do $$ begin
  if to_regprocedure('public.conta_tesoreria_prevision(uuid,date)') is not null then
    raise exception 'PRUEBA E6t · 6: la vuelta atrás no quita la función.';
  end if;
  raise notice '6 OK: la vuelta atrás la quita.';
end $$;

rollback;

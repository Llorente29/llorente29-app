-- supabase/staging/sql/20261214_e5a_series_asientos_prueba.sql
--
-- SOLO STAGING. Prueba de la E5a (20261214T0400_e5a_series_asientos), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo nuevo: public.conta_serie_asiento,
-- public._conta_series_de_siempre, public.conta_series_asiento, public.conta_serie_asiento_guardar y
-- public.conta_serie_asiento_borrar. No cambia nada que exista.
--
-- Una cuenta inventada con su administrador u, un empleado v y dos empresas (S, con un ejercicio 2026 y tres asientos de
-- la serie 4, y N, dada de alta después de la tanda: sin filas). Por sus caminos (regla 10):
--   1. La siembra: todas las empresas de antes tienen las cinco de ERP10.
--   2. La lista: S con sus cinco, los asientos del ejercicio en la 4 (el propuesto no cuenta) y N con las cinco por caída.
--   3. Como el cliente: el administrador cambia el nombre de la 4; el empleado, no; una serie nueva (la 5), no; sin
--      descripción, no. En N (sin filas) el cambio crea su fila.
--   4. Borrar: la 4 (con asientos) no; la 3 (de las cinco, sin asientos) tampoco.
--   5. La vuelta atrás quita todo y no toca los asientos.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA E5a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_series_asiento(uuid,text)') is null then raise exception 'PRUEBA E5a · 0: falta la 0400 delante.'; end if;
end $$;
set local statement_timeout = '120s';

-- 1 · La siembra -----------------------------------------------------------------------------
do $$
declare n bigint;
begin
  select count(*) into n from public.company c
   where (select count(*) from public.conta_serie_asiento t where t.company_id = c.id and t.codigo in (1, 2, 3, 4, 9)) <> 5;
  if n > 0 then raise exception 'PRUEBA E5a · 1: % empresas sin sus cinco series.', n; end if;
  if exists (select 1 from public.conta_serie_asiento t join public.company c on c.id = t.company_id where c.account_id <> t.account_id) then
    raise exception 'PRUEBA E5a · 1: una serie con la cuenta de otra empresa.';
  end if;
  raise notice '1 OK: todas las empresas con las cinco de ERP10.';
end $$;

-- 0 · La cuenta, sus dos personas y las dos empresas (N, después de la siembra) ---------------
do $$
declare
  u constant uuid := 'ae5a0000-0000-4000-8000-000000000001';
  v constant uuid := 'ae5a0000-0000-4000-8000-000000000002';
  x constant uuid := 'ae5a0000-0000-4000-8000-000000000010';
  s constant uuid := 'ae5a0000-0000-4000-8000-000000000011';
  n constant uuid := 'ae5a0000-0000-4000-8000-000000000012';
  y uuid;
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  select '00000000-0000-0000-0000-000000000000', w.id, 'authenticated', 'authenticated', w.correo,
    extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
    from (values (u, 'admin@e5a-prueba.test'), (v, 'empleado@e5a-prueba.test')) w(id, correo);
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (x, 'Prueba E5a', 'e5a-prueba', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at)
  values (u, x, 'admin', true, 'Prueba E5a', now(), now()), (v, x, 'worker', true, 'Empleado E5a', now(), now());
  insert into public.company (id, account_id, legal_name, tax_id, setup_step) values
    (s, x, 'Prueba E5a Series, S.L.', 'A00000000', 'nombre'), (n, x, 'Prueba E5a Nueva, S.L.', 'B00000000', 'nombre');
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (x, s, '2026', date '2026-01-01', date '2026-12-31') returning id into y;
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason)
  values (x, s, y, 4, date '2026-03-01', 'Prueba E5a uno', 'manual', 'borrador', null, null),
         (x, s, y, 4, date '2026-03-02', 'Prueba E5a dos', 'manual', 'borrador', null, null),
         (x, s, y, 4, date '2026-03-03', 'Prueba E5a propuesto', 'manual', 'propuesto', 'duda', 'Prueba E5a');
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'ae5a0000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;

-- 2 · La lista -------------------------------------------------------------------------------
do $$
declare r jsonb; v text;
begin
  r := public.conta_series_asiento('ae5a0000-0000-4000-8000-000000000011', '2026');
  select string_agg((x ->> 'codigo') || ' ' || (x ->> 'descripcion') || ' ' || (x ->> 'asientos'), ' | ' order by (x ->> 'codigo')::int)
    into v from jsonb_array_elements(r -> 'series') x;
  if r ->> 'ejercicio' is distinct from '2026' or v is distinct from '1 Facturas expedidas 0 | 2 Facturas recibidas 0 | 3 Tesorería 0 | 4 General 2 | 9 Asientos automáticos 0' then
    raise exception 'PRUEBA E5a · 2: la lista de S: % · %', r ->> 'ejercicio', v;
  end if;
  r := public.conta_series_asiento('ae5a0000-0000-4000-8000-000000000012');
  if jsonb_array_length(r -> 'series') <> 5 or r ->> 'ejercicio' is not null then raise exception 'PRUEBA E5a · 2: la lista de N (sin filas): %', r; end if;
  raise notice '2 OK: S con sus cinco y 2 asientos en la 4 (el propuesto no cuenta); N, las cinco por caída.';
end $$;

-- 3 · Guardar --------------------------------------------------------------------------------
do $$
declare r jsonb;
begin
  r := public.conta_serie_asiento_guardar('ae5a0000-0000-4000-8000-000000000011', 4::smallint, '  Asientos generales ');
  if r ->> 'texto' is distinct from 'Guardado: la serie 4 se llama «Asientos generales» (antes «General»).' then raise exception 'PRUEBA E5a · 3: %', r; end if;
  begin
    perform public.conta_serie_asiento_guardar('ae5a0000-0000-4000-8000-000000000011', 5::smallint, 'Amortizaciones');
    raise exception 'PRUEBA E5a · 3: dejó crear la serie 5.';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.conta_serie_asiento_guardar('ae5a0000-0000-4000-8000-000000000011', 1::smallint, '   ');
    raise exception 'PRUEBA E5a · 3: dejó una serie sin descripción.';
  exception when sqlstate '22023' then null; end;
  perform public.conta_serie_asiento_guardar('ae5a0000-0000-4000-8000-000000000012', 9::smallint, 'Nóminas');
  raise notice '3 OK: el administrador cambia el nombre; la 5 y sin descripción, no; en N se crea su fila.';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'ae5a0000-0000-4000-8000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_serie_asiento_guardar('ae5a0000-0000-4000-8000-000000000011', 4::smallint, 'Otra');
    raise exception 'PRUEBA E5a · 3: el empleado cambió el nombre.';
  exception when sqlstate '42501' then null; end;
  raise notice '3 OK: el empleado no cambia nombres.';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'ae5a0000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;

-- 4 · Borrar ---------------------------------------------------------------------------------
do $$ begin
  begin
    perform public.conta_serie_asiento_borrar('ae5a0000-0000-4000-8000-000000000011', 4::smallint);
    raise exception 'PRUEBA E5a · 4: borró la 4, que tiene asientos.';
  exception when sqlstate '23503' then null; end;
  begin
    perform public.conta_serie_asiento_borrar('ae5a0000-0000-4000-8000-000000000011', 3::smallint);
    raise exception 'PRUEBA E5a · 4: borró la 3, que usa Sumied.';
  exception when sqlstate '23503' then null; end;
  raise notice '4 OK: ni la 4 (con asientos) ni la 3 (de las cinco).';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

do $$ declare v text; begin
  select string_agg(codigo || ' ' || descripcion, ' | ' order by codigo) into v from public.conta_serie_asiento
   where company_id in ('ae5a0000-0000-4000-8000-000000000011', 'ae5a0000-0000-4000-8000-000000000012');
  -- S y N son de después de la siembra: solo tienen la fila de lo que se ha cambiado.
  if v is distinct from '4 Asientos generales | 9 Nóminas' then
    raise exception 'PRUEBA E5a · 3: lo guardado: %', v;
  end if;
end $$;

-- 5 · La vuelta atrás -------------------------------------------------------------------------
\i supabase/vuelta-atras/20261214T0400_e5a_series_asientos.down.sql
do $$ begin
  if to_regclass('public.conta_serie_asiento') is not null or to_regprocedure('public.conta_series_asiento(uuid,text)') is not null
     or to_regprocedure('public._conta_series_de_siempre()') is not null then
    raise exception 'PRUEBA E5a · 5: la vuelta atrás no lo quita todo.';
  end if;
  if (select count(*) from public.journal_entry where company_id = 'ae5a0000-0000-4000-8000-000000000011') <> 3 then
    raise exception 'PRUEBA E5a · 5: la vuelta atrás tocó los asientos.';
  end if;
  raise notice '5 OK: la vuelta atrás lo quita todo y no toca los asientos.';
end $$;

rollback;

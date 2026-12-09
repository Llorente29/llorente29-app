-- supabase/staging/sql/20261216_e5d_facturas_predefinidas_prueba.sql
--
-- SOLO STAGING. Prueba de la E5d (20261216T1700_e5d_facturas_predefinidas), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo nuevo: public.conta_factura_predefinida,
-- public._conta_predefinidas_de_siempre, public._conta_predefinida_json, public.conta_predefinidas,
-- public.conta_predefinida_guardar y public.conta_predefinida_borrar. No cambia nada que exista.
--
-- Una cuenta inventada con su administrador u, un empleado v y dos empresas dadas de alta después de la siembra (S, con
-- la serie de tesorería 4 y una 62100000 en su plan; N, sin nada). Por sus caminos (regla 10):
--   1. La siembra: todas las empresas de antes tienen las dos de siempre, por defecto, con lo que hace hoy Sumied
--      (recibidas serie 2, expedidas serie 1, sin subcuenta ni % deducible, fechas de la factura, la serie de tesorería
--      de su banco en el pago/cobro directo).
--   2. La lista: S y N sin filas dan las dos de siempre (caída), S con su serie de tesorería 4.
--   3. Guardar, como el cliente: guardar la de siempre de S (sin id) la crea, y la de expedidas también queda; una nueva
--      de recibidas por defecto le quita la marca a la otra; quitar la marca a la única por defecto, no; la serie 5, una
--      subcuenta que no está, un tipo de IVA que no está, el % sin poner y un nombre repetido, no; el empleado, no.
--   4. Borrar: la por defecto, no; la otra, sí.
--   5. La vuelta atrás quita todo.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA E5d: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_predefinidas(uuid)') is null then raise exception 'PRUEBA E5d · 0: falta la 1700 delante.'; end if;
end $$;
set local statement_timeout = '120s';

-- 1 · La siembra -----------------------------------------------------------------------------
do $$
declare n bigint;
begin
  select count(*) into n from public.company c
   where (select count(*) from public.conta_factura_predefinida p where p.company_id = c.id and p.por_defecto) <> 2;
  if n > 0 then raise exception 'PRUEBA E5d · 1: % empresas sin sus dos por defecto.', n; end if;
  select count(*) into n from public.conta_factura_predefinida p
   where p.updated_by_name = 'E5d · lo que hace hoy Sumied'
     and not (p.serie = case p.tipo when 'recibidas' then 2 else 1 end and p.subcuenta is null and not p.iva_deducible and p.operacion is null
              and p.tipo_iva is null and p.fecha_contable = 'factura' and p.fecha_fiscal = 'factura' and not p.directo and not p.suplidos
              and p.directo_serie = coalesce((select b.treasury_series from public.bank_settings b where b.company_id = p.company_id), 3)
              and p.directo_concepto = case p.tipo when 'recibidas' then 'pago' else 'cobro' end and p.despacho_hereda = '{}');
  if n > 0 then raise exception 'PRUEBA E5d · 1: % predefinidas sembradas que no son lo que hace hoy Sumied.', n; end if;
  if exists (select 1 from public.conta_factura_predefinida p join public.company c on c.id = p.company_id where c.account_id <> p.account_id) then
    raise exception 'PRUEBA E5d · 1: una predefinida con la cuenta de otra empresa.';
  end if;
  raise notice '1 OK: todas las empresas con sus dos de siempre, como hoy.';
end $$;

-- 0 · La cuenta, sus dos personas y las dos empresas --------------------------------------------
do $$
declare
  u constant uuid := 'ae5d0000-0000-4000-8000-000000000001';
  v constant uuid := 'ae5d0000-0000-4000-8000-000000000002';
  x constant uuid := 'ae5d0000-0000-4000-8000-000000000010';
  s constant uuid := 'ae5d0000-0000-4000-8000-000000000011';
  n constant uuid := 'ae5d0000-0000-4000-8000-000000000012';
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  select '00000000-0000-0000-0000-000000000000', w.id, 'authenticated', 'authenticated', w.correo,
    extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
    from (values (u, 'admin@e5d-prueba.test'), (v, 'empleado@e5d-prueba.test')) w(id, correo);
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (x, 'Prueba E5d', 'e5d-prueba', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at)
  values (u, x, 'admin', true, 'Prueba E5d', now(), now()), (v, x, 'worker', true, 'Empleado E5d', now(), now());
  insert into public.company (id, account_id, legal_name, tax_id, setup_step) values
    (s, x, 'Prueba E5d Predefinidas, S.L.', 'A00000000', 'nombre'), (n, x, 'Prueba E5d Nueva, S.L.', 'B00000000', 'nombre');
  insert into public.bank_settings (company_id, account_id, treasury_series) values (s, x, 4);
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
  values (x, s, 'pymes', '62100000', '621', 'Arrendamientos y cánones', 'template', 'manual');
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'ae5d0000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;

-- 2 · La lista (caída) ---------------------------------------------------------------------------
do $$
declare r jsonb; v text;
begin
  r := public.conta_predefinidas('ae5d0000-0000-4000-8000-000000000011');
  select string_agg((x ->> 'serie') || ' ' || (x ->> 'nombre') || ' ' || (x ->> 'por_defecto') || ' ' || (x ->> 'directo_serie') || ' ' || (x ->> 'origen')
                    || ' ' || coalesce(x ->> 'id', 'sin id'), ' | ' order by (x ->> 'serie')::int)
    into v from jsonb_array_elements(r -> 'predefinidas') x;
  if v is distinct from '1 Facturas expedidas true 4 serie sin id | 2 Facturas recibidas true 4 serie sin id' then
    raise exception 'PRUEBA E5d · 2: la lista de S: %', v;
  end if;
  r := public.conta_predefinidas('ae5d0000-0000-4000-8000-000000000012');
  if jsonb_array_length(r -> 'predefinidas') <> 2 or (r -> 'predefinidas' -> 0 ->> 'directo_serie') <> '3' then raise exception 'PRUEBA E5d · 2: la lista de N: %', r; end if;
  raise notice '2 OK: S y N sin filas dan las dos de siempre; S con su serie de tesorería 4.';
end $$;

-- 3 · Guardar -------------------------------------------------------------------------------------
do $$
declare r jsonb; v_rec uuid; v_alq uuid; v text;
begin
  -- La de siempre de S, guardada sin id (como sale en la lista): se crea, y la de expedidas también queda.
  r := public.conta_predefinida_guardar('ae5d0000-0000-4000-8000-000000000011', null,
    '{"tipo":"recibidas","nombre":"Facturas recibidas","serie":2,"por_defecto":true,"iva_deducible":false}');
  v_rec := (r -> 'predefinida' ->> 'id')::uuid;
  if r ->> 'texto' is distinct from 'Guardada la predefinida «Facturas recibidas» (serie 2, recibidas); es la por defecto de recibidas.' then
    raise exception 'PRUEBA E5d · 3: la de siempre: %', r ->> 'texto';
  end if;
  if (select count(*) from public.conta_factura_predefinida where company_id = 'ae5d0000-0000-4000-8000-000000000011') <> 2 then
    raise exception 'PRUEBA E5d · 3: S no tiene sus dos filas al guardar la de siempre.';
  end if;
  -- Una nueva de recibidas, por defecto, con su subcuenta, su IVA y el 50 % deducible: la otra deja de ser la por defecto.
  r := public.conta_predefinida_guardar('ae5d0000-0000-4000-8000-000000000011', null,
    '{"tipo":"recibidas","nombre":"  Alquileres ","serie":4,"por_defecto":true,"iva_deducible":true,"iva_deducible_pct":"50","subcuenta":"62100000","tipo_iva":"iva_general","operacion":"interior","directo":true,"directo_serie":3}');
  v_alq := (r -> 'predefinida' ->> 'id')::uuid;
  if r ->> 'texto' is distinct from 'Creada la predefinida «Alquileres» (serie 4, recibidas); ahora es la por defecto de recibidas, en lugar de «Facturas recibidas».' then
    raise exception 'PRUEBA E5d · 3: la nueva: %', r ->> 'texto';
  end if;
  if (r -> 'predefinida' ->> 'subcuenta_nombre') is distinct from 'Arrendamientos y cánones' or (r -> 'predefinida' ->> 'iva_deducible_pct')::numeric <> 50 then
    raise exception 'PRUEBA E5d · 3: lo guardado de la nueva: %', r -> 'predefinida';
  end if;
  select string_agg(nombre || ' ' || por_defecto, ' | ' order by nombre) into v from public.conta_factura_predefinida
   where company_id = 'ae5d0000-0000-4000-8000-000000000011' and tipo = 'recibidas';
  if v is distinct from 'Alquileres true | Facturas recibidas false' then raise exception 'PRUEBA E5d · 3: la marca por defecto: %', v; end if;
  -- Quitarle la marca a la única por defecto, no.
  begin
    perform public.conta_predefinida_guardar('ae5d0000-0000-4000-8000-000000000011', v_alq, '{"nombre":"Alquileres","serie":4,"por_defecto":false}');
    raise exception 'PRUEBA E5d · 3: dejó recibidas sin por defecto.';
  exception when sqlstate '23514' then null; end;
  -- Lo que no vale: la serie 5, una subcuenta que no está, un IVA que no está, el % sin poner, un nombre repetido.
  begin perform public.conta_predefinida_guardar('ae5d0000-0000-4000-8000-000000000011', v_rec, '{"nombre":"Facturas recibidas","serie":5}');
    raise exception 'PRUEBA E5d · 3: dejó la serie 5.'; exception when sqlstate '22023' then null; end;
  begin perform public.conta_predefinida_guardar('ae5d0000-0000-4000-8000-000000000011', v_rec, '{"nombre":"Facturas recibidas","serie":2,"subcuenta":"60000099"}');
    raise exception 'PRUEBA E5d · 3: dejó una subcuenta que no está.'; exception when sqlstate '22023' then null; end;
  begin perform public.conta_predefinida_guardar('ae5d0000-0000-4000-8000-000000000011', v_rec, '{"nombre":"Facturas recibidas","serie":2,"tipo_iva":"iva_inventado"}');
    raise exception 'PRUEBA E5d · 3: dejó un tipo de IVA que no está.'; exception when sqlstate '22023' then null; end;
  begin perform public.conta_predefinida_guardar('ae5d0000-0000-4000-8000-000000000011', v_rec, '{"nombre":"Facturas recibidas","serie":2,"iva_deducible":true}');
    raise exception 'PRUEBA E5d · 3: dejó la casilla sin su %%.'; exception when sqlstate '22023' then null; end;
  begin perform public.conta_predefinida_guardar('ae5d0000-0000-4000-8000-000000000011', v_rec, '{"nombre":"Alquileres","serie":2}');
    raise exception 'PRUEBA E5d · 3: dejó un nombre repetido.'; exception when sqlstate '23505' then null; end;
  -- N, sin filas: una nueva de expedidas (no por defecto) crea antes sus dos de siempre.
  perform public.conta_predefinida_guardar('ae5d0000-0000-4000-8000-000000000012', null, '{"tipo":"expedidas","nombre":"Rectificativas","serie":1}');
  select string_agg(tipo || ' ' || nombre || ' ' || por_defecto, ' | ' order by tipo, nombre) into v from public.conta_factura_predefinida
   where company_id = 'ae5d0000-0000-4000-8000-000000000012';
  if v is distinct from 'expedidas Facturas expedidas true | expedidas Rectificativas false | recibidas Facturas recibidas true' then
    raise exception 'PRUEBA E5d · 3: N: %', v;
  end if;
  raise notice '3 OK: la de siempre sin id, la nueva por defecto, y lo que no vale, no.';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'ae5d0000-0000-4000-8000-000000000002', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_predefinida_guardar('ae5d0000-0000-4000-8000-000000000011', null, '{"tipo":"recibidas","nombre":"Otra","serie":2}');
    raise exception 'PRUEBA E5d · 3: el empleado creó una predefinida.';
  exception when sqlstate '42501' then null; end;
  if jsonb_array_length(public.conta_predefinidas('ae5d0000-0000-4000-8000-000000000011') -> 'predefinidas') <> 3 then
    raise exception 'PRUEBA E5d · 3: el empleado no ve las tres de S.';
  end if;
  raise notice '3 OK: el empleado las ve y no las cambia.';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', 'ae5d0000-0000-4000-8000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;

-- 4 · Borrar -----------------------------------------------------------------------------------
do $$
declare r jsonb; v_alq uuid; v_rec uuid;
begin
  select id into v_alq from public.conta_factura_predefinida where company_id = 'ae5d0000-0000-4000-8000-000000000011' and nombre = 'Alquileres';
  select id into v_rec from public.conta_factura_predefinida where company_id = 'ae5d0000-0000-4000-8000-000000000011' and nombre = 'Facturas recibidas';
  begin
    perform public.conta_predefinida_borrar('ae5d0000-0000-4000-8000-000000000011', v_alq);
    raise exception 'PRUEBA E5d · 4: borró la por defecto.';
  exception when sqlstate '23503' then null; end;
  r := public.conta_predefinida_borrar('ae5d0000-0000-4000-8000-000000000011', v_rec);
  if r ->> 'texto' is distinct from 'Borrada la predefinida «Facturas recibidas» (recibidas).' then raise exception 'PRUEBA E5d · 4: %', r; end if;
  raise notice '4 OK: la por defecto no se borra; la otra, sí.';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 5 · La vuelta atrás -------------------------------------------------------------------------
\i supabase/vuelta-atras/20261216T1700_e5d_facturas_predefinidas.down.sql
do $$ begin
  if to_regclass('public.conta_factura_predefinida') is not null or to_regprocedure('public.conta_predefinidas(uuid)') is not null
     or to_regprocedure('public._conta_predefinidas_de_siempre(uuid)') is not null then
    raise exception 'PRUEBA E5d · 5: la vuelta atrás no lo quita todo.';
  end if;
  raise notice '5 OK: la vuelta atrás lo quita todo.';
end $$;

rollback;

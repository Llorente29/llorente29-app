-- supabase/staging/sql/20261215_e6pdf_informe_plataformas_prueba.sql
--
-- SOLO STAGING. Prueba del E6pdf (20261215T0320_e6pdf_informe_plataformas), que el ensayo pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Lo nuevo (solo lee): public.conta_informe_plataformas.
--
-- Una cuenta y una empresa INVENTADAS, octubre de 2026. Por sus caminos:
--   1. Comisión: la 623 de la plataforma «Canal uno» sale con el nombre del canal (su tercero tiene papel de plataforma);
--      la 623 de un tercero sin canal (el reparto) NO es plataforma: sale aparte, en «otros_623», con el nombre del tercero.
--   2. Promociones: la subcuenta de promociones del canal suma a su fila, en positivo.
--   3. Marcas: las 700 sin la de promociones, por marca; lo sin marca aparte; un apunte de septiembre no cuenta.
--   4. Quien no ve la empresa no lee nada (RLS).
--   5. La vuelta atrás quita la función.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA E6pdf: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_informe_plataformas(uuid,date)') is null then raise exception 'PRUEBA E6pdf · 0: falta la 0320 delante.'; end if;
end $$;
set local statement_timeout = '180s';

-- Un asiento validado: lineas = [[cuenta, debe, haber, marca (1/2/null), tercero (1/2/null)]]
create function pg_temp.asiento(p_fecha date, p_concepto text, p_lineas jsonb) returns uuid
language plpgsql as $$
declare
  x constant uuid := 'e6f00000-0000-4000-8000-000000000010';
  e constant uuid := 'e6f00000-0000-4000-8000-000000000011';
  v uuid; v_y uuid; l jsonb; n int := 0;
begin
  select id into v_y from public.fiscal_year where company_id = e and p_fecha between starts_on and ends_on;
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, created_by_name)
  values (x, e, v_y, 1, p_fecha, p_concepto, 'manual', 'borrador', 'Prueba E6pdf') returning id into v;
  for l in select * from jsonb_array_elements(p_lineas) loop
    n := n + 1;
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, brand_id, party_id)
    select x, e, v, n, c.id, (l ->> 1)::numeric, (l ->> 2)::numeric,
           case l ->> 3 when '1' then 'e6f00000-0000-4000-8000-000000000031'::uuid when '2' then 'e6f00000-0000-4000-8000-000000000032'::uuid end,
           case l ->> 4 when '1' then 'e6f00000-0000-4000-8000-000000000051'::uuid when '2' then 'e6f00000-0000-4000-8000-000000000052'::uuid end
      from public.company_account c where c.company_id = e and c.code = l ->> 0;
    if not found then raise exception 'PRUEBA E6pdf: no existe la cuenta %.', l ->> 0; end if;
  end loop;
  perform public.journal_entry_validar(v, 'Prueba E6pdf');
  return v;
end $$;

-- 0 · La cuenta, su administrador, la empresa, el ejercicio, las cuentas, el canal, las marcas y los terceros ----------
do $$
declare
  u constant uuid := 'e6f00000-0000-4000-8000-000000000001';
  x constant uuid := 'e6f00000-0000-4000-8000-000000000010';
  e constant uuid := 'e6f00000-0000-4000-8000-000000000011';
  ch constant uuid := 'e6f00000-0000-4000-8000-000000000041';
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', u, 'authenticated', 'authenticated', 'informe@e6pdf-prueba.test',
    extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (x, 'Prueba E6pdf', 'e6pdf-prueba', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at)
  values (u, x, 'admin', true, 'Prueba E6pdf', now(), now());
  insert into public.company (id, account_id, legal_name, tax_id, setup_step) values (e, x, 'Prueba E6pdf Informe, S.L.', 'B00000000', 'nombre');
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (x, e, '2026', date '2026-01-01', date '2026-12-31');
  insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits, sales_tax_rate_code) values (e, x, 'pymes', 8, 'iva_reducido');
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
  select x, e, 'pymes', c.code, c.t, c.n, 'own', 'manual' from (values
    ('41000001', '4100', 'Acreedor plataforma'), ('43000001', '4300', 'Cliente'), ('57200001', '572', 'Banco'),
    ('62300001', '623', 'CANAL UNO SERVICIOS'), ('62300002', '623', 'REPARTO SERVICIOS'),
    ('70000000', '700', 'Ventas'), ('70000001', '700', 'Ventas marca uno'), ('70000002', '700', 'Ventas marca dos'),
    ('70009001', '700', 'Promociones canal uno')) c(code, t, n);
  insert into public.sales_channel (id, account_id, name, slug) values (ch, x, 'Canal uno', 'canal-uno-e6pdf');
  insert into public.brand (id, account_id, name, slug) values
    ('e6f00000-0000-4000-8000-000000000031', x, 'Marca uno', 'marca-uno-e6pdf'), ('e6f00000-0000-4000-8000-000000000032', x, 'Marca dos', 'marca-dos-e6pdf');
  insert into public.party (id, account_id, name) values
    ('e6f00000-0000-4000-8000-000000000051', x, 'Plataforma Uno, S.L.'), ('e6f00000-0000-4000-8000-000000000052', x, 'Reparto Rápido, S.L.');
  -- La plataforma, con su canal; el reparto, sin papel de plataforma (como Catcher en Foodint).
  insert into public.party_role (account_id, party_id, role, channel_id) values (x, 'e6f00000-0000-4000-8000-000000000051', 'platform', ch);
  insert into public.conta_ventas_canal_cuenta (company_id, account_id, channel_id, papel, company_account_id)
  select e, x, ch, 'promociones', id from public.company_account where company_id = e and code = '70009001';
end $$;

select set_config('request.jwt.claims', '{"sub":"e6f00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$ begin
  -- Ventas de octubre: marca uno 1.000, marca dos 400, sin marca 600; promociones del canal 150.
  perform pg_temp.asiento('2026-10-10', 'Ventas', '[["43000001",1850,0],["70000001",0,1000,1],["70000002",0,400,2],["70000000",0,600],["70009001",150,0]]');
  -- Comisión de la plataforma (tercero con canal) 200; la de reparto (tercero sin canal) 50.
  perform pg_temp.asiento('2026-10-15', 'Factura comisión', '[["62300001",200,0],["41000001",0,200,null,1]]');
  perform pg_temp.asiento('2026-10-20', 'Factura reparto', '[["62300002",50,0],["41000001",0,50,null,2]]');
  -- Septiembre: no cuenta en octubre.
  perform pg_temp.asiento('2026-09-10', 'Ventas de septiembre', '[["43000001",999,0],["70000001",0,999,1]]');
end $$;

set local role authenticated;
do $$
declare
  r jsonb := public.conta_informe_plataformas('e6f00000-0000-4000-8000-000000000011', date '2026-10-01');
  f jsonb;
begin
  -- 1 y 2 · Plataformas
  if jsonb_array_length(r -> 'plataformas') <> 1 then raise exception 'PRUEBA E6pdf · 1: % plataformas (%).', jsonb_array_length(r -> 'plataformas'), r; end if;
  select p into f from jsonb_array_elements(r -> 'plataformas') p where p ->> 'nombre' = 'Canal uno';
  if f is null or (f ->> 'comision')::numeric <> 200 or (f ->> 'promociones')::numeric <> 150 or f ->> 'slug' <> 'canal-uno-e6pdf' then raise exception 'PRUEBA E6pdf · 1-2: canal uno %.', f; end if;
  if jsonb_array_length(r -> 'otros_623') <> 1 then raise exception 'PRUEBA E6pdf · 1: otros 623 %.', r -> 'otros_623'; end if;
  f := r -> 'otros_623' -> 0;
  if f ->> 'nombre' <> 'Reparto Rápido, S.L.' or (f ->> 'importe')::numeric <> 50 or f ->> 'cuenta' <> '62300002' then raise exception 'PRUEBA E6pdf · 1: el reparto %.', f; end if;
  raise notice '1-2 OK: comisión y promociones por plataforma (%).', r -> 'plataformas';
  -- 3 · Marcas
  if jsonb_array_length(r -> 'marcas') <> 3 then raise exception 'PRUEBA E6pdf · 3: % marcas (%).', jsonb_array_length(r -> 'marcas'), r -> 'marcas'; end if;
  select m into f from jsonb_array_elements(r -> 'marcas') m where m ->> 'nombre' = 'Marca uno';
  if (f ->> 'ventas')::numeric <> 1000 then raise exception 'PRUEBA E6pdf · 3: marca uno %.', f; end if;
  select m into f from jsonb_array_elements(r -> 'marcas') m where m -> 'id' = 'null'::jsonb;
  if (f ->> 'ventas')::numeric <> 600 then raise exception 'PRUEBA E6pdf · 3: sin marca %.', f; end if;
  raise notice '3 OK: las ventas por marca, sin la de promociones (%).', r -> 'marcas';
end $$;
reset role;

-- 4 · RLS: quien no ve la empresa no lee nada -------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"e6f00000-0000-4000-8000-0000000000ff","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_informe_plataformas('e6f00000-0000-4000-8000-000000000011', date '2026-10-01');
    raise exception 'PRUEBA E6pdf · 4: alguien de fuera ha leído las plataformas.' using errcode = 'RR601';
  exception when insufficient_privilege then null;
  end;
  raise notice '4 OK: quien no ve la empresa no lee nada.';
end $$;
reset role;

-- 5 · La vuelta atrás -------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261215T0320_e6pdf_informe_plataformas.down.sql
do $$ begin
  if to_regprocedure('public.conta_informe_plataformas(uuid,date)') is not null then
    raise exception 'PRUEBA E6pdf · 5: la vuelta atrás no quita la función.';
  end if;
  raise notice '5 OK: la vuelta atrás la quita.';
end $$;

rollback;

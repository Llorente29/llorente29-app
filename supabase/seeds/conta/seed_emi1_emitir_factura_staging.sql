-- ============================================================================
-- EMI1 · Emitir una factura de punta a punta, cada noche, como QBO y como Anny.
-- SOLO STAGING. Todo inventado (T11): NIF con ceros, nombres «de Prueba».
-- ----------------------------------------------------------------------------
-- Para tests/e2e/conta/emi1/emitir.spec.ts (Julio, 17/12): el 17/12 Nueva
-- factura de QBO salió con la «Subcuenta de ingreso» vacía. leerCatalogos leía
-- las subcuentas 4, 5 y 7 en una sola lectura, que la API corta en 1.000 filas:
-- QBO tiene 1.339 del grupo 4 y las 7 se quedaban fuera (lo arregla el #1287).
-- Ninguna empresa de prueba tenía más de 1.000 cuentas, así que ninguna e2e lo
-- podía ver. Esta semilla monta una cuenta PROPIA (las empresas de V01, E8 y
-- K05 no se tocan), con todo inventado:
--
--   emitir@prueba.folvy.test · «Persona que Emite» · administradora de la
--   cuenta «Cuenta de Prueba Emitir», con la contabilidad, el núcleo,
--   Facturación e Impuestos encendidos, y dos empresas:
--     · «Sociedad de Prueba Emitir, S.L.» (B00000901), como QBO: gestoría,
--       plan de pymes a 8 cifras, factura con Sumied desde el 30/11 y las
--       series 1, 2 y 3 con la numeración de QBO («{año}/{serie}/{número}»,
--       la 1 desde el 2750 y la 3 desde el 135). 1.200 subcuentas de clientes
--       (43000001–43001200: más de 1.000, como QBO), las de venta (70000000,
--       70500000 y la 70500001 de su serie 3) y el IVA repercutido al 4, 10 y
--       21 % con su enlace a cada tipo. Un cliente con su ficha y su 430.
--     · «Autonoma de Prueba Emitir» (00000001R), como Anny: autónoma en
--       estimación directa simplificada, con su actividad profesional y las
--       series 1, 2 y 3 de esa actividad (la 1 desde el 574). 150 subcuentas de
--       clientes, las de venta, el IVA repercutido y un cliente con su 430.
--   Los dos, con los ejercicios 2026 a 2030 abiertos: la prueba emite con
--   fecha de hoy, cada noche, y no puede caerse el 1 de enero.
--
-- La contraseña NO vive aquí: el carril le pone la de un solo uso de cada
-- ejecución (scripts/e2e/carril/comun.sql la lleva en la lista de la
-- plantilla). Los nombres van sin tildes a propósito: la prueba los busca tal
-- cual en el PDF.
--
-- Solo añade, con ids y fechas fijos: aplicarla dos veces deja lo mismo (W07),
-- y va de verdad desde la rama.
-- Guarda: aborta si al otro lado hay cuentas de producción.
-- ============================================================================

do $$
declare
  k_cuenta  constant uuid := 'e1e10000-0000-4000-8000-000000000a00';
  k_user    constant uuid := 'e1e10000-0000-4000-8000-000000000a01';
  k_soc     constant uuid := 'e1e10000-0000-4000-8000-000000000b01';
  k_aut     constant uuid := 'e1e10000-0000-4000-8000-000000000b02';
  k_act     constant uuid := 'e1e10000-0000-4000-8000-000000000ac1';
  k_cli_s   constant uuid := 'e1e10000-0000-4000-8000-000000000c01';
  k_cli_a   constant uuid := 'e1e10000-0000-4000-8000-000000000c02';
  correo    constant text := 'emitir@prueba.folvy.test';
  cuando    constant timestamptz := '2026-12-17 00:00:00+00';
  v_t record;
  v_c uuid;
  v_n int;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'Semilla EMI1 ABORTADA: al otro lado hay cuentas de producción. ¿Es staging-conta?';
  end if;

  -- 1 · La persona y su cuenta.
  if not exists (select 1 from auth.users where id = k_user) then
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', k_user, 'authenticated', 'authenticated', correo,
      extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')),
      cuando, '{"provider":"email","providers":["email"]}', '{}', cuando, cuando, '', '', '', '');
  end if;
  if not exists (select 1 from auth.identities where user_id = k_user) then
    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (k_user::text, k_user, jsonb_build_object('sub', k_user::text, 'email', correo, 'email_verified', true), 'email', cuando, cuando, cuando);
  end if;

  insert into public.accounts (id, name, slug, status, business_type, created_at, updated_at)
  values (k_cuenta, 'Cuenta de Prueba Emitir', 'prueba-emitir', 'active', 'otra_actividad', cuando, cuando)
  on conflict (id) do nothing;
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at, created_at, updated_at)
  values (k_user, k_cuenta, 'admin', true, 'Persona que Emite', cuando, cuando, cuando, cuando)
  on conflict (user_id, account_id) do nothing;
  insert into public.feature_flags (account_id, feature_key, enabled, source, grant_reason, created_at, updated_at)
  select k_cuenta, f, true, 'manual_grant', 'EMI1: cuenta de prueba de emitir facturas (solo staging).', cuando, cuando
    from unnest(array['conta', 'conta_nucleo', 'conta_facturacion', 'conta_impuestos']) f
   where not exists (select 1 from public.feature_flags x where x.account_id = k_cuenta and x.feature_key = f);

  -- 2 · Las dos empresas: la sociedad (como QBO) y la autónoma en estimación (como Anny).
  insert into public.company (id, account_id, legal_name, trade_name, tax_id, tax_id_type, entity_kind, setup_step, setup_completed_at, sector,
                              fiscal_street, fiscal_postal_code, fiscal_city, created_at, updated_at)
  values
    (k_soc, k_cuenta, 'Sociedad de Prueba Emitir, S.L.', 'Sociedad de Prueba Emitir, S.L.', 'B00000901', 'nif_es', 'company', 'hecho', cuando, 'gestoria',
     'Calle de Prueba 1', '28000', 'Madrid', cuando, cuando),
    (k_aut, k_cuenta, 'Autonoma de Prueba Emitir', 'Autonoma de Prueba Emitir', '00000001R', 'nif_es', 'self_employed', 'hecho', cuando, 'gestoria',
     'Calle de Prueba 2', '28000', 'Madrid', cuando + interval '1 minute', cuando + interval '1 minute')
  on conflict (id) do nothing;
  insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits, tax_forms, tax_regime)
  select x.e, k_cuenta, 'pymes', 8, x.modelos, x.regimen
    from (values (k_soc, array['111', '303', '347', '390'], null::text), (k_aut, array['130', '303', '390'], 'directa_simplificada')) x(e, modelos, regimen)
   where not exists (select 1 from public.company_tax_profile t where t.company_id = x.e);
  insert into public.company_activity (id, account_id, company_id, kind, is_main, iae_code, description, income_group, expense_group, erp10_number)
  values (k_act, k_cuenta, k_aut, 'professional', true, '2_799', 'Gestorias', '01', '01', 1)
  on conflict do nothing;

  insert into public.fiscal_year (id, account_id, company_id, code, starts_on, ends_on, status, created_at)
  select ('e1e10000-0000-4000-8000-' || case when e = k_soc then '0001' else '0002' end || a::text || '0000')::uuid,
         k_cuenta, e, a::text, make_date(a, 1, 1), make_date(a, 12, 31), 'open', cuando
    from unnest(array[k_soc, k_aut]) e, generate_series(2026, 2030) a
  on conflict do nothing;

  -- Facturan con Sumied desde el 30/11 (como QBO y Anny); la serie 3 de la sociedad, a la 70500001 (como QBO).
  insert into public.conta_gestoria_ajustes (account_id, company_id, factura_sumied_desde, factura_sumied_at, factura_sumied_por, cuenta_ingresos_por_serie, updated_by_name)
  values (k_cuenta, k_soc, date '2026-11-30', cuando, 'Semilla EMI1', '{"3":"70500001"}'::jsonb, 'Semilla EMI1'),
         (k_cuenta, k_aut, date '2026-11-30', cuando, 'Semilla EMI1', '{}'::jsonb, 'Semilla EMI1')
  on conflict do nothing;

  -- Las series, con la numeración de QBO; las de la autónoma, de su actividad (como las de Anny).
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, formato, starts_at, reset_yearly, is_default, is_active, actividad_id)
  select k_cuenta, x.e, x.code, 'Serie ' || x.code, 'invoice', 6, '{año}/{serie}/{número}', x.desde, true, false, true, x.act
    from (values (k_soc, '1', 2750, null::uuid), (k_soc, '2', 37, null), (k_soc, '3', 135, null),
                 (k_aut, '1', 574, k_act), (k_aut, '2', 10, k_act), (k_aut, '3', 17, k_act)) x(e, code, desde, act)
   where not exists (select 1 from public.invoice_series s where s.company_id = x.e and s.code = x.code);

  -- 3 · El plan: las de venta, el IVA repercutido con su enlace a cada tipo y muchas 430 (la sociedad, más de 1.000).
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_at, updated_at)
  select k_cuenta, e, 'pymes', x.code, x.plantilla, x.nombre, x.kind, 'serie', cuando, cuando
    from unnest(array[k_soc, k_aut]) e,
         (values ('70000000', '700', 'Ventas de mercaderias', 'template'), ('70500000', '705', 'Prestaciones de servicios', 'template'),
                 ('47700004', '477', 'IVA repercutido 4 %', 'own'), ('47700010', '477', 'IVA repercutido 10 %', 'own'),
                 ('47700021', '477', 'IVA repercutido 21 %', 'own')) x(code, plantilla, nombre, kind)
  on conflict (company_id, code) do nothing;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_at, updated_at)
  values (k_cuenta, k_soc, 'pymes', '70500001', '705', 'Servicios de prueba (serie 3)', 'own', 'serie', cuando, cuando)
  on conflict (company_id, code) do nothing;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_at, updated_at)
  select k_cuenta, x.e, 'pymes', '4300' || lpad(n::text, 4, '0'), '4300', 'Clientes · Cliente inventado ' || lpad(n::text, 4, '0'), 'own', 'manual', cuando, cuando
    from (values (k_soc, 1200), (k_aut, 150)) x(e, hasta), generate_series(1, x.hasta) n
  on conflict (company_id, code) do nothing;

  for v_t in select t.id, t.rate, e from public.tax_rate t, unnest(array[k_soc, k_aut]) e
              where t.tax_system = 'iva' and t.is_system and t.valid_to is null and t.treatment = 'taxed' and t.rate in (4, 10, 21) loop
    select id into v_c from public.company_account where company_id = v_t.e and code = '477000' || lpad(v_t.rate::int::text, 2, '0');
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
    values (k_cuenta, v_t.e, v_c, 'tax_rate', v_t.id::text, 'repercutido', 'serie')
    on conflict (company_id, entity, entity_id, role) do nothing;
  end loop;

  -- 4 · Un cliente en cada empresa, con su ficha y su 430 (una de las de arriba).
  insert into public.party (id, account_id, name, tax_id, source, created_at, updated_at)
  values (k_cli_s, k_cuenta, 'Cliente de Prueba Emitir Sociedad, S.L.', 'B00000919', 'manual', cuando, cuando),
         (k_cli_a, k_cuenta, 'Cliente de Prueba Emitir Autonoma, S.L.', 'B00000927', 'manual', cuando, cuando)
  on conflict (id) do nothing;
  insert into public.party_role (account_id, party_id, role)
  select k_cuenta, p.id, 'customer' from unnest(array[k_cli_s, k_cli_a]) p(id)
   where not exists (select 1 from public.party_role r where r.party_id = p.id and r.role = 'customer');
  insert into public.customer_fiscal (party_id, account_id, legal_name, country_code, operation_scope, payment_terms_days, fiscal_street, fiscal_postal_code, fiscal_city)
  values (k_cli_s, k_cuenta, 'Cliente de Prueba Emitir Sociedad, S.L.', 'ES', 'domestic', 0, 'Calle del Cliente 1', '28000', 'Madrid'),
         (k_cli_a, k_cuenta, 'Cliente de Prueba Emitir Autonoma, S.L.', 'ES', 'domestic', 0, 'Calle del Cliente 2', '28000', 'Madrid')
  on conflict (party_id) do nothing;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  select k_cuenta, x.e, a.id, 'customer', x.party::text, 'principal', 'manual'
    from (values (k_soc, k_cli_s, '43000773'), (k_aut, k_cli_a, '43000077')) x(e, party, codigo)
    join public.company_account a on a.company_id = x.e and a.code = x.codigo
  on conflict (company_id, entity, entity_id, role) do nothing;

  -- Lo que la prueba necesita, contado.
  select count(*) into v_n from public.company_account where company_id = k_soc and code like '4%';
  if v_n <= 1000 then raise exception 'Semilla EMI1: la sociedad tiene % subcuentas del grupo 4 y tenían que ser más de 1.000.', v_n; end if;
  select count(*) into v_n from public.company_account_link where company_id in (k_soc, k_aut) and entity = 'tax_rate' and role = 'repercutido';
  if v_n < 6 then raise exception 'Semilla EMI1: solo % tipos de IVA con su repercutido en las dos empresas (tenían que ser 6).', v_n; end if;
  select count(*) into v_n from public.invoice_series where company_id in (k_soc, k_aut) and is_active;
  if v_n <> 6 then raise exception 'Semilla EMI1: hay % series activas en las dos empresas y tenían que ser 6.', v_n; end if;
  raise notice 'Semilla EMI1 OK: % con una sociedad (más de 1.000 subcuentas 4) y una autónoma en estimación.', correo;
end $$;

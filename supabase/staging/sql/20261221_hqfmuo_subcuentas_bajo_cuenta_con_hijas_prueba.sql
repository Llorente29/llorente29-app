-- supabase/staging/sql/20261221_hqfmuo_subcuentas_bajo_cuenta_con_hijas_prueba.sql
--
-- SOLO STAGING / BASE LOCAL. Prueba de la 20261221T1500 (conta_diez_subcuentas y el disparador company_account_madre): todo en una transacción con ROLLBACK.
-- Por sus caminos (regla 10): 1) con hoja, como antes (400 → 4000..., de serie y propia); 2) sin hoja, cuelga del antecesor más
-- largo de 3 dígitos o más como PROPIA, también la «de serie» del antecesor (28100000, 55200000); 3) sin nombre: el del antecesor,
-- pendiente; 4) sin antecesor de 3 dígitos: rechazada; 5) las que ya estaban no se tocan; 6) dos veces lo mismo no duplica.
-- Todo inventado (T11).

begin;
do $$
declare
  a constant uuid := 'c0700000-0000-4000-8000-0000000000a1';
  c constant uuid := 'c0700000-0000-4000-8000-0000000000c1';
  v_run uuid; r jsonb; v_n int; v_antes int;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA subcuentas: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (a, 'Prueba subcuentas', 'hqfmuo-prueba', 'active', 'otra_actividad', 'contabilidad');
  insert into public.company (id, account_id, legal_name, setup_step) values (c, a, 'Prueba Subcuentas, S.L.', 'hecho');
  insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits) values (c, a, 'pymes', 8);
  insert into public.import_run (account_id, company_id, program, kind, period_from, period_to)
  values (a, c, 'diez', 'historico', '2024-01-01', '2024-12-31') returning id into v_run;

  -- 1 · Con hoja: como siempre
  r := public.conta_diez_subcuentas(c, v_run, '[{"code":"40000901","nombre":"PROVEEDOR INVENTADO"},{"code":"99999999","nombre":"NADA"}]');
  if (r ->> 'nuevas')::int <> 1 or jsonb_array_length(r -> 'rechazadas') <> 1 then raise exception 'PRUEBA 1: %', r; end if;
  if not exists (select 1 from public.company_account where company_id = c and code = '40000901' and template_code = '4000' and kind = 'own') then
    raise exception 'PRUEBA 1: la 40000901 no cuelga de la 4000 como propia.';
  end if;

  -- 2 · Sin hoja: 5520000x bajo la 552 y 28100000 bajo la 281, propias (también la de serie del antecesor)
  r := public.conta_diez_subcuentas(c, v_run, '[{"code":"55200001","nombre":"SUPLIDOS INVENTADOS"},{"code":"55200000","nombre":"CUENTA CORRIENTE INVENTADA"},{"code":"28100000","nombre":"AMORTIZACION ACUMULADA INVENTADA"}]');
  if (r ->> 'nuevas')::int <> 3 or jsonb_array_length(r -> 'rechazadas') <> 0 then raise exception 'PRUEBA 2: %', r; end if;
  select count(*) into v_n from public.company_account
   where company_id = c and kind = 'own' and source = 'migrated' and not name_pending
     and ((code in ('55200001', '55200000') and template_code = '552') or (code = '28100000' and template_code = '281'));
  if v_n <> 3 then raise exception 'PRUEBA 2: las tres deben colgar como propias de su antecesor (%).', v_n; end if;

  -- 3 · Sin nombre: el del antecesor, pendiente
  r := public.conta_diez_subcuentas(c, v_run, '[{"code":"55200002"}]');
  if (r ->> 'nuevas')::int <> 1 or jsonb_array_length(r -> 'sinNombre') <> 1 then raise exception 'PRUEBA 3: %', r; end if;
  if not exists (select 1 from public.company_account where company_id = c and code = '55200002' and template_code = '552' and name_pending) then
    raise exception 'PRUEBA 3: sin nombre debía quedar pendiente bajo la 552.';
  end if;

  -- 4 · Sin antecesor de 3 dígitos o más: sigue rechazada
  r := public.conta_diez_subcuentas(c, v_run, '[{"code":"00000001","nombre":"NADA"},{"code":"44512345","nombre":"BAJO LA 44"}]');
  if (r ->> 'nuevas')::int <> 0 or jsonb_array_length(r -> 'rechazadas') <> 2 then raise exception 'PRUEBA 4: %', r; end if;

  -- 5 y 6 · Las que ya estaban no se tocan; otra vez lo mismo no duplica
  select count(*) into v_antes from public.company_account where company_id = c;
  r := public.conta_diez_subcuentas(c, v_run, '[{"code":"55200001","nombre":"OTRO NOMBRE"},{"code":"28100000","nombre":"OTRO"},{"code":"40000901","nombre":"OTRO"}]');
  if (r ->> 'nuevas')::int <> 0 or (r ->> 'estaban')::int <> 3 then raise exception 'PRUEBA 5: %', r; end if;
  select count(*) into v_n from public.company_account where company_id = c;
  if v_n <> v_antes then raise exception 'PRUEBA 6: duplicó (% → %).', v_antes, v_n; end if;
  if not exists (select 1 from public.company_account where company_id = c and code = '55200001' and name = 'SUPLIDOS INVENTADOS') then
    raise exception 'PRUEBA 5: cambió el nombre de una que ya estaba.';
  end if;

  -- 7 · La guarda sigue cerrada para lo que no es traído: a mano (o de IA) bajo una cuenta con hijas, no; y una traída que empieza por
  --     una hoja (5523...) es de la hoja, no de la 552.
  begin
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
    values (a, c, 'pymes', '55200009', '552', 'A MANO', 'own', 'manual');
    raise exception 'PRUEBA 7: dejó colgar a mano bajo una cuenta con hijas.';
  exception when check_violation then null;
  end;
  begin
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
    values (a, c, 'pymes', '55230009', '552', 'MAL', 'own', 'migrated');
    raise exception 'PRUEBA 7: dejó colgar de la 552 una que empieza por la hoja 5523.';
  exception when check_violation then null;
  end;

  begin
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
    values (a, c, 'pymes', '55200008', '552', 'IA', 'own', 'ai_accepted');
    raise exception 'PRUEBA 7: dejó colgar una de IA bajo una cuenta con hijas.';
  exception when check_violation then null;
  end;
  begin
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
    values (a, c, 'pymes', '44512345', '44', 'MADRE CORTA', 'own', 'migrated');
    raise exception 'PRUEBA 7: dejó colgar de una madre de 2 dígitos una que no es su genérica.';
  exception when check_violation then null;
  end;

  raise notice 'PRUEBA subcuentas OK: 1 con hoja igual · 2 sin hoja bajo el antecesor, propias · 3 sin nombre pendiente · 4 sin antecesor rechazada · 5-6 sin tocar ni duplicar · 7 la guarda sigue cerrada para lo manual y para lo que es de una hoja.';
end $$;
rollback;

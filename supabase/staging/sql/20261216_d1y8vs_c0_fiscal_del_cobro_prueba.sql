-- supabase/staging/sql/20261216_d1y8vs_c0_fiscal_del_cobro_prueba.sql
--
-- SOLO STAGING. Prueba del C0 (20261216T1300_d1y8vs_c0_fiscal_del_cobro), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Con datos inventados (T11):
--   1. Una cuenta con una autónoma (self_employed, tarifas sin IVA) y una sociedad (sin ajustes): las dos empresas salen, la
--      autónoma con precios_con_iva = false y retiene_por_cliente, la sociedad con lo de siempre (con IVA, no retiene).
--   2. Retienen: el cliente con «profesional» (15) y el de «profesional_inicio» (7); el de «alquiler» no sale.
--   3. Servicios sin retención: solo el marcado; uno de otra cuenta no sale.
--   4. La de la pantalla, sin sesión y COMO USUARIO (authenticated) que no es de la cuenta: vacía ('{}'); la interna no la
--      puede llamar un usuario (permiso).
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA C0: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_fiscal_del_cobro(uuid)') is null then raise exception 'PRUEBA C0 · 0: falta la 1300 delante.'; end if;
end $$;
set local statement_timeout = '60s';

do $$
declare
  a uuid := 'c0a00000-0000-4000-8000-000000000001'; b uuid := 'c0a00000-0000-4000-8000-000000000009';
  ea uuid := 'c0a00000-0000-4000-8000-000000000002'; es uuid := 'c0a00000-0000-4000-8000-000000000003';
  p15 uuid; p7 uuid; palq uuid; s1 uuid; s2 uuid; s3 uuid; j jsonb;
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba C0', 'prueba-c0'), (b, 'Otra cuenta C0', 'prueba-c0-otra');
  insert into public.company (id, account_id, legal_name, entity_kind) values (ea, a, 'Autónoma de Prueba C0', 'self_employed'), (es, a, 'Sociedad de Prueba C0 SL', 'company');
  insert into public.conta_gestoria_ajustes (company_id, account_id, precios_con_iva, iva_pct) values (ea, a, false, 21);
  insert into public.party (account_id, name) values (a, 'Cliente Quince C0') returning id into p15;
  insert into public.party (account_id, name) values (a, 'Cliente Siete C0') returning id into p7;
  insert into public.party (account_id, name) values (a, 'Cliente Alquiler C0') returning id into palq;
  insert into public.customer_fiscal (party_id, account_id, withholding_rate_id) values
    (p15, a, (select id from public.withholding_rate where code = 'profesional' and is_system order by valid_from desc nulls last limit 1)),
    (p7, a, (select id from public.withholding_rate where code = 'profesional_inicio' and is_system order by valid_from desc nulls last limit 1)),
    (palq, a, (select id from public.withholding_rate where code = 'alquiler' and is_system order by valid_from desc nulls last limit 1));
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma, sin_retencion) values (a, ea, 'vigilancia_c0', 'Vigilancia C0', 'fijo_mes', true) returning id into s1;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, ea, 'asesoria_c0', 'Asesoría C0', 'fijo_mes') returning id into s2;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma, sin_retencion) values (b, ea, 'vigilancia_otra_c0', 'Vigilancia otra C0', 'fijo_mes', true) returning id into s3;

  j := public._conta_fiscal_del_cobro(a);
  -- 1
  if jsonb_array_length(j->'empresas') <> 2 then raise exception 'C0 · 1: empresas %', j->'empresas'; end if;
  if not exists (select 1 from jsonb_array_elements(j->'empresas') x where (x->>'company_id')::uuid = ea and (x->>'precios_con_iva')::boolean = false
      and (x->>'retiene_por_cliente')::boolean and (x->>'iva_pct')::numeric = 21) then raise exception 'C0 · 1: autónoma %', j->'empresas'; end if;
  if not exists (select 1 from jsonb_array_elements(j->'empresas') x where (x->>'company_id')::uuid = es and (x->>'precios_con_iva')::boolean
      and not (x->>'retiene_por_cliente')::boolean) then raise exception 'C0 · 1: sociedad %', j->'empresas'; end if;
  -- 2
  if jsonb_array_length(j->'retienen') <> 2 then raise exception 'C0 · 2: retienen %', j->'retienen'; end if;
  if not exists (select 1 from jsonb_array_elements(j->'retienen') x where (x->>'party_id')::uuid = p15 and (x->>'pct')::numeric = 15) then raise exception 'C0 · 2: 15 %', j->'retienen'; end if;
  if not exists (select 1 from jsonb_array_elements(j->'retienen') x where (x->>'party_id')::uuid = p7 and (x->>'pct')::numeric = 7) then raise exception 'C0 · 2: 7 %', j->'retienen'; end if;
  -- 3
  if j->'servicios_sin_retencion' <> jsonb_build_array(s1) then raise exception 'C0 · 3: %', j->'servicios_sin_retencion'; end if;
  -- 4
  if public.conta_fiscal_del_cobro(a) <> '{}'::jsonb then raise exception 'C0 · 4: sin usuario no debería ver nada'; end if;
end $$;

-- 4 · Como usuario que no es de la cuenta: la de la pantalla, vacía; la interna, sin permiso.
select set_config('request.jwt.claims', '{"sub":"c0a00000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  if public.conta_fiscal_del_cobro('c0a00000-0000-4000-8000-000000000001') <> '{}'::jsonb then raise exception 'C0 · 4: un usuario de fuera no debería ver nada'; end if;
  begin
    perform public._conta_fiscal_del_cobro('c0a00000-0000-4000-8000-000000000001');
    raise exception 'C0 · 4: un usuario no debería poder llamar a la interna';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PRUEBA C0: 4 casos en verde.';
end $$;
reset role;
rollback;

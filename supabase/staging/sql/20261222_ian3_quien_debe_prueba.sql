-- supabase/staging/sql/20261222_ian3_quien_debe_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de IAN3 (20261222T0730_ian3_quien_debe): qué clientes deben. En una transacción con
-- ROLLBACK y con datos inventados. Cuenta A de la semilla C01 (administradora a1) y la B (b1).
--   1 · Sin persona, todos los que deben. Con persona, solo los que lleva. 2 · Un nombre que no está: la lista de nombres, sin deuda.
--   3 · B no lee nada de A; sin sesión, nada.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA IAN3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cobro_conector_deudores(uuid,text)') is null then raise exception 'PRUEBA IAN3 · 0: falta la 0730 delante.'; end if;
end $$;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; ua constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
        c1 constant uuid := '1a030000-0000-4000-8000-000000000001'; c2 constant uuid := '1a030000-0000-4000-8000-000000000002';
        e uuid := (select id from public.company where account_id = a order by id limit 1);
begin
  insert into public.party (id, account_id, name, source) values (c1, a, 'Con responsable IAN3 SL', 'manual'), (c2, a, 'Sin responsable IAN3 SL', 'manual');
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, origen, estado) values (a, c1, 'general', ua, 'sumied', 'vigente');
  insert into public.conta_deuda_anterior (account_id, company_id, party_id, concepto, origen, cent, creado_por_nombre)
  values (a, e, c1, 'Cuota inventada IAN3', date '2026-06-01', 7000, 'Prueba'), (a, e, c2, 'Cuota inventada IAN3', date '2026-06-01', 9000, 'Prueba');
  update public.user_profiles set display_name = 'Ánima Inventada' where user_id = ua and account_id = a;
  update public.user_active_account set account_id = a where user_id = ua;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c1 constant text := '1a030000-0000-4000-8000-000000000001'; c2 constant text := '1a030000-0000-4000-8000-000000000002'; j jsonb; v text;
begin
  j := public.conta_cobro_conector_deudores(a);
  if j::text not like '%' || c1 || '%' or j::text not like '%' || c2 || '%' then raise exception 'PRUEBA IAN3 · 1: faltan deudores: %', left(j::text, 500); end if;
  select btrim(p.nombre) into v from public.conta_crm_personas(a) p where p.user_id = 'c01a0000-0000-4000-8000-0000000000a1';
  j := public.conta_cobro_conector_deudores(a, upper(v));
  if j ->> 'persona' is distinct from v or j::text not like '%' || c1 || '%' or j::text like '%' || c2 || '%' then raise exception 'PRUEBA IAN3 · 1: no son los que lleva: %', left(j::text, 500); end if;
  j := public.conta_cobro_conector_deudores(a, 'zzquienes');
  if j ->> 'persona' is not null or jsonb_array_length(j -> 'empresas') <> 0 or (j ->> 'varias')::boolean or not (j -> 'candidatos') ? v then raise exception 'PRUEBA IAN3 · 2: un nombre que no está: %', left(j::text, 500); end if;
  begin perform public.conta_cobro_conector_deudores(a, '-'); raise exception 'PRUEBA IAN3 · 2: ¡vale un nombre sin letras!'; exception when invalid_parameter_value then null; end;
end $$;
reset role;
select set_config('folvy.cuenta_activa', '', true);
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin perform public.conta_cobro_conector_deudores('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA IAN3 · 3: ¡B lee los deudores de A!'; exception when insufficient_privilege then null; end;
  if public.conta_cobro_conector_deudores(public._cuenta_activa())::text like '%1a030000%' then raise exception 'PRUEBA IAN3 · 3: ¡salen los de A en la cuenta de B!'; end if;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.conta_cobro_conector_deudores(uuid,text)', 'execute') then raise exception 'PRUEBA IAN3 · 3: ¡sin sesión se puede!'; end if;
  raise notice 'PRUEBA IAN3 EN VERDE';
end $$;
rollback;

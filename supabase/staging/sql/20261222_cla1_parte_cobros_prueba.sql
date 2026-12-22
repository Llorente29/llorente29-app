-- supabase/staging/sql/20261222_cla1_parte_cobros_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de CLA1 (20261222T1500_cla1_parte_cobros), en una transacción con ROLLBACK y con datos inventados.
-- Cuenta A de la semilla C01 (administradora a1) y la B (b1).
--   1 · Un cliente que se está subiendo sale apartado; el que ya terminó, no; el que solo falló, sí. 2 · Una tarea de cobros abierta sale; hecha, no.
--   3 · Otra cuenta no lo lee. 4 · Sin sesión no se puede llamar.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CLA1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_agente_cobros_base(uuid)') is null then raise exception 'PRUEBA CLA1 · 0: falta la 1500 delante.'; end if;
end $$;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; ua constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; k int;
begin
  for k in 1..3 loop
    insert into public.party (id, account_id, name, tax_id, source) values (('c1a10000-0000-4000-8000-00000000000' || k)::uuid, a, 'Inventada CLA1 ' || k, 'CLA1INVENTADO' || k, 'manual');
    insert into public.party_role (party_id, account_id, role) values (('c1a10000-0000-4000-8000-00000000000' || k)::uuid, a, 'customer') on conflict do nothing;
  end loop;
  insert into public.conta_erp10_empresa_importada (account_id, codigo, aplicacion, nombre, nif, estado, creado_en) values
    (a, 990001, 'contabilidad', 'Inventada 1', 'CLA1 INVENTADO 1', 'importando', now()),
    (a, 990002, 'contabilidad', 'Inventada 2', 'CLA1INVENTADO2', 'fallida', now() - interval '1 day'), (a, 990002, 'contabilidad', 'Inventada 2', 'CLA1INVENTADO2', 'importada', now()),
    (a, 990003, 'estimacion', 'Inventada 3', 'cla1inventado3', 'fallida', now());
  update public.user_active_account set account_id = a where user_id = ua;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p constant uuid := 'c1a10000-0000-4000-8000-000000000001'; j jsonb; t uuid;
begin
  t := public.conta_crm_cliente_tarea(a, p, jsonb_build_object('titulo', 'Cobros · Llamarle', 'responsable_id', auth.uid()));
  j := public.conta_crm_agente_cobros_base(a);
  if not (j -> 'subiendo' @> '["c1a10000-0000-4000-8000-000000000001", "c1a10000-0000-4000-8000-000000000003"]') or j -> 'subiendo' @> '["c1a10000-0000-4000-8000-000000000002"]' then
    raise exception 'PRUEBA CLA1 · 1: los que se suben no salen bien: %', j -> 'subiendo'; end if;
  if not (j -> 'tareas' @> jsonb_build_array(jsonb_build_object('party_id', p, 'id', t))) then raise exception 'PRUEBA CLA1 · 2: la tarea abierta no sale: %', j -> 'tareas'; end if;
end $$;
reset role;
update public.conta_crm_tarea set estado = 'hecha', hecha_at = now() where party_id = 'c1a10000-0000-4000-8000-000000000001';
set local role authenticated;
do $$ begin
  if public.conta_crm_agente_cobros_base('c01a0000-0000-4000-8000-00000000000a') -> 'tareas' @> '[{"party_id": "c1a10000-0000-4000-8000-000000000001"}]' then raise exception 'PRUEBA CLA1 · 2: ¡sale una tarea hecha!'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$ begin
  begin perform public.conta_crm_agente_cobros_base('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA CLA1 · 3: ¡lo lee otra cuenta!'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.conta_crm_agente_cobros_base(uuid)', 'execute') then raise exception 'PRUEBA CLA1 · 4: ¡se puede llamar sin sesión!'; end if;
  raise notice 'PRUEBA CLA1 EN VERDE';
end $$;
rollback;

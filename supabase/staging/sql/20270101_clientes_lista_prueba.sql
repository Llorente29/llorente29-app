-- supabase/staging/sql/20270101_clientes_lista_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de 20270101T2200_bvnbna_clientes_lista, que el ensayo pone delante en la misma sesión.
-- Todo en ROLLBACK y con datos inventados. Cuenta A de la semilla C01 (administradora a1) y la B (b1).
-- Nombra lo que añade: public.conta_crm_clientes_lista(uuid).
--   1. Una entrada por cliente con estado, ni una más ni una menos.
--   2. «contable», el vigente; «tareas», las abiertas sin contar las partes, las hechas ni las archivadas; el último pago, el del último mes cobrado.
--   3. Otra cuenta no ve nada de esta, y anon no puede llamarla.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CLI27: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_clientes_lista(uuid)') is null then raise exception 'PRUEBA CLI27 · 0: falta la 20270101T2200 delante.'; end if;
end $$;
set local statement_timeout = '60s';
create temporary table cl (k text primary key, ref uuid) on commit drop;
grant all on cl to authenticated, anon;

set local session_replication_role = replica;  -- sin colas ni avisos: se escribe lo justo
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  a1 constant uuid := 'c01a0000-0000-4000-8000-0000000000a1';
  a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  v uuid := gen_random_uuid(); t uuid; emp uuid;
begin
  select id into emp from public.company where account_id = a order by created_at limit 1;
  insert into public.party (id, account_id, name) values (v, a, 'Cliente Inventado CLI27');
  insert into cl values ('cliente', v);
  insert into public.conta_crm_cliente_estado (party_id, account_id, estado, estimado, revisar, porque, solo_renta, fuentes) values (v, a, 'inactivo', true, true, 'Inventado', false, 1);
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen, hasta_at) values
    (a, v, 'contable', a1, 'vigente', 'sumied', null), (a, v, 'contable', a6, 'anterior', 'sumied', now());
  insert into public.conta_crm_tarea (account_id, titulo, party_id) values (a, 'Abierta', v) returning id into t;
  insert into public.conta_crm_tarea (account_id, titulo, party_id, padre_id) values (a, 'Parte de la abierta', v, t);
  insert into public.conta_crm_tarea (account_id, titulo, party_id, estado, hecha_at) values (a, 'Hecha', v, 'hecha', now());
  insert into public.conta_crm_tarea (account_id, titulo, party_id, archivado_at) values (a, 'Archivada', v, now());
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, cobrado_cent) values
    (a, emp, v, '2026-11', 'pagado', 6050), (a, emp, v, '2026-12', 'pagado', 7260), (a, emp, v, '2099-01', 'pagado', 9999);
end $$;
set local session_replication_role = origin;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare j jsonb := public.conta_crm_clientes_lista('c01a0000-0000-4000-8000-00000000000a'); x jsonb; n int; m int;
begin
  select count(*) into n from jsonb_object_keys(j -> 'clientes');
  select count(*) into m from public.conta_crm_cliente_estado where account_id = 'c01a0000-0000-4000-8000-00000000000a';
  if n <> m then raise exception 'PRUEBA CLI27 · 1: hay % clientes y salen %.', m, n; end if;
  x := j -> 'clientes' -> (select ref::text from cl where k = 'cliente');
  if x is distinct from jsonb_build_object('cobra', '[]'::jsonb, 'contable', 'c01a0000-0000-4000-8000-0000000000a1', 'tareas', 1, 'situacion', null, 'ultimo_mes', '2026-12', 'ultimo_cent', 7260) then
    raise exception 'PRUEBA CLI27 · 2: sale %', x;
  end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$ begin
  if public.conta_crm_clientes_lista('c01a0000-0000-4000-8000-00000000000a') <> '{"cobradoras": [], "clientes": {}}'::jsonb then raise exception 'PRUEBA CLI27 · 3: otra cuenta ve clientes de esta.'; end if;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.conta_crm_clientes_lista(uuid)', 'execute') then raise exception 'PRUEBA CLI27 · 3: anon puede ejecutarla.'; end if;
end $$;
rollback;

-- supabase/staging/sql/20261216_e7a2_seleccion_por_despacho_prueba.sql
--
-- SOLO STAGING. Prueba de la E7a2 (20261216T1610 y 1611: la lista de «Selección de empresa» por despacho), con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. Necesita la E7a (0100) y la asesoría de la semilla P01 (…a0, su
-- administradora …a1) y el núcleo (…e0, su persona …e1). Dentro del ROLLBACK se inventan: un segundo despacho con 1.000
-- empresas de ERP10 (sin Sumied) y tres cuentas de clientes:
--   · CL, una empresa, en la lista del despacho dos; la administradora está en CL → cuelga del despacho (sin pestaña).
--   · CP, dos empresas, solo una en la lista → no cuelga (sale su pestaña).
--   · CX, una empresa en la lista del despacho dos, de una cuenta en la que la administradora NO está.
--   1. Con la 1610 y la 1611, conta_seleccion_empresas() sigue dando lo mismo que antes de la 1610 (la misma lista, el mismo despacho).
--   2. conta_seleccion_empresas_de(despacho dos): su lista COMPLETA (1.003 filas), con sus códigos y origen; la empresa de
--      CL se abre, la de CX no. «despachos» trae los dos con sus activas; «cuentas_en_despacho», CL y no CP. Y tarda poco.
--      La estrella y «la he abierto» de la empresa de CX (en la lista del despacho dos, no del abierto): sí.
--   3. Quien no es del despacho dos (la persona del núcleo): 42501; la estrella de la de CX, tampoco.
--   4. La vuelta atrás: las dos funciones, byte a byte como antes; las nuevas, fuera.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA E7A2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA E7A2: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
  if to_regprocedure('public.conta_seleccion_empresas()') is null then raise exception 'PRUEBA E7A2: falta la E7a (0100).'; end if;
end $$;

-- Lo de antes, como lo ve la administradora.
select set_config('request.jwt.claims', '{"sub": "d5ac0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
set local role authenticated;
create temp table _antes on commit drop as select public.conta_seleccion_empresas() l;
reset role;

-- Lo inventado (dentro del ROLLBACK), sin los disparadores de alta de cuenta (cursos, Folvy…): aquí solo cuentan las filas.
select set_config('request.jwt.claims', '', true);
set local session_replication_role = replica;
insert into public.accounts (id, name, slug, tax_advisor_since) values
  ('e7a20000-0000-4000-8000-0000000000d2', 'Zeta Despacho de Prueba Dos', 'e7a2-prueba-despacho-dos', now());
insert into public.accounts (id, name, slug) values
  ('e7a20000-0000-4000-8000-0000000000c1', 'Cliente de Prueba Con Cuenta', 'e7a2-prueba-cl'),
  ('e7a20000-0000-4000-8000-0000000000c2', 'Cliente de Prueba Partido', 'e7a2-prueba-cp'),
  ('e7a20000-0000-4000-8000-0000000000c3', 'Cliente de Prueba Ajeno', 'e7a2-prueba-cx');
insert into public.company (id, account_id, legal_name, tax_id) values
  ('e7a20000-0000-4000-8000-0000000000c9', 'e7a20000-0000-4000-8000-0000000000c1', 'CLIENTE DE PRUEBA CON CUENTA SL', 'B00000001'),
  ('e7a20000-0000-4000-8000-0000000000ca', 'e7a20000-0000-4000-8000-0000000000c2', 'PARTIDO DE PRUEBA UNO SL', 'B00000002'),
  ('e7a20000-0000-4000-8000-0000000000cb', 'e7a20000-0000-4000-8000-0000000000c2', 'PARTIDO DE PRUEBA DOS SL', 'B00000003'),
  ('e7a20000-0000-4000-8000-0000000000cc', 'e7a20000-0000-4000-8000-0000000000c3', 'AJENO DE PRUEBA SL', 'B00000004');
insert into public.user_profiles (user_id, account_id, role, display_name) values
  ('d5ac0000-0000-4000-8000-0000000000a1', 'e7a20000-0000-4000-8000-0000000000d2', 'admin', 'Administradora de Prueba'),
  ('d5ac0000-0000-4000-8000-0000000000a1', 'e7a20000-0000-4000-8000-0000000000c1', 'admin', 'Administradora de Prueba'),
  ('d5ac0000-0000-4000-8000-0000000000a1', 'e7a20000-0000-4000-8000-0000000000c2', 'admin', 'Administradora de Prueba');
insert into public.conta_despacho_empresa (account_id, codigo, origen, company_id) values
  ('e7a20000-0000-4000-8000-0000000000d2', '1', 'sumied', 'e7a20000-0000-4000-8000-0000000000c9'),
  ('e7a20000-0000-4000-8000-0000000000d2', '2', 'sumied', 'e7a20000-0000-4000-8000-0000000000ca'),
  ('e7a20000-0000-4000-8000-0000000000d2', '3', 'sumied', 'e7a20000-0000-4000-8000-0000000000cc');
insert into public.conta_despacho_empresa (account_id, codigo, origen)
  select 'e7a20000-0000-4000-8000-0000000000d2', (1000 + g)::text, 'erp10' from generate_series(1, 1000) g;
set local session_replication_role = origin;

-- 1 · La 1610 y la 1611; la de antes da lo mismo ────────────────────────────────────────────────────────────────────────────────
\i supabase/migrations/20261216T1610_e7a2_seleccion_por_despacho.sql
\i supabase/migrations/20261216T1611_e7a2_seleccion_una_sola_lista.sql
select set_config('request.jwt.claims', '{"sub": "d5ac0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
set local role authenticated;
do $$
declare l jsonb; a jsonb;
begin
  select x.l into a from _antes x;
  l := public.conta_seleccion_empresas();
  if l->'despacho' is distinct from a->'despacho' then raise exception 'PRUEBA E7A2 1a: otro despacho: % (antes %)', l->'despacho', a->'despacho'; end if;
  -- Antes de inventar, la de P01; ahora, la misma (P01 va antes por nombre: «Asesoría…» < «Zeta…»).
  if l->'empresas' is distinct from a->'empresas' then raise exception 'PRUEBA E7A2 1b: la lista de siempre ha cambiado.'; end if;
  if l is distinct from public.conta_seleccion_empresas_de(null) then raise exception 'PRUEBA E7A2 1c: la de antes no es la nueva con nulo.'; end if;
end $$;

-- 2 · La lista del despacho dos ───────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  d2 constant uuid := 'e7a20000-0000-4000-8000-0000000000d2';
  l jsonb; f jsonb; t0 timestamptz; ms numeric;
begin
  t0 := clock_timestamp();
  l := public.conta_seleccion_empresas_de(d2);
  ms := extract(epoch from clock_timestamp() - t0) * 1000;
  raise notice 'PRUEBA E7A2 · la lista de 1.003 empresas en % ms', round(ms);
  if ms > 3000 then raise exception 'PRUEBA E7A2 2a: la lista de 1.003 empresas tarda % ms.', round(ms); end if;
  if (l->'despacho'->>'id')::uuid is distinct from d2 then raise exception 'PRUEBA E7A2 2b: no es el despacho pedido: %', l->'despacho'; end if;
  if jsonb_array_length(l->'empresas') <> 1003 then raise exception 'PRUEBA E7A2 2c: % filas, y son 1.003.', jsonb_array_length(l->'empresas'); end if;
  if (select count(*) from jsonb_array_elements(l->'empresas') x where x->>'origen' = 'erp10' and x->>'codigo' is not null) <> 1000 then
    raise exception 'PRUEBA E7A2 2d: las de ERP10 no salen con su código.';
  end if;
  select x into f from jsonb_array_elements(l->'empresas') x where x->>'empresa' = 'e7a20000-0000-4000-8000-0000000000c9';
  if f is null or (f->>'puede_abrir')::boolean is not true or f->>'codigo' <> '1' then raise exception 'PRUEBA E7A2 2e: la de CL: %', f; end if;
  select x into f from jsonb_array_elements(l->'empresas') x where x->>'empresa' = 'e7a20000-0000-4000-8000-0000000000cc';
  if f is null or (f->>'puede_abrir')::boolean then raise exception 'PRUEBA E7A2 2f: la de CX: %', f; end if;
  if not exists (select 1 from jsonb_array_elements(l->'despachos') x where x->>'id' = d2::text and (x->>'activas')::int = 1003)
     or not exists (select 1 from jsonb_array_elements(l->'despachos') x where x->>'id' = 'd5ac0000-0000-4000-8000-0000000000a0') then
    raise exception 'PRUEBA E7A2 2g: los despachos: %', l->'despachos';
  end if;
  if l->'cuentas_en_despacho' <> jsonb_build_array(jsonb_build_object('cuenta', 'e7a20000-0000-4000-8000-0000000000c1', 'despacho', d2)) then
    raise exception 'PRUEBA E7A2 2h: las cuentas que cuelgan: %', l->'cuentas_en_despacho';
  end if;
  -- La estrella y «la he abierto», en la lista del despacho dos (el abierto es P01).
  perform public.conta_empresa_fijar('e7a20000-0000-4000-8000-0000000000cc', true);
  perform public.conta_empresa_abierta('e7a20000-0000-4000-8000-0000000000cc');
  select x into f from jsonb_array_elements(public.conta_seleccion_empresas_de(d2)->'empresas') x where x->>'empresa' = 'e7a20000-0000-4000-8000-0000000000cc';
  if (f->>'fijada')::boolean is not true or f->>'abierta_en' is null then raise exception 'PRUEBA E7A2 2i: ni fijada ni abierta: %', f; end if;
end $$;

-- 3 · Quien no es del despacho dos ─────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub": "c0e20000-0000-4000-8000-0000000000e1", "role": "authenticated"}', true);
do $$
declare l jsonb;
begin
  begin
    perform public.conta_seleccion_empresas_de('e7a20000-0000-4000-8000-0000000000d2');
    raise exception 'PRUEBA E7A2 3a: ha leído la lista de un despacho que no es suyo.';
  exception when sqlstate '42501' then null;
  end;
  begin
    perform public.conta_empresa_fijar('e7a20000-0000-4000-8000-0000000000cc', true);
    raise exception 'PRUEBA E7A2 3b: ha fijado una empresa que no es de su lista.';
  exception when sqlstate '42501' then null;
  end;
  l := public.conta_seleccion_empresas_de(null);
  if l->'despacho' <> 'null'::jsonb or l->'despachos' <> '[]'::jsonb or l->'cuentas_en_despacho' <> '[]'::jsonb then
    raise exception 'PRUEBA E7A2 3c: sin despacho, sale algo de despachos: %', l - 'empresas';
  end if;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;

-- 4 · La vuelta atrás ──────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261216T1611_e7a2_seleccion_una_sola_lista.down.sql
\i supabase/vuelta-atras/20261216T1610_e7a2_seleccion_por_despacho.down.sql
do $$ begin
  -- _restaurar_funcion ya comprueba la huella del respaldo (byte a byte); aquí, que son las de antes de verdad.
  if pg_get_functiondef('public.conta_seleccion_empresas()'::regprocedure) like '%conta_seleccion_empresas_de%'
     or pg_get_functiondef('public._conta_empresa_en_mi_lista(uuid)'::regprocedure) like '%_conta_es_mi_despacho%' then
    raise exception 'PRUEBA E7A2 4a: la vuelta atrás no deja las dos funciones como estaban.';
  end if;
  if to_regprocedure('public.conta_seleccion_empresas_de(uuid)') is not null or to_regprocedure('public._conta_es_mi_despacho(uuid)') is not null then
    raise exception 'PRUEBA E7A2 4b: quedan las funciones nuevas.';
  end if;
end $$;
select 'PRUEBA E7A2: todo bien' as resultado;
rollback;

-- supabase/staging/sql/20261219_crmorg5b_repetidos_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRMORG5 B (20261219T2230_crmorg5b_fundir y, en caliente,
-- 20261219T2231_crmorg5b_casar_unir_en_caliente). Todo en una transacción con ROLLBACK. Nombra lo que añade y cambia:
-- public._conta_crm_persona_fundir(uuid, uuid, uuid), public.conta_crm_persona_unir(uuid, uuid, text),
-- public.conta_crm_reparto_casar(uuid, text, uuid), public.conta_crm_reparto_unir_usuarios(uuid, uuid, uuid).
--
-- Cuenta A de la semilla C01 (administradora a1, empleadas a6 y a7). Datos inventados.
--   1 · «Es este usuario» con dos fichas: la de Bitrix24 se funde en la del usuario (Bitrix24, áreas, jefatura) y queda
--       de baja. Ya no queda una ficha vacía en su departamento.
--   2 · «Unir usuarios»: la ficha del que se une pasa a la del bueno y queda de baja; el recuento lo dice.
--   3 · Una ficha suelta (sin usuario) se une con su persona: clientes y tareas apartadas pasan.
--   4 · Nunca se tocan usuarios: user_profiles, igual antes y después.
--   5 · Seguridad: anon no llama a nada; fundir no es pública; una empleada no une.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRMORG5B: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_crm_persona_fundir(uuid, uuid, uuid)') is null then raise exception 'PRUEBA CRMORG5B · 0: falta la 2230 delante.'; end if;
end $$;

create temporary table og5b (k text primary key, ref uuid, txt text) on commit drop;
grant all on og5b to authenticated, anon, service_role;

do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; pb uuid; pu uuid; p7 uuid; ps uuid; d uuid; c1 uuid;
begin
  insert into og5b (k, txt) select 'perfiles', md5(string_agg(to_jsonb(p)::text, ',' order by p.id)) from public.user_profiles p where p.account_id = a;
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, activo, tipo) values (a, 'bx81', 'Ana Repetida', true, 'employee');
  insert into public.conta_crm_persona (account_id, bitrix_id, nombre, cargo) values (a, 'bx81', 'Ana Repetida', 'Directora inventada') returning id into pb;
  insert into public.conta_crm_persona (account_id, user_id) values (a, 'c01a0000-0000-4000-8000-0000000000a6') returning id into pu;
  insert into public.conta_crm_persona (account_id, user_id, nombre) values (a, 'c01a0000-0000-4000-8000-0000000000a7', 'Elena Repetida') returning id into p7;
  insert into public.conta_crm_persona (account_id, nombre) values (a, 'Ficha Suelta Inventada') returning id into ps;
  insert into public.conta_crm_departamento (account_id, nombre, area, responsable_id) values (a, 'Dirección inventada', 'general', pb) returning id into d;
  update public.conta_crm_persona set departamento_id = d where id = pb;
  insert into public.conta_crm_persona_area (account_id, persona_id, area, papel, capacidad) values
    (a, pb, 'general', 'miembro', 40), (a, p7, 'fiscal', 'miembro', 90), (a, ps, 'renta', 'apoyo', null);
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Repetidos SL', public.party_nif('B00000060'), 'manual') returning id into c1;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, persona_id, estado, origen, aceptada_at)
    values (a, c1, 'renta', ps, 'propuesta', 'sumied', now());
  insert into public.conta_crm_tarea (account_id, titulo, area, para_persona_id) values (a, 'Tarea de prueba apartada para la suelta', 'renta', ps);
  insert into og5b (k, ref) values ('pb', pb), ('pu', pu), ('p7', p7), ('ps', ps), ('d', d);
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;

-- ── 1 · «Es este usuario» con dos fichas ─────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb; pb public.conta_crm_persona; pu public.conta_crm_persona;
begin
  j := public.conta_crm_reparto_casar(a, 'bx81', 'c01a0000-0000-4000-8000-0000000000a6');
  select * into pb from public.conta_crm_persona where id = (select ref from og5b where k = 'pb');
  select * into pu from public.conta_crm_persona where id = (select ref from og5b where k = 'pu');
  if pb.baja_at is null or (pb.baja_traspaso ->> 'fundida_en')::uuid is distinct from pu.id then
    raise exception 'PRUEBA CRMORG5B · 1a: la ficha de Bitrix24 queda de baja, fundida en la del usuario. Sale %', to_jsonb(pb);
  end if;
  if pu.bitrix_id is distinct from 'bx81' or pu.cargo is distinct from 'Directora inventada' or pu.nombre is distinct from 'Ana Repetida' then
    raise exception 'PRUEBA CRMORG5B · 1b: la del usuario se lleva Bitrix24 y los datos que le faltaban. Sale %', to_jsonb(pu);
  end if;
  if (select responsable_id from public.conta_crm_departamento where id = (select ref from og5b where k = 'd')) is distinct from pu.id then
    raise exception 'PRUEBA CRMORG5B · 1c: dirige su equipo';
  end if;
  if not exists (select 1 from public.conta_crm_persona_area where persona_id = pu.id and area = 'general' and capacidad = 40)
     or exists (select 1 from public.conta_crm_persona_area where persona_id = pb.id) then
    raise exception 'PRUEBA CRMORG5B · 1d: sus áreas pasan';
  end if;
  -- Ya no sale en el organigrama: ninguna ficha vacía en «Dirección».
  if exists (select 1 from jsonb_array_elements(public.conta_crm_organigrama(a) -> 'personas') x where (x ->> 'id')::uuid = pb.id) then
    raise exception 'PRUEBA CRMORG5B · 1e: la fundida no sale en el organigrama';
  end if;
end $$;

-- ── 2 · «Unir usuarios»: a7 en a6 ────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb; p7 public.conta_crm_persona;
begin
  j := public.conta_crm_reparto_unir_usuarios(a, 'c01a0000-0000-4000-8000-0000000000a7', 'c01a0000-0000-4000-8000-0000000000a6');
  select * into p7 from public.conta_crm_persona where id = (select ref from og5b where k = 'p7');
  if p7.baja_at is null or p7.user_id is distinct from 'c01a0000-0000-4000-8000-0000000000a7' then
    raise exception 'PRUEBA CRMORG5B · 2a: la ficha del unido, de baja y con su usuario intacto. Sale %', to_jsonb(p7);
  end if;
  if not exists (select 1 from public.conta_crm_persona_area where persona_id = (select ref from og5b where k = 'pu') and area = 'fiscal') then
    raise exception 'PRUEBA CRMORG5B · 2b: Fiscal pasa al bueno';
  end if;
  if (j -> 'ficha' ->> 'areas')::int is distinct from 1 or j ->> 'frase' not like '%Su ficha del equipo (áreas y equipo) pasa también.' then
    raise exception 'PRUEBA CRMORG5B · 2c: el recuento y la frase lo dicen. Sale %', j;
  end if;
end $$;

-- ── 3 · Una ficha suelta con su persona ──────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb; pu uuid := (select ref from og5b where k = 'pu');
begin
  j := public.conta_crm_persona_unir(a, (select ref from og5b where k = 'ps'), 'u:c01a0000-0000-4000-8000-0000000000a6');
  if j ->> 'frase' <> 'Unidas en Ana Repetida. Pasan 1 área, 1 cliente y 1 tarea apartada.' then raise exception 'PRUEBA CRMORG5B · 3a: la frase. Sale %', j; end if;
  if not exists (select 1 from public.conta_crm_cliente_responsable where account_id = a and persona_id = pu and area = 'renta')
     or not exists (select 1 from public.conta_crm_tarea where account_id = a and para_persona_id = pu) then
    raise exception 'PRUEBA CRMORG5B · 3b: el cliente y la tarea apartada pasan';
  end if;
  j := public.conta_crm_persona_unir(a, (select ref from og5b where k = 'ps'), 'u:c01a0000-0000-4000-8000-0000000000a6');
  if not (j ->> 'ya')::boolean then raise exception 'PRUEBA CRMORG5B · 3c: dos veces no hace nada. Sale %', j; end if;
  begin perform public.conta_crm_persona_unir(a, pu, 'p:' || (select ref from og5b where k = 'pb'));
    raise exception 'PRUEBA CRMORG5B · 3d: una ficha con usuario no se une así';
  exception when sqlstate '22023' then null; end;
end $$;

-- ── 4 · Nunca se tocan usuarios ──────────────────────────────────────────────────────────────────────────────────
reset role;
do $$ begin
  if (select md5(string_agg(to_jsonb(p)::text, ',' order by p.id)) from public.user_profiles p where p.account_id = 'c01a0000-0000-4000-8000-00000000000a')
     is distinct from (select txt from og5b where k = 'perfiles') then
    raise exception 'PRUEBA CRMORG5B · 4: user_profiles ha cambiado';
  end if;
end $$;

-- ── 5 · Seguridad ────────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
begin
  begin perform public.conta_crm_persona_unir(a, gen_random_uuid(), 'u:c01a0000-0000-4000-8000-0000000000a6'); raise exception 'PRUEBA CRMORG5B · 5a: una empleada no une';
  exception when sqlstate '42501' then null; end;
  begin perform public._conta_crm_persona_fundir(a, gen_random_uuid(), gen_random_uuid()); raise exception 'PRUEBA CRMORG5B · 5b: fundir no es pública';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin perform public.conta_crm_persona_unir('c01a0000-0000-4000-8000-00000000000a', gen_random_uuid(), 'u:x'); raise exception 'PRUEBA CRMORG5B · 5c: anon no une';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

do $$ begin raise notice 'PRUEBA CRMORG5B: todo bien.'; end $$;
rollback;

-- supabase/staging/sql/20261226_hoy2_responsabilidades_prueba.sql
--
-- SOLO STAGING. Prueba de 20261226T1430 (HOY2), como usuario y en una transacción con ROLLBACK: lo que sale sin poner nada, poner varias con
-- una principal, deshacer (vuelven el papel y la capacidad), y que ni quien no administra ni otra cuenta lo cambian o lo ven.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; ajena constant uuid := 'c01b0000-0000-4000-8000-00000000000b';
  jefe constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  pe uuid; dep uuid; r record; j jsonb; antes jsonb; n int;
  s_jefe text := json_build_object('sub', jefe, 'role', 'authenticated')::text; s_otro text := json_build_object('sub', otro, 'role', 'authenticated')::text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA HOY2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.user_profiles where account_id = c and user_id = otro) then raise exception 'PRUEBA HOY2: falta el usuario de la semilla.'; end if;
  insert into public.conta_crm_rol (account_id, user_id, rol) values (c, otro, 'tecnico') on conflict (account_id, user_id) do update set rol = 'tecnico';
  insert into public.conta_crm_persona (account_id, user_id) values (c, otro) on conflict do nothing;
  select id into pe from public.conta_crm_persona where account_id = c and user_id = otro;
  delete from public.conta_crm_persona_area where persona_id = pe;
  delete from public.conta_crm_persona_area pa using public.conta_crm_persona p where pa.persona_id = p.id and p.account_id = c and p.user_id = jefe;
  insert into public.conta_crm_departamento (account_id, nombre, area) values (c, 'Prueba HOY2', 'laboral') returning id into dep;
  update public.conta_crm_persona set departamento_id = dep, hoy_extra = null, hoy_principal = null where id = pe;
  update public.conta_crm_persona set departamento_id = null, hoy_extra = null, hoy_principal = null where account_id = c and user_id = jefe;

  -- 1 · Sin poner nada: el del departamento y, a quien administra, dirección.
  perform set_config('request.jwt.claims', s_jefe, true); set local role authenticated;
  select * into r from public.conta_crm_hoy_papeles(c) x where x.user_id = otro;
  if r.papeles is distinct from array['laboral'] or r.principal is distinct from 'laboral' or r.puesto then raise exception 'PRUEBA HOY2 · 1: %', r; end if;
  select * into r from public.conta_crm_hoy_papeles(c) x where x.user_id = jefe;
  if r.principal is distinct from 'direccion' then raise exception 'PRUEBA HOY2 · 1: %', r; end if;

  -- 2 · Varias, con una principal que no es la primera; y deshacer.
  j := public.conta_crm_hoy_papeles_guardar(c, 'u:' || otro, '{"papeles": ["cobros", "laboral", "contable"], "principal": "laboral"}');
  if j #> '{antes,papeles}' is distinct from 'null'::jsonb then raise exception 'PRUEBA HOY2 · 2: %', j; end if;
  select * into r from public.conta_crm_hoy_papeles(c) x where x.user_id = otro;
  if r.papeles is distinct from array['cobros', 'contable', 'laboral'] or r.principal <> 'laboral' or not r.puesto then raise exception 'PRUEBA HOY2 · 2: %', r; end if;
  reset role;
  update public.conta_crm_persona_area set papel = 'miembro', capacidad = 40 where persona_id = pe and area = 'contable';
  set local role authenticated;
  antes := public.conta_crm_hoy_papeles_guardar(c, 'u:' || otro, '{"papeles": ["laboral"], "principal": null}') -> 'antes';
  if exists (select 1 from public.conta_crm_persona_area where persona_id = pe and area = 'contable') then raise exception 'PRUEBA HOY2 · 2: no quita el área.'; end if;
  perform public.conta_crm_hoy_papeles_guardar(c, 'u:' || otro, antes);
  select count(*) into n from public.conta_crm_persona_area where persona_id = pe and area = 'contable' and capacidad = 40;
  select * into r from public.conta_crm_hoy_papeles(c) x where x.user_id = otro;
  if n <> 1 or r.principal <> 'laboral' or cardinality(r.papeles) <> 3 then raise exception 'PRUEBA HOY2 · 2: deshacer no lo deja igual: %', r; end if;
  perform public.conta_crm_hoy_papeles_guardar(c, 'u:' || otro, '{"papeles": null}');
  if (select x.puesto from public.conta_crm_hoy_papeles(c) x where x.user_id = otro) then raise exception 'PRUEBA HOY2 · 2: no vuelve a lo de fábrica.'; end if;

  -- 3 · Lo que no vale.
  begin perform public.conta_crm_hoy_papeles_guardar(c, 'u:' || otro, '{"papeles": ["jefe"]}'); raise exception 'PRUEBA HOY2 · 3: vale cualquiera.'; exception when others then if sqlerrm not like '%no existe%' then raise; end if; end;
  begin perform public.conta_crm_hoy_papeles_guardar(c, 'u:' || otro, '{"papeles": ["fiscal"], "principal": "laboral"}'); raise exception 'PRUEBA HOY2 · 3: principal que no lleva.'; exception when others then if sqlerrm not like '%una de las que lleva%' then raise; end if; end;
  begin perform public.conta_crm_hoy_papeles_guardar(ajena, 'u:' || otro, '{"papeles": []}'); raise exception 'PRUEBA HOY2 · 3: cambia otra cuenta.'; exception when insufficient_privilege then null; end;
  if exists (select 1 from public.conta_crm_hoy_papeles(ajena)) then raise exception 'PRUEBA HOY2 · 3: lee otra cuenta.'; end if;

  -- 4 · Quien no administra ve lo suyo y no cambia nada.
  perform set_config('request.jwt.claims', s_otro, true);
  if (select x.principal from public.conta_crm_hoy_papeles(c) x where x.user_id = otro) is distinct from 'laboral' then raise exception 'PRUEBA HOY2 · 4: no ve lo suyo.'; end if;
  begin perform public.conta_crm_hoy_papeles_guardar(c, 'u:' || otro, '{"papeles": ["renta"]}'); raise exception 'PRUEBA HOY2 · 4: se pone Renta a sí mismo.'; exception when insufficient_privilege then null; end;
  reset role;
  if has_function_privilege('anon', 'public.conta_crm_hoy_papeles(uuid)', 'execute') then raise exception 'PRUEBA HOY2 · 4: anon la llama.'; end if;
  raise notice 'PRUEBA HOY2: bien.';
end $$;
rollback;

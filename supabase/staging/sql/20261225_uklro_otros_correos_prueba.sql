-- supabase/staging/sql/20261225_uklro_otros_correos_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de 20261225T1600_uklro_otros_correos, en una transacción con ROLLBACK.
-- public.conta_crm_personas_correos(uuid), public.conta_crm_persona_correo_poner(uuid, uuid, jsonb, text),
-- public.conta_crm_persona_correo_quitar(uuid, uuid, text). Cuenta A de la semilla C01 (administradora a1, empleadas
-- a6 y a7). Correos inventados.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CORREOS: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;

delete from public.conta_crm_persona_correo where account_id = 'c01a0000-0000-4000-8000-00000000000a';
delete from public.conta_crm_usuario_unido where account_id = 'c01a0000-0000-4000-8000-00000000000a';

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb; p uuid; n int;
begin
  -- 1 · Sin ficha todavía: se crea; queda en minúsculas y sin espacios.
  j := public.conta_crm_persona_correo_poner(a, null, '{"user_id":"c01a0000-0000-4000-8000-0000000000a7"}', '  Otro.Prueba@Ejemplo.TEST ');
  p := (j ->> 'id')::uuid;
  if j ->> 'correo' <> 'otro.prueba@ejemplo.test' or j ->> 'clave' <> 'u:c01a0000-0000-4000-8000-0000000000a7' then raise exception 'PRUEBA CORREOS · 1: %', j; end if;
  -- 2 · No se repite, y el que no es un correo no entra.
  begin perform public.conta_crm_persona_correo_poner(a, p, null, 'OTRO.prueba@ejemplo.test'); raise exception 'PRUEBA CORREOS · 2a: se repite';
  exception when unique_violation then null; end;
  begin perform public.conta_crm_persona_correo_poner(a, p, null, 'no-es-un-correo'); raise exception 'PRUEBA CORREOS · 2b: entra';
  exception when invalid_parameter_value then null; end;
  -- 3 · Se lee por la clave de la ficha.
  select count(*) into n from public.conta_crm_personas_correos(a) c
   where c.clave = 'u:c01a0000-0000-4000-8000-0000000000a7' and c.correo = 'otro.prueba@ejemplo.test' and not c.unido;
  if n <> 1 then raise exception 'PRUEBA CORREOS · 3: %', n; end if;
  -- 4 · No toca el correo principal de la ficha.
  if (select correo from public.conta_crm_persona where id = p) = 'otro.prueba@ejemplo.test' then raise exception 'PRUEBA CORREOS · 4'; end if;
end $$;

-- 5 · El correo de un usuario unido sale puesto.
reset role;
insert into public.conta_crm_usuario_unido (account_id, user_id, unido_a)
values ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a6', 'c01a0000-0000-4000-8000-0000000000a7');
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; n int;
begin
  select count(*) into n from public.conta_crm_personas_correos(a) c where c.clave = 'u:c01a0000-0000-4000-8000-0000000000a7' and c.unido;
  if n <> 1 then raise exception 'PRUEBA CORREOS · 5: %', n; end if;
end $$;

-- 6 · Quien no es administrador lo ve, pero no lo cambia; anon, nada.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a6', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid; n int;
begin
  select persona_id into p from public.conta_crm_persona_correo where account_id = a and correo = 'otro.prueba@ejemplo.test';
  if p is null then raise exception 'PRUEBA CORREOS · 6a: no lo ve'; end if;
  begin perform public.conta_crm_persona_correo_quitar(a, p, 'otro.prueba@ejemplo.test'); raise exception 'PRUEBA CORREOS · 6b: lo quita';
  exception when insufficient_privilege then null; end;
  begin insert into public.conta_crm_persona_correo (account_id, persona_id, correo) values (a, p, 'x@ejemplo.test'); raise exception 'PRUEBA CORREOS · 6c: escribe';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.conta_crm_personas_correos('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA CORREOS · 6d: anon';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 7 · El administrador lo quita.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; p uuid;
begin
  select persona_id into p from public.conta_crm_persona_correo where account_id = a and correo = 'otro.prueba@ejemplo.test';
  perform public.conta_crm_persona_correo_quitar(a, p, 'otro.prueba@ejemplo.test');
  if exists (select 1 from public.conta_crm_persona_correo where account_id = a) then raise exception 'PRUEBA CORREOS · 7'; end if;
end $$;
rollback;

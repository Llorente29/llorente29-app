-- supabase/staging/sql/20261222_ian5_caras_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de IAN5 (20261222T1230_ian5_caras), en una transacción con ROLLBACK y con datos inventados.
-- Cuenta A de la semilla C01 (administradora a1).
--   1 · Un administrador pone nombre y foto, y se leen. 2 · La foto quita el avatar. 3 · Lo que no vale, no entra. 4 · Todo vacío vuelve a la
--   de la casa. 5 · Quien no es administrador lo ve, pero no lo cambia; a mano no se escribe; y otro despacho, nada.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA IAN5: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_agente_caras(uuid)') is null then raise exception 'PRUEBA IAN5 · 0: falta la 1230 delante.'; end if;
end $$;
update public.user_active_account set account_id = 'c01a0000-0000-4000-8000-00000000000a' where user_id = 'c01a0000-0000-4000-8000-0000000000a1';
delete from public.conta_crm_agente_cara where account_id = 'c01a0000-0000-4000-8000-00000000000a';
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb;
begin
  j := public.conta_crm_agente_caras(a);
  if not (j ->> 'puede')::boolean or j -> 'caras' <> '[]' then raise exception 'PRUEBA IAN5 · 1: no empieza vacío: %', j; end if;
  perform public.conta_crm_agente_cara_poner(a, 'cobros', '  Lucía   Inventada ', 'Aquí estoy.', 'gil', null);
  j := public.conta_crm_agente_caras(a) -> 'caras' -> 0;
  if j ->> 'nombre' <> 'Lucía Inventada' or j ->> 'avatar' <> 'gil' then raise exception 'PRUEBA IAN5 · 1: no se guarda: %', j; end if;
  perform public.conta_crm_agente_cara_poner(a, 'cobros', 'Lucía', null, 'gil', 'data:image/jpeg;base64,AAAA');
  j := public.conta_crm_agente_caras(a) -> 'caras' -> 0;
  if j ->> 'foto' is null or j ->> 'avatar' is not null or j ->> 'frase' is not null then raise exception 'PRUEBA IAN5 · 2: la foto no manda: %', j; end if;
  begin perform public.conta_crm_agente_cara_poner(a, 'cobros', 'Lucía {{T1}}', null, null, null); raise exception 'PRUEBA IAN5 · 3: ¡un nombre con signos!'; exception when invalid_parameter_value then null; end;
  begin perform public.conta_crm_agente_cara_poner(a, 'cobros', null, null, null, 'https://ejemplo.invalid/x.jpg'); raise exception 'PRUEBA IAN5 · 3: ¡una foto de fuera!'; exception when check_violation then null; end;
  begin insert into public.conta_crm_agente_cara (account_id, agente, nombre) values (a, 'fiscal', 'X'); raise exception 'PRUEBA IAN5 · 5: ¡se escribe a mano!'; exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_agente_caras('c01a0000-0000-4000-8000-00000000000b'); raise exception 'PRUEBA IAN5 · 5: ¡lee otro despacho!'; exception when insufficient_privilege then null; end;
  perform public.conta_crm_agente_cara_poner(a, 'cobros', '', ' ', null, null);
  if public.conta_crm_agente_caras(a) -> 'caras' <> '[]' then raise exception 'PRUEBA IAN5 · 4: no vuelve a la de la casa.'; end if;
  perform public.conta_crm_agente_cara_poner(a, 'cobros', 'Lucía', null, null, null);
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
update public.user_profiles set role = 'manager' where user_id = 'c01a0000-0000-4000-8000-0000000000a1' and account_id = 'c01a0000-0000-4000-8000-00000000000a';
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb;
begin
  j := public.conta_crm_agente_caras(a);
  if (j ->> 'puede')::boolean or j -> 'caras' -> 0 ->> 'nombre' <> 'Lucía' then raise exception 'PRUEBA IAN5 · 5: quien no administra no lo ve bien: %', j; end if;
  begin perform public.conta_crm_agente_cara_poner(a, 'cobros', 'Otra', null, null, null); raise exception 'PRUEBA IAN5 · 5: ¡lo cambia sin ser administrador!'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin raise notice 'PRUEBA IAN5 EN VERDE'; end $$;
rollback;

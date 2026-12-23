-- supabase/staging/sql/20261222_cfg1_trabajos_de_agentes_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de CFG1 (20261222T1900_cfg1_trabajos_de_agentes), en una transacción con ROLLBACK.
-- Cuenta A de la semilla C01 (administradora a1).
--   1 · Nace todo en «pregunta» y un administrador lo cambia y lo devuelve. 2 · Lo que escribe a clientes no puede ir solo. 3 · El turno se da
--   una vez al día, por parte, y solo a lo que va solo. 4 · Quien no administra lo ve y puede hacer el turno, pero no lo cambia; otro despacho, nada.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CFG1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_agente_trabajos(uuid)') is null then raise exception 'PRUEBA CFG1 · 0: falta la 1900 delante.'; end if;
end $$;
update public.user_active_account set account_id = 'c01a0000-0000-4000-8000-00000000000a' where user_id = 'c01a0000-0000-4000-8000-0000000000a1';
delete from public.conta_crm_agente_trabajo where account_id = 'c01a0000-0000-4000-8000-00000000000a';
delete from public.conta_crm_agente_turno where account_id = 'c01a0000-0000-4000-8000-00000000000a';
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb;
begin
  j := public.conta_crm_agente_trabajos(a);
  if j <> '{"puede": true, "modos": {}}' then raise exception 'PRUEBA CFG1 · 1: no nace preguntando: %', j; end if;
  if public.conta_crm_agente_turno_pedir(a, 'tramites.repartir') then raise exception 'PRUEBA CFG1 · 3: ¡da turno a lo que pregunta!'; end if;
  perform public.conta_crm_agente_trabajo_poner(a, 'tramites.repartir', 'solo');
  perform public.conta_crm_agente_trabajo_poner(a, 'cobros.avisos', 'no');
  perform public.conta_crm_agente_trabajo_poner(a, 'cobros.personas', 'solo');
  perform public.conta_crm_agente_trabajo_poner(a, 'cobros.personas', 'pregunta');
  j := public.conta_crm_agente_trabajos(a) -> 'modos';
  if j <> '{"cobros.avisos": "no", "tramites.repartir": "solo"}' then raise exception 'PRUEBA CFG1 · 1: no se guarda: %', j; end if;
  begin perform public.conta_crm_agente_trabajo_poner(a, 'cobros.avisos', 'solo'); raise exception 'PRUEBA CFG1 · 2: ¡escribe a clientes sin preguntar!'; exception when invalid_parameter_value then null; end;
  begin perform public.conta_crm_agente_trabajo_poner(a, 'cobros.personas', 'siempre'); raise exception 'PRUEBA CFG1 · 2: ¡un modo inventado!'; exception when invalid_parameter_value then null; end;
  if not public.conta_crm_agente_turno_pedir(a, 'tramites.repartir') or public.conta_crm_agente_turno_pedir(a, 'tramites.repartir') then raise exception 'PRUEBA CFG1 · 3: el turno no es uno al día.'; end if;
  if not public.conta_crm_agente_turno_pedir(a, 'tramites.repartir', 'otra') then raise exception 'PRUEBA CFG1 · 3: cada parte lleva su turno.'; end if;
  if public.conta_crm_agente_turno_pedir(a, 'cobros.avisos') then raise exception 'PRUEBA CFG1 · 3: ¡da turno a lo apagado!'; end if;
  begin insert into public.conta_crm_agente_trabajo (account_id, trabajo, modo) values (a, 'fiscal.tarde', 'solo'); raise exception 'PRUEBA CFG1 · 4: ¡se escribe a mano!'; exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_agente_trabajos('c01a0000-0000-4000-8000-00000000000b'); raise exception 'PRUEBA CFG1 · 4: ¡lee otro despacho!'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
update public.user_profiles set role = 'manager' where user_id = 'c01a0000-0000-4000-8000-0000000000a1' and account_id = 'c01a0000-0000-4000-8000-00000000000a';
delete from public.conta_crm_agente_turno where account_id = 'c01a0000-0000-4000-8000-00000000000a';
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb;
begin
  j := public.conta_crm_agente_trabajos(a);
  if (j ->> 'puede')::boolean or j -> 'modos' ->> 'tramites.repartir' <> 'solo' then raise exception 'PRUEBA CFG1 · 4: quien no administra no lo ve bien: %', j; end if;
  if not public.conta_crm_agente_turno_pedir(a, 'tramites.repartir') then raise exception 'PRUEBA CFG1 · 4: quien no administra no puede hacer el turno.'; end if;
  begin perform public.conta_crm_agente_trabajo_poner(a, 'cobros.avisos', 'pregunta'); raise exception 'PRUEBA CFG1 · 4: ¡lo cambia sin ser administrador!'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin raise notice 'PRUEBA CFG1 EN VERDE'; end $$;
rollback;

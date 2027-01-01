-- supabase/staging/sql/20270101_lec4_cliente_con_empresa_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de LEC4 (20270101T1000_fw01mj_lec4_cliente_con_empresa), en ROLLBACK. Todo inventado.
-- Nombra lo que cambia: public._conta_msnotifica_cliente(uuid, text[]) y public.conta_cyn_correo_casar(uuid).
--   1 · Un cliente con su empresa en la cuenta se encuentra; el propio despacho, no. Sin saber cuál es el despacho, ninguna empresa.
--   2 · Las cartas sin cliente con NIF con ficha encuentran la suya; las demás, igual. No pisa la que ya tiene, no toca plazos ni avisa.
--   3 · Una persona no la llama. La vuelta atrás, limpia.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA LEC4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
delete from public.conta_cyn_notificacion where account_id = 'c01a0000-0000-4000-8000-00000000000a';
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_cli uuid; v_desp uuid; e_cli uuid; e_desp uuid; n1 uuid; n2 uuid; n3 uuid; v_antes bigint;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Inventado LEC4', 'X0000001R', 'manual') returning id into v_cli;
  insert into public.party (account_id, name, tax_id, source) values (a, 'Despacho Inventado LEC4', 'X0000002W', 'manual') returning id into v_desp;
  insert into public.conta_gestoria_cliente (account_id, party_id) values (a, v_cli), (a, v_desp);
  insert into public.company (account_id, legal_name, tax_id) values (a, 'Cliente Inventado LEC4', 'X0000001R') returning id into e_cli;
  insert into public.company (account_id, legal_name, tax_id) values (a, 'Despacho Inventado LEC4', 'X0000002W') returning id into e_desp;
  delete from public.conta_servicio where account_id = a and company_id in (e_cli, e_desp);

  update public.accounts set tax_advisor_since = null where id = a;
  if public._conta_msnotifica_cliente(a, array['X0000001R']) is not null then raise exception 'PRUEBA LEC4 · 1a: sin despacho, ninguna empresa de la cuenta'; end if;
  update public.accounts set tax_advisor_since = current_date, despacho_empresa_id = e_desp where id = a;
  if public._conta_msnotifica_cliente(a, array['0X0000001R', 'X0000002W']) is distinct from v_cli then raise exception 'PRUEBA LEC4 · 1b: el cliente con empresa'; end if;
  if public._conta_msnotifica_cliente(a, array['X0000002W']) is not null then raise exception 'PRUEBA LEC4 · 1c: el propio despacho'; end if;

  insert into public.conta_cyn_notificacion (account_id, organismo, via, tipo, asunto, puesta_at, abrir_hasta, origen, propuesta)
  values (a, 'Agencia Tributaria', 'otra', 'otra', 'Inventada 1', now(), now() + interval '10 days', 'correo', '{"nif": "X0000001R", "plazo": "10 días hábiles", "repasada": 2}') returning id into n1;
  insert into public.conta_cyn_notificacion (account_id, organismo, via, tipo, asunto, puesta_at, abrir_hasta, origen, propuesta)
  values (a, 'Agencia Tributaria', 'otra', 'otra', 'Inventada 2', now(), now() + interval '10 days', 'correo', '{"nif": "X0000009K", "repasada": 2}') returning id into n2;
  insert into public.conta_cyn_notificacion (account_id, party_id, organismo, via, tipo, asunto, puesta_at, abrir_hasta, origen, propuesta)
  values (a, v_desp, 'Agencia Tributaria', 'otra', 'otra', 'Inventada 3', now(), now() + interval '10 days', 'correo', '{"nif": "X0000001R"}') returning id into n3;
  select (select count(*) from public.conta_crm_aviso) + (select count(*) from public.conta_crm_correo_cola) + (select count(*) from public.conta_crm_tarea) into v_antes;
  if public.conta_cyn_correo_casar(a) <> 1 or public.conta_cyn_correo_casar(a) <> 0 then raise exception 'PRUEBA LEC4 · 2a: no casa una, una sola vez'; end if;
  if not exists (select 1 from public.conta_cyn_notificacion where id = n1 and party_id = v_cli and plazo_hasta is null and estado = 'sin_abrir' and propuesta ->> 'plazo' = '10 días hábiles' and not propuesta ? 'nif') then raise exception 'PRUEBA LEC4 · 2b'; end if;
  if (select party_id from public.conta_cyn_notificacion where id = n2) is not null or (select party_id from public.conta_cyn_notificacion where id = n3) <> v_desp then raise exception 'PRUEBA LEC4 · 2c: toca las que no son'; end if;
  if v_antes <> (select count(*) from public.conta_crm_aviso) + (select count(*) from public.conta_crm_correo_cola) + (select count(*) from public.conta_crm_tarea) then raise exception 'PRUEBA LEC4 · 2d: ha avisado o creado una tarea'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
do $$ begin
  begin perform public.conta_cyn_correo_casar('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA LEC4 · 3a'; exception when insufficient_privilege then null; end;
end $$;
reset role;

\i supabase/vuelta-atras/20270101T1000_fw01mj_lec4_cliente_con_empresa.down.sql
do $$ begin
  if to_regprocedure('public.conta_cyn_correo_casar(uuid)') is not null or pg_get_functiondef('public._conta_msnotifica_cliente(uuid,text[])'::regprocedure) ~ 'que_facturan' then raise exception 'PRUEBA LEC4 · 3b: quedan cosas tras la vuelta atrás'; end if;
end $$;
select 'PRUEBA LEC4: bien' resultado;
rollback;

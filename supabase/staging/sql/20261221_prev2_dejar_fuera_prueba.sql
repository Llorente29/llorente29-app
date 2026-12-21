-- supabase/staging/sql/20261221_prev2_dejar_fuera_prueba.sql
--
-- SOLO STAGING. Prueba de PREV2 (20261221T2000_p2f9ka_prev2_dejar_fuera). Todo en una transacción con ROLLBACK: staging no cambia.
-- Datos INVENTADOS (T11), en la gestoría de ejemplo del núcleo y como su usuario. Prueba, por su camino:
--   conta_recibo (disparador conta_recibo_fuera_mes) y conta_qbo_solo_como (al pedir, quita lo dejado fuera):
--   a. Dejar fuera a un cliente SIN recibo del mes: queda apuntado con su motivo; el recibo que se prepare después nace «este mes no».
--   b. Dejar fuera a un cliente CON recibo pendiente: el recibo pasa a «este mes no» (la CB2) y se apunta. Repetir no cambia nada.
--   c. Un recibo con número no se deja fuera (la CB2 lo rechaza) y no se apunta nada.
--   d. «preparar» (que vuelve a dejar el recibo pendiente) no lo saca de «este mes no».
--   e. Volver a incluir: el recibo vuelve a pendiente y el cliente deja de estar fuera.
--   f. La vuelta sola de QBO, al pedir, quita la factura de un cliente dejado fuera con su porqué (y (solo con una factura de prueba)).
--   g. Quien no es de la cuenta y anon no pueden.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA PREV2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_previsto_dejar_fuera(uuid,text,uuid,text)') is null or to_regclass('public.conta_cobro_fuera_mes') is null then
    raise exception 'PRUEBA PREV2 · 0: falta la 20261221T2000 delante.';
  end if;
  if strpos(pg_get_functiondef('public.conta_qbo_solo_como(uuid,text,jsonb)'::regprocedure), 'PREV2') = 0 then raise exception 'PRUEBA PREV2 · 0: conta_qbo_solo_como no es la nueva.'; end if;
end $$;
set local statement_timeout = '60s';

do $$
declare
  a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; u constant uuid := 'c0e20000-0000-4000-8000-0000000000e1';
  e constant uuid := 'c0e2a3a3-0000-4000-8000-0000000000f1';
  p1 uuid; p2 uuid; p3 uuid;
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active) values (e, a, 'EMISORA DE PRUEBA PREV2', '00000000P', 'nif_es', 'self_employed', true);
  insert into public.party (account_id, name, tax_id) values (a, 'Uno Inventado SL', 'B00000071') returning id into p1;
  insert into public.party (account_id, name, tax_id) values (a, 'Dos Inventado SL', 'B00000072') returning id into p2;
  insert into public.party (account_id, name, tax_id) values (a, 'Tres Inventado SL', 'B00000073') returning id into p3;
  insert into public.conta_cobro_cliente (account_id, company_id, party_id, forma_cobro, codigo_cliente) values (a, e, p1, 'gocardless', 7001), (a, e, p2, 'gocardless', 7002), (a, e, p3, 'gocardless', 7003);
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, cobrar_cent, decision)
    values (a, e, p1, '2027-01', 'recibo:' || e || ':' || p1 || ':2027-01', '[]', 10600, 10600, 'pendiente');
  -- p3: recibo con número (nota emitida).
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, cobrar_cent, decision, numero, emitida_at)
    values (a, e, p3, '2027-01', 'recibo:' || e || ':' || p3 || ':2027-01', '[]', 5000, 5000, 'aprobado', 'NC-2027-99001', now());
  insert into public.conta_qbo_solo (company_id, account_id, emitir, enviar, actuar_como) values (e, a, true, false, u);
  create temporary table prev2_ids as select e emp, p1, p2, p3;
  grant select on prev2_ids to authenticated, service_role;
end $$;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

do $$
declare i prev2_ids; j jsonb; n int; d text; ok boolean;
begin
  select * into i from prev2_ids;
  -- a · Sin recibo.
  j := public.conta_previsto_dejar_fuera(i.emp, '2027-01', i.p2, 'Prueba: pidió pausa');
  if j->>'frase' not like 'Dos Inventado SL se queda fuera de 2027-01: Prueba: pidió pausa.%' or (j->>'recibo')::boolean then raise exception 'PRUEBA PREV2 · a1: %', j; end if;
  if not exists (select 1 from public.conta_cobro_fuera_mes where party_id = i.p2 and mes = '2027-01' and vuelto_at is null and motivo = 'Prueba: pidió pausa') then raise exception 'PRUEBA PREV2 · a2: no se apunta.'; end if;
  -- (el recibo que se prepare después nace «este mes no»; se inserta como lo haría «preparar»)
  reset role; perform set_config('request.jwt.claims', '{"role":"service_role"}', true); perform set_config('request.jwt.claim.role', 'service_role', true);
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, cobrar_cent, decision)
    values ('c0e20000-0000-4000-8000-0000000000e0', i.emp, i.p2, '2027-01', 'recibo:' || i.emp || ':' || i.p2 || ':2027-01', '[]', 7000, 7000, 'pendiente');
  select decision into d from public.conta_recibo where party_id = i.p2 and mes = '2027-01';
  if d <> 'este_mes_no' then raise exception 'PRUEBA PREV2 · a3: el recibo nuevo nace «%».', d; end if;
  raise notice 'PREV2 · a · sin recibo: apuntado y el recibo que llega nace «este mes no» ✓';

  -- b · Con recibo pendiente.
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true); perform set_config('request.jwt.claim.role', 'authenticated', true); set local role authenticated;
  j := public.conta_previsto_dejar_fuera(i.emp, '2027-01', i.p1, 'Prueba: duda de cobro');
  if not (j->>'recibo')::boolean then raise exception 'PRUEBA PREV2 · b1: %', j; end if;
  select decision into d from public.conta_recibo where party_id = i.p1 and mes = '2027-01';
  if d <> 'este_mes_no' then raise exception 'PRUEBA PREV2 · b2: el recibo está «%».', d; end if;
  j := public.conta_previsto_dejar_fuera(i.emp, '2027-01', i.p1, 'Prueba: otra vez');
  if j->>'frase' not like '%ya estaba fuera%' then raise exception 'PRUEBA PREV2 · b3: %', j; end if;
  select count(*) into n from public.conta_cobro_fuera_mes where party_id = i.p1 and mes = '2027-01';
  if n <> 1 then raise exception 'PRUEBA PREV2 · b4: % filas.', n; end if;
  raise notice 'PREV2 · b · con recibo: «este mes no» y repetir no cambia nada ✓';

  -- c · Recibo con número.
  begin perform public.conta_previsto_dejar_fuera(i.emp, '2027-01', i.p3, 'Prueba: ya numerada'); ok := false; exception when sqlstate '23514' then ok := true; end;
  if not ok then raise exception 'PRUEBA PREV2 · c1: deja fuera una nota con número.'; end if;
  if exists (select 1 from public.conta_cobro_fuera_mes where party_id = i.p3) then raise exception 'PRUEBA PREV2 · c2: se ha apuntado.'; end if;
  raise notice 'PREV2 · c · una nota con número no se deja fuera ✓';

  -- d · «preparar» (vuelve a dejar pendiente) no lo saca de «este mes no».
  reset role; perform set_config('request.jwt.claims', '{"role":"service_role"}', true); perform set_config('request.jwt.claim.role', 'service_role', true);
  update public.conta_recibo set decision = 'pendiente' where party_id = i.p1 and mes = '2027-01';
  select decision into d from public.conta_recibo where party_id = i.p1 and mes = '2027-01';
  if d <> 'este_mes_no' then raise exception 'PRUEBA PREV2 · d: «preparar» lo saca de «este mes no» (%).', d; end if;
  raise notice 'PREV2 · d · volver a preparar lo mantiene fuera ✓';

  -- f · La vuelta sola: quita la factura de p1 (código 7001).
  reset role; perform set_config('request.jwt.claims', '{"role":"service_role"}', true); perform set_config('request.jwt.claim.role', 'service_role', true); set local role service_role;
  j := public.conta_qbo_solo_como(i.emp, 'pedir', jsonb_build_object('mes', '2027-01', 'fuera', '[]'::jsonb, 'facturas', jsonb_build_array(
    jsonb_build_object('cliente', 7001, 'total_cent', 10600, 'cobros', jsonb_build_array('mov:prev2-a')))));
  if j->>'pedido' <> 'false' or jsonb_array_length(j->'quitadas') <> 1 or j->'quitadas'->0->>'porque' not like 'Dejado fuera este mes por %: Prueba: duda de cobro.' then raise exception 'PRUEBA PREV2 · f1: %', j; end if;
  raise notice 'PREV2 · f · la vuelta sola quita lo dejado fuera, con su porqué ✓';
  reset role;

  -- e · Volver a incluir.
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true); perform set_config('request.jwt.claim.role', 'authenticated', true); set local role authenticated;
  j := public.conta_previsto_volver_incluir(i.emp, '2027-01', i.p1);
  if not (j->>'recibo')::boolean then raise exception 'PRUEBA PREV2 · e1: %', j; end if;
  select decision into d from public.conta_recibo where party_id = i.p1 and mes = '2027-01';
  if d <> 'pendiente' then raise exception 'PRUEBA PREV2 · e2: el recibo está «%».', d; end if;
  if exists (select 1 from public.conta_cobro_fuera_mes where party_id = i.p1 and vuelto_at is null) then raise exception 'PRUEBA PREV2 · e3: sigue fuera.'; end if;
  begin perform public.conta_previsto_volver_incluir(i.emp, '2027-01', i.p1); ok := false; exception when sqlstate '23514' then ok := true; end;
  if not ok then raise exception 'PRUEBA PREV2 · e4: vuelve a incluir a quien no estaba fuera.'; end if;
  raise notice 'PREV2 · e · volver a incluir ✓';
  reset role;
end $$;

-- g · Quien no es de la cuenta y anon.
select set_config('request.jwt.claims', '{}', true), set_config('request.jwt.claim.role', '', true);
set local role authenticated;
do $$
declare i prev2_ids; ok boolean;
begin
  select * into i from prev2_ids;
  begin perform public.conta_previsto_dejar_fuera(i.emp, '2027-01', i.p3, 'Prueba: sin sesión'); ok := false; exception when sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA PREV2 · g1: deja fuera alguien que no es de la cuenta.'; end if;
  begin perform public.conta_previsto_volver_incluir(i.emp, '2027-01', i.p3); ok := false; exception when sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA PREV2 · g2: vuelve a incluir alguien que no es de la cuenta.'; end if;
  if has_function_privilege('anon', 'public.conta_previsto_dejar_fuera(uuid, text, uuid, text)', 'execute') then raise exception 'PRUEBA PREV2 · g3: anon la ejecuta.'; end if;
  if has_function_privilege('anon', 'public.conta_previsto_volver_incluir(uuid, text, uuid)', 'execute') then raise exception 'PRUEBA PREV2 · g4: anon la ejecuta.'; end if;
  raise notice 'PRUEBA PREV2: en verde (a–g).';
end $$;
reset role;
rollback;

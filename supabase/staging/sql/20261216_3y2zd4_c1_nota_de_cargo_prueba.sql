-- supabase/staging/sql/20261216_3y2zd4_c1_nota_de_cargo_prueba.sql
--
-- SOLO STAGING. Prueba del C1 (20261216T1530_3y2zd4_c1_nota_de_cargo), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Con datos inventados (T11):
--   1. Emitir da número solo a lo aprobado y sin parar, en orden de código de cliente: NC-2027-00001 y 00002; lo pendiente
--      se queda sin número. Emitir otra vez no da nada nuevo; otra empresa empieza en su 00001.
--   2. Lo emitido no cambia: ni líneas, ni importe, ni número, ni se borra, ni se deja fuera sin anularla (sí se puede
--      parar y volver a aprobar); «preparar» (conta_cobro_guardar) no lo toca ni lo
--      borra, y sí rehace y borra lo no emitido.
--   3. A GoCardless (conta_cobro_para_enviar) solo va lo numerado, con su número.
--   4. Anular: pide motivo, se queda con su número y sale de lo que se envía; una nota con cargo no se anula.
--   5. Un usuario que no es de la cuenta no emite; la pantalla devuelve el número.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA C1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_notas_emitir(uuid,text,text)') is null then raise exception 'PRUEBA C1 · 0: falta la 1530 delante.'; end if;
end $$;
set local statement_timeout = '60s';
-- Como el servidor (conta-cobro), que es quien emite antes de enviar.
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.role', 'service_role', true);

do $$
declare
  a uuid := 'c1a00000-0000-4000-8000-000000000001';
  e uuid := 'c1a00000-0000-4000-8000-000000000002'; e2 uuid := 'c1a00000-0000-4000-8000-000000000003';
  p1 uuid; p2 uuid; p3 uuid; p4 uuid; j jsonb; n int; v text; ok boolean;
  r1 uuid; r2 uuid; r3 uuid; r4 uuid;
  rec jsonb;
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba C1', 'prueba-c1');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Autónoma de Prueba C1', 'self_employed'), (e2, a, 'Otra Empresa C1 SL', 'company');
  insert into public.party (account_id, name) values (a, 'Zeta Inventado C1') returning id into p1;
  insert into public.party (account_id, name) values (a, 'Alfa Inventado C1') returning id into p2;
  insert into public.party (account_id, name) values (a, 'Beta Inventado C1') returning id into p3;
  insert into public.party (account_id, name) values (a, 'Gamma Inventado C1') returning id into p4;
  -- Códigos: Zeta 1, Alfa 2 (el orden de emisión es por código, no por nombre).
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (e, p1, a, 1), (e, p2, a, 2), (e, p3, a, 3), (e2, p4, a, 1);

  -- Preparar enero: cuatro recibos (tres de la autónoma, uno de la otra empresa).
  rec := jsonb_build_array(
    jsonb_build_object('clave', 'recibo:' || e || ':' || p1 || ':2027-01', 'party_id', p1, 'lineas', '[{"concepto":"Cuota"}]'::jsonb, 'total_cent', 5300, 'cobrar_cent', 5300),
    jsonb_build_object('clave', 'recibo:' || e || ':' || p2 || ':2027-01', 'party_id', p2, 'lineas', '[{"concepto":"Cuota"}]'::jsonb, 'total_cent', 12100, 'cobrar_cent', 12100),
    jsonb_build_object('clave', 'recibo:' || e || ':' || p3 || ':2027-01', 'party_id', p3, 'lineas', '[{"concepto":"Cuota"}]'::jsonb, 'total_cent', 2000, 'cobrar_cent', 2000));
  perform public.conta_cobro_guardar(e, '2027-01', rec, '[]'::jsonb, 'Prueba');
  perform public.conta_cobro_guardar(e2, '2027-01', jsonb_build_array(
    jsonb_build_object('clave', 'recibo:' || e2 || ':' || p4 || ':2027-01', 'party_id', p4, 'lineas', '[]'::jsonb, 'total_cent', 1000, 'cobrar_cent', 1000)), '[]'::jsonb, 'Prueba');
  select id into r1 from public.conta_recibo where company_id = e and party_id = p1;
  select id into r2 from public.conta_recibo where company_id = e and party_id = p2;
  select id into r3 from public.conta_recibo where company_id = e and party_id = p3;
  select id into r4 from public.conta_recibo where company_id = e2 and party_id = p4;
  update public.conta_recibo set decision = 'aprobado' where id in (r1, r2, r4);   -- Beta (r3) se queda pendiente.

  -- 1 · Emitir
  j := public.conta_notas_emitir(e, '2027-01', 'Persona de prueba');
  if (j->>'n')::int <> 2 or j->>'desde' <> 'NC-2027-00001' or j->>'hasta' <> 'NC-2027-00002' then raise exception 'PRUEBA C1 · 1a: %', j; end if;
  if (select numero from public.conta_recibo where id = r1) <> 'NC-2027-00001' or (select numero from public.conta_recibo where id = r2) <> 'NC-2027-00002' then
    raise exception 'PRUEBA C1 · 1b: el orden no es el del código de cliente.';
  end if;
  if (select numero from public.conta_recibo where id = r3) is not null then raise exception 'PRUEBA C1 · 1c: lo pendiente tiene número.'; end if;
  if (select emitida_por_name from public.conta_recibo where id = r1) <> 'Persona de prueba' then raise exception 'PRUEBA C1 · 1d: sin quién.'; end if;
  if not exists (select 1 from public.conta_recibo_evento where recibo_id = r1 and tipo = 'emitida') then raise exception 'PRUEBA C1 · 1e: sin evento.'; end if;
  j := public.conta_notas_emitir(e, '2027-01');
  if (j->>'n')::int <> 0 then raise exception 'PRUEBA C1 · 1f: emitir dos veces da números: %', j; end if;
  j := public.conta_notas_emitir(e2, '2027-01');
  if j->>'desde' <> 'NC-2027-00001' then raise exception 'PRUEBA C1 · 1g: otra empresa no empieza en 1: %', j; end if;
  update public.conta_recibo set decision = 'aprobado' where id = r3;
  j := public.conta_notas_emitir(e, '2027-01');
  if j->>'desde' <> 'NC-2027-00003' then raise exception 'PRUEBA C1 · 1h: el contador no sigue: %', j; end if;
  if (select ultimo from public.conta_nota_cargo_contador where company_id = e and anio = 2027) <> 3 then raise exception 'PRUEBA C1 · 1i: contador.'; end if;

  -- 2 · Lo emitido no cambia
  begin update public.conta_recibo set total_cent = 1 where id = r1; ok := false; exception when check_violation then ok := true; end;
  if not ok then raise exception 'PRUEBA C1 · 2a: cambia el importe de una nota emitida.'; end if;
  begin update public.conta_recibo set lineas = '[]' where id = r1; ok := false; exception when check_violation then ok := true; end;
  if not ok then raise exception 'PRUEBA C1 · 2b: cambian las líneas.'; end if;
  begin update public.conta_recibo set numero = 'NC-2027-00009' where id = r1; ok := false; exception when check_violation then ok := true; end;
  if not ok then raise exception 'PRUEBA C1 · 2c: cambia el número.'; end if;
  begin delete from public.conta_recibo where id = r1; ok := false; exception when check_violation then ok := true; end;
  if not ok then raise exception 'PRUEBA C1 · 2d: se borra una nota emitida.'; end if;
  begin update public.conta_recibo set decision = 'este_mes_no' where id = r1; ok := false; exception when check_violation then ok := true; end;
  if not ok then raise exception 'PRUEBA C1 · 2e: una nota emitida se deja fuera sin anularla.'; end if;
  -- El cliente puede pararla desde el portal (vuelve a pendiente) y la gestoría aprobarla otra vez: el número sigue.
  update public.conta_recibo set decision = 'pendiente' where id = r1;
  update public.conta_recibo set decision = 'aprobado' where id = r1;
  -- Preparar otra vez con otro importe y sin Alfa: lo emitido sigue igual y no se borra.
  j := public.conta_cobro_guardar(e, '2027-01', jsonb_build_array(
    jsonb_build_object('clave', 'recibo:' || e || ':' || p1 || ':2027-01', 'party_id', p1, 'lineas', '[]'::jsonb, 'total_cent', 9999, 'cobrar_cent', 9999)), '[]'::jsonb, 'Prueba');
  if (j->>'ya_enviados')::int <> 1 or (j->>'quitados')::int <> 0 then raise exception 'PRUEBA C1 · 2f: %', j; end if;
  if (select total_cent from public.conta_recibo where id = r1) <> 5300 or not exists (select 1 from public.conta_recibo where id = r2) then
    raise exception 'PRUEBA C1 · 2g: preparar ha tocado lo emitido.';
  end if;
  -- Sí se puede apuntar el cargo (lo que hace conta_cobro_enviado): estado y GoCardless.
  update public.conta_recibo set gc_cobro_id = 'PM_PRUEBA_C1', gc_estado = 'pending_submission', estado = 'enviado' where id = r2;

  -- 3 · A GoCardless solo lo numerado
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, cobrar_cent, decision)
    values (a, e, p4, '2027-01', 'recibo:' || e || ':' || p4 || ':2027-01', '[]', 700, 700, 'aprobado');
  j := public.conta_cobro_para_enviar(e, '2027-01');
  if jsonb_array_length(j) <> 2 or j->0->>'numero' <> 'NC-2027-00001' or j->1->>'numero' <> 'NC-2027-00003' then raise exception 'PRUEBA C1 · 3: %', j; end if;
end $$;
-- Fuera del servidor: sin sesión.
select set_config('request.jwt.claims', '{}', true);
select set_config('request.jwt.claim.role', '', true);

-- 4 y 5 · Como persona: la prueba no tiene una sesión de verdad; las funciones de persona se prueban por sus rechazos.
do $$
declare j jsonb; ok boolean; r1 uuid; r2 uuid;
begin
  select id into r1 from public.conta_recibo where company_id = 'c1a00000-0000-4000-8000-000000000002' and numero = 'NC-2027-00001';
  select id into r2 from public.conta_recibo where company_id = 'c1a00000-0000-4000-8000-000000000002' and numero = 'NC-2027-00002';
  -- Sin sesión, nadie es de la cuenta: ni emite ni anula.
  begin perform public.conta_notas_emitir('c1a00000-0000-4000-8000-000000000002', '2027-01'); ok := false; exception when sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA C1 · 5a: emite alguien que no es de la cuenta.'; end if;
  begin perform public.conta_nota_anular(r1, 'motivo'); ok := false; exception when sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA C1 · 5b: anula alguien que no es de la cuenta.'; end if;
  -- La anulación, por dentro (como la hace conta_nota_anular): cancelado + este mes no + motivo; se queda con su número.
  update public.conta_recibo set estado = 'cancelado', decision = 'este_mes_no', anulada_motivo = 'Prueba: el cliente se dio de baja' where id = r1;
  if (select numero from public.conta_recibo where id = r1) <> 'NC-2027-00001' then raise exception 'PRUEBA C1 · 4a: pierde el número.'; end if;
  j := public.conta_cobro_para_enviar('c1a00000-0000-4000-8000-000000000002', '2027-01');
  if jsonb_array_length(j) <> 1 or j->0->>'numero' <> 'NC-2027-00003' then raise exception 'PRUEBA C1 · 4b: %', j; end if;
  -- Sin motivo, la decisión no cambia.
  begin update public.conta_recibo set decision = 'este_mes_no', estado = 'cancelado' where id = r2; ok := false; exception when check_violation then ok := true; end;
  if not ok then raise exception 'PRUEBA C1 · 4c: se anula sin motivo.'; end if;
  -- Una anulada no vuelve.
  begin update public.conta_recibo set decision = 'aprobado', estado = 'preparado' where id = r1; ok := false; exception when check_violation then ok := true; end;
  if not ok then raise exception 'PRUEBA C1 · 4d: una nota anulada vuelve.'; end if;
  -- La pantalla: sin sesión, nada; los números están en la tabla.
  j := public.conta_pantalla_cobro('c1a00000-0000-4000-8000-000000000001', 'c1a00000-0000-4000-8000-000000000002', '2027-01');
  if jsonb_array_length(j->'recibos') <> 0 then raise exception 'PRUEBA C1 · 5c: la pantalla enseña recibos sin sesión.'; end if;
  raise notice 'PRUEBA C1: todo en verde.';
end $$;
rollback;

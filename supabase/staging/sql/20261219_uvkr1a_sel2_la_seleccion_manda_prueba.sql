-- supabase/staging/sql/20261219_uvkr1a_sel2_la_seleccion_manda_prueba.sql
--
-- SOLO STAGING. Prueba de SEL2 (20261219T2200_uvkr1a_sel2_la_seleccion_manda), con CB1 (1130) y CB2 (1330) puestas delante.
-- Todo en una transacción con ROLLBACK: staging no cambia. Datos INVENTADOS (T11). Autónoma emisora con cinco fichas en enero de 2027,
-- todas con su recibo aprobado; la D sin correo de facturas (frena según CB1).
-- Se comprueba: marcar 3 de 5 y emitir → 3 números y las otras 2 sin número; un total que no cuadra no numera nada; una lista con una nota
-- ya numerada, o con la que frena, no numera nada y dice quiénes; sin lista, como siempre; el candado del cargo: sin aviso no sale, con aviso
-- por otro importe no sale, con el aviso y el importe de GoCardless distinto no sale, y con todo igual sale.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA SEL2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_cobro_comprobar_filas(uuid,text,uuid)') is null then raise exception 'PRUEBA SEL2 · 0: falta la 1130 (CB1) delante.'; end if;
  if to_regprocedure('public.conta_notas_emitir(uuid,text,text,uuid[],bigint)') is null then raise exception 'PRUEBA SEL2 · 0: falta la 2200 delante.'; end if;
  if to_regprocedure('public.conta_notas_emitir(uuid,text,text)') is not null then raise exception 'PRUEBA SEL2 · 0: queda la sobrecarga de tres parámetros.'; end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.role', 'service_role', true);

do $$
declare
  a uuid := 'a5e20000-0000-4000-8000-000000000001';
  e uuid := 'a5e20000-0000-4000-8000-000000000002';
  v_ret uuid; v_srv uuid; p uuid; k text; n int; correo text; j jsonb; c jsonb; rid uuid;
  ps uuid[] := '{}'; rs uuid[] := '{}'; nombres text[] := array['Alfa', 'Beta', 'Gamma', 'Delta', 'Epsilon'];
  imp int[] := array[12100, 6050, 3025, 24200, 9999];
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba SEL2', 'prueba-sel2');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Autónoma de Prueba SEL2', 'self_employed');
  select id into v_ret from public.withholding_rate where code = 'profesional' and is_system limit 1;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, e, 'sel2', 'Gestión inventada', 'fijo_mes') returning id into v_srv;
  for n in 1..5 loop
    k := 'CUSEL2' || n;
    insert into public.party (account_id, name, tax_id) values (a, nombres[n] || ' Inventada SL', 'B0000002' || n) returning id into p;
    ps := ps || p;
    correo := case when n = 4 then null else lower(nombres[n]) || '@ejemplo.invalid' end;
    insert into public.customer_fiscal (party_id, account_id, entity_kind, email, fiscal_street, fiscal_postal_code, fiscal_city, withholding_rate_id)
      values (p, a, 'company', correo, 'Calle Inventada ' || n, '28001', 'Madrid', v_ret);
    insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo, party_id) values (e, k, a, 'Pagador ' || k, coalesce(correo, 'x@ejemplo.invalid'), p);
    insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado) values (e, k, a, p, 'correo', 'atado');
    insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, creado, cuenta_final) values (e, 'MD' || k, a, k, 'active', now(), '1234');
    insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, estado, al_mes, proximo_cobro_importe, proximo_cobro_fecha)
      values (e, 'SB' || k, a, k, 'MD' || k, 'Cuota', imp[n] / 100.0, 'active', imp[n] / 100.0, imp[n] / 100.0, date '2027-01-04');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id) values (e, p, a, k) on conflict (company_id, party_id) do update set gc_cliente_id = excluded.gc_cliente_id;
    insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id) values (a, e, p, v_srv, 'gocardless', date '2026-01-01', imp[n] / 100.0, 'SB' || k);
    insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, cobrar_cent, decision)
      values (a, e, p, '2027-01', 'recibo:' || e || ':' || p || ':2027-01', '[]', imp[n], imp[n], 'aprobado') returning id into rid;
    rs := rs || rid;
  end loop;

  -- 0 · La D frena (sin correo); las otras cuatro, no.
  j := public.conta_cobro_comprobar(e, '2027-01');
  if (j->>'frenan')::int <> 1 then raise exception 'PRUEBA SEL2 · 0: números: %', j - 'filas'; end if;

  -- 1 · Marcar 3 de 5 (A, C, E) con su total: salen 3 números, B y D sin número.
  j := public.conta_notas_emitir(e, '2027-01', 'Persona de prueba', array[rs[1], rs[3], rs[5]], 12100 + 3025 + 9999);
  if (j->>'n')::int <> 3 or (j->>'cent')::bigint <> 25124 or (j->>'ok')::boolean is not true then raise exception 'PRUEBA SEL2 · 1a: %', j; end if;
  if (select count(*) from public.conta_recibo where company_id = e and numero is not null) <> 3 then raise exception 'PRUEBA SEL2 · 1b: no son 3 números.'; end if;
  if (select numero from public.conta_recibo where id = rs[2]) is not null or (select numero from public.conta_recibo where id = rs[4]) is not null then raise exception 'PRUEBA SEL2 · 1c: un desmarcado tiene número.'; end if;

  -- 2 · Un total que no cuadra no numera nada (B está aprobado y sin número: se queda igual).
  j := public.conta_notas_emitir(e, '2027-01', 'Persona de prueba', array[rs[2]], 6049);
  if (j->>'n')::int <> 0 or (j->>'ok')::boolean is not false or j->>'frase' not like '%habías confirmado%' then raise exception 'PRUEBA SEL2 · 2a: %', j; end if;
  if (select numero from public.conta_recibo where id = rs[2]) is not null then raise exception 'PRUEBA SEL2 · 2b: numeró con un total que no cuadra.'; end if;

  -- 3 · Una lista con una nota ya numerada (A) y B bien: no numera ni B, y dice quién.
  j := public.conta_notas_emitir(e, '2027-01', 'Persona de prueba', array[rs[1], rs[2]], 12100 + 6050);
  if (j->>'n')::int <> 0 or j->>'frase' not like '%Alfa Inventada SL (ya tiene la nota NC-2027-%' then raise exception 'PRUEBA SEL2 · 3a: %', j; end if;
  if (select numero from public.conta_recibo where id = rs[2]) is not null then raise exception 'PRUEBA SEL2 · 3b: numeró B.'; end if;

  -- 4 · La D (frena): marcada, no se numera y se dice; ni B, que iba con ella.
  j := public.conta_notas_emitir(e, '2027-01', 'Persona de prueba', array[rs[2], rs[4]], 6050 + 24200);
  if (j->>'n')::int <> 0 or j->>'frase' not like '%Delta Inventada SL (su ficha frena%' then raise exception 'PRUEBA SEL2 · 4: %', j; end if;
  -- 4b · Lista vacía y lista sin total: nada.
  j := public.conta_notas_emitir(e, '2027-01', 'Persona de prueba', '{}', 0);
  if (j->>'n')::int <> 0 or j->>'frase' not like 'No se ha emitido nada%' then raise exception 'PRUEBA SEL2 · 4b: %', j; end if;
  begin perform public.conta_notas_emitir(e, '2027-01', 'Persona de prueba', array[rs[2]], null); raise exception 'PRUEBA SEL2 · 4c: aceptó una lista sin total.';
  exception when sqlstate '22023' then null; end;

  -- 5 · Sin lista, como siempre: numera B (aprobado y sin freno) y deja la D.
  j := public.conta_notas_emitir(e, '2027-01', 'Persona de prueba');
  if (j->>'n')::int <> 1 or (j->>'frenadas')::int <> 1 then raise exception 'PRUEBA SEL2 · 5: %', j; end if;

  -- 6 · El candado del cargo. A, B, C y E tienen nota. Sin aviso, ninguna sale.
  c := public.conta_cobro_candado(e, '2027-01');
  if jsonb_array_length(c) <> 4 or exists (select 1 from jsonb_array_elements(c) x where (x->>'ok')::boolean) then raise exception 'PRUEBA SEL2 · 6a: %', c; end if;
  if not exists (select 1 from jsonb_array_elements(c) x where x->>'motivo' like '%no tiene su aviso%') then raise exception 'PRUEBA SEL2 · 6b: %', c; end if;
  -- 6c · Aviso por otro importe (A: se avisó 121,00 y se cobra 121,00; B se avisó por 60,00 y se cobra 60,50), C sin importe guardado, E bien.
  perform public._conta_cobro_evento(rs[1], 'aviso_cargo', 'Aviso de prueba', jsonb_build_object('total_cent', 12100), 'Persona de prueba');
  perform public._conta_cobro_evento(rs[2], 'aviso_cargo', 'Aviso de prueba', jsonb_build_object('total_cent', 6000), 'Persona de prueba');
  perform public._conta_cobro_evento(rs[3], 'aviso_cargo', 'Aviso de prueba', null, 'Persona de prueba');
  perform public._conta_cobro_evento(rs[5], 'aviso_cargo', 'Aviso de prueba', jsonb_build_object('total_cent', 9999), 'Persona de prueba');
  c := public.conta_cobro_candado(e, '2027-01');
  if not (select (x->>'ok')::boolean from jsonb_array_elements(c) x where x->>'recibo_id' = rs[1]::text) then raise exception 'PRUEBA SEL2 · 6c: A no sale: %', c; end if;
  if (select (x->>'ok')::boolean from jsonb_array_elements(c) x where x->>'recibo_id' = rs[2]::text) or (select x->>'motivo' from jsonb_array_elements(c) x where x->>'recibo_id' = rs[2]::text) not like '%se avisó por 60,00%' then raise exception 'PRUEBA SEL2 · 6d: B sale con otro importe: %', c; end if;
  if (select (x->>'ok')::boolean from jsonb_array_elements(c) x where x->>'recibo_id' = rs[3]::text) then raise exception 'PRUEBA SEL2 · 6e: C sale sin importe avisado: %', c; end if;
  -- 6f · GoCardless dice otra cifra para E (la suscripción viva): ya no sale, aunque se avisara bien.
  update public.conta_gc_suscripcion set proximo_cobro_importe = 100.00 where gc_id = 'SBCUSEL25';
  c := public.conta_cobro_candado(e, '2027-01');
  if (select (x->>'ok')::boolean from jsonb_array_elements(c) x where x->>'recibo_id' = rs[5]::text) or (select x->>'motivo' from jsonb_array_elements(c) x where x->>'recibo_id' = rs[5]::text) not like '%GoCardless tiene 100,00%' then raise exception 'PRUEBA SEL2 · 6f: %', c; end if;
  -- 6g · Pausada la suscripción (C4), manda lo avisado: E vuelve a salir.
  update public.conta_gc_suscripcion set estado = 'paused' where gc_id = 'SBCUSEL25';
  c := public.conta_cobro_candado(e, '2027-01');
  if not (select (x->>'ok')::boolean from jsonb_array_elements(c) x where x->>'recibo_id' = rs[5]::text) then raise exception 'PRUEBA SEL2 · 6g: %', c; end if;
  -- 6g2 · La fecha: E se avisó con cargo el 04/01 y la fecha de la nota pasa a ser otra: no sale.
  delete from public.conta_recibo_evento where recibo_id = rs[5] and tipo = 'aviso_cargo';  -- en la prueba todo es del mismo instante: se deja un solo aviso
  perform public._conta_cobro_evento(rs[5], 'aviso_cargo', 'Aviso de prueba', jsonb_build_object('total_cent', 9999, 'cargo_el', '2027-01-04'), 'Persona de prueba');
  update public.conta_recibo set cargo_el = date '2027-01-11' where id = rs[5];
  c := public.conta_cobro_candado(e, '2027-01');
  if (select (x->>'ok')::boolean from jsonb_array_elements(c) x where x->>'recibo_id' = rs[5]::text) then raise exception 'PRUEBA SEL2 · 6g2: sale con otra fecha: %', c; end if;
  update public.conta_recibo set cargo_el = date '2027-01-04' where id = rs[5];
  c := public.conta_cobro_candado(e, '2027-01');
  if not (select (x->>'ok')::boolean from jsonb_array_elements(c) x where x->>'recibo_id' = rs[5]::text) then raise exception 'PRUEBA SEL2 · 6g3: no sale con su fecha: %', c; end if;
  -- 6h · Una nota anulada no entra en el candado.
  update public.conta_recibo set estado = 'cancelado', anulada_motivo = 'Prueba' where id = rs[3];
  c := public.conta_cobro_candado(e, '2027-01');
  if jsonb_array_length(c) <> 3 then raise exception 'PRUEBA SEL2 · 6h: %', c; end if;
end $$;

-- 7 · Quién ejecuta: sin sesión, nadie es de la cuenta; el candado solo lo lee el servidor.
select set_config('request.jwt.claims', '{}', true);
select set_config('request.jwt.claim.role', '', true);
do $$
declare ok boolean;
begin
  begin perform public.conta_notas_emitir('a5e20000-0000-4000-8000-000000000002', '2027-01', null, array[gen_random_uuid()], 1); ok := false; exception when sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA SEL2 · 7a: emite alguien que no es de la cuenta.'; end if;
  begin perform public.conta_cobro_candado('a5e20000-0000-4000-8000-000000000002', '2027-01'); ok := false; exception when sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'PRUEBA SEL2 · 7b: lee el candado alguien que no es el servidor.'; end if;
  if has_function_privilege('anon', 'public.conta_notas_emitir(uuid,text,text,uuid[],bigint)', 'execute') then raise exception 'PRUEBA SEL2 · 7c: anon la ejecuta.'; end if;
  if has_function_privilege('authenticated', 'public.conta_cobro_candado(uuid,text)', 'execute') then raise exception 'PRUEBA SEL2 · 7d: authenticated lee el candado.'; end if;
  raise notice 'PRUEBA SEL2: todo bien.';
end $$;
rollback;

-- supabase/staging/sql/20261219_cb2_control_en_revisar_prueba.sql
--
-- SOLO STAGING. Prueba de CB2 (20261219T1330_mkl49i_cb2_control_en_revisar), con CB1 (1130) puesta delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. Datos INVENTADOS (T11). Autónoma emisora con tres fichas en enero de 2027,
-- las tres con su recibo aprobado:
--   A · sociedad en orden (solo avisa: sin factura anterior) · D · sin correo de facturas (frena) · F · mandato cancelado (frena)
-- Se comprueba: emitir numera solo a A y dice quiénes quedan sin número; emitir otra vez no cambia nada; al arreglar D (correo) ya se numera;
-- una ficha que frena y ya tiene número no se toca; «dejar fuera» rechaza a quien no es de la cuenta; quién la ejecuta.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CB2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_cobro_comprobar_filas(uuid,text,uuid)') is null then raise exception 'PRUEBA CB2 · 0: falta la 1130 (CB1) delante.'; end if;
  if to_regprocedure('public.conta_cobro_dejar_fuera(uuid,text)') is null then raise exception 'PRUEBA CB2 · 0: falta la 1330 delante.'; end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.role', 'service_role', true);

do $$
declare
  a uuid := 'cb200000-0000-4000-8000-000000000001';
  e uuid := 'cb200000-0000-4000-8000-000000000002';
  v_ret uuid; v_srv uuid; pa uuid; pd uuid; pf uuid; p uuid; k text; correo text; mand text; j jsonb; ok boolean; ra uuid; rd uuid; rf uuid;
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba CB2', 'prueba-cb2');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Autónoma de Prueba CB2', 'self_employed');
  select id into v_ret from public.withholding_rate where code = 'profesional' and is_system limit 1;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, e, 'cb2', 'Gestión inventada', 'fijo_mes') returning id into v_srv;
  insert into public.party (account_id, name, tax_id) values (a, 'Alfa Inventada SL', 'B00000011') returning id into pa;
  insert into public.party (account_id, name, tax_id) values (a, 'Delta Inventada SL', 'B00000014') returning id into pd;
  insert into public.party (account_id, name, tax_id) values (a, 'Fox Inventada SL', 'B00000016') returning id into pf;
  insert into public.customer_fiscal (party_id, account_id, entity_kind, email, fiscal_street, fiscal_postal_code, fiscal_city, withholding_rate_id) values
    (pa, a, 'company', 'alfa@ejemplo.invalid', 'Calle Inventada 1', '28001', 'Madrid', v_ret),
    (pd, a, 'company', null, 'Calle Inventada 4', '28001', 'Madrid', v_ret),
    (pf, a, 'company', 'fox@ejemplo.invalid', 'Calle Inventada 6', '28001', 'Madrid', v_ret);
  for p, k, correo, mand in select * from (values (pa, 'CUCB2A', 'alfa@ejemplo.invalid', 'active'), (pd, 'CUCB2D', 'delta@ejemplo.invalid', 'active'), (pf, 'CUCB2F', 'fox@ejemplo.invalid', 'cancelled')) v(a1, a2, a3, a4) loop
    insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo, party_id) values (e, k, a, 'Pagador ' || k, correo, p);
    insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado) values (e, k, a, p, 'correo', 'atado');
    insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, creado, cuenta_final) values (e, 'MD' || k, a, k, mand, now(), '1234');
    insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, estado, al_mes) values (e, 'SB' || k, a, k, 'MD' || k, 'Cuota', 121, 'active', 121);
    insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id) values (a, e, p, v_srv, 'gocardless', date '2026-01-01', 121, 'SB' || k);
    insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, cobrar_cent, decision)
      values (a, e, p, '2027-01', 'recibo:' || e || ':' || p || ':2027-01', '[]', 10600, 10600, 'aprobado');
  end loop;
  select id into ra from public.conta_recibo where party_id = pa; select id into rd from public.conta_recibo where party_id = pd; select id into rf from public.conta_recibo where party_id = pf;

  -- 0 · La vara: A solo avisa; D y F frenan.
  j := public.conta_cobro_comprobar(e, '2027-01');
  if (j->>'frenan')::int <> 2 or (j->>'listas')::int <> 1 then raise exception 'PRUEBA CB2 · 0: números: %', j - 'filas'; end if;

  -- 1 · Emitir numera solo a A.
  j := public.conta_notas_emitir(e, '2027-01', 'Persona de prueba');
  if (j->>'n')::int <> 1 or (j->>'frenadas')::int <> 2 then raise exception 'PRUEBA CB2 · 1a: %', j; end if;
  if (select numero from public.conta_recibo where id = ra) is null then raise exception 'PRUEBA CB2 · 1b: A no tiene número.'; end if;
  if (select numero from public.conta_recibo where id = rd) is not null or (select numero from public.conta_recibo where id = rf) is not null then raise exception 'PRUEBA CB2 · 1c: una ficha que frena tiene número.'; end if;
  if j->>'frase' not like '%Delta Inventada SL%' or j->>'frase' not like '%Fox Inventada SL%' or j->>'frase' not like '%Quedan sin número 2%' then raise exception 'PRUEBA CB2 · 1d: la frase no dice quiénes: %', j->>'frase'; end if;
  -- Emitir otra vez: nada nuevo, y la frase lo dice con nombres.
  j := public.conta_notas_emitir(e, '2027-01');
  if (j->>'n')::int <> 0 or j->>'frase' not like 'No se ha emitido ninguna nota%Delta Inventada SL%' then raise exception 'PRUEBA CB2 · 1e: %', j; end if;
  -- Un mes sin nada que frene no cambia: la frase de siempre.
  j := public.conta_notas_emitir(e, '2025-01');
  if (j->>'n')::int <> 0 or (j->>'frenadas')::int <> 0 or j->>'frase' not like 'No hay notas de 2025-01 por emitir%' then raise exception 'PRUEBA CB2 · 1f: %', j; end if;

  -- 2 · Arreglar D (le ponemos correo): ya se numera, con el número siguiente. F sigue sin número.
  update public.customer_fiscal set email = 'delta@ejemplo.invalid' where party_id = pd;
  j := public.conta_notas_emitir(e, '2027-01');
  if (j->>'n')::int <> 1 or (j->>'frenadas')::int <> 1 or j->>'desde' <> 'NC-2027-00002' then raise exception 'PRUEBA CB2 · 2a: %', j; end if;
  if (select numero from public.conta_recibo where id = rf) is not null then raise exception 'PRUEBA CB2 · 2b: F con número.'; end if;
  -- 3 · Una ficha con número que luego frena conserva su número (no se toca).
  update public.conta_gc_mandato set estado = 'cancelled' where gc_cliente_id = 'CUCB2A';
  j := public.conta_notas_emitir(e, '2027-01');
  if (j->>'n')::int <> 0 or (select numero from public.conta_recibo where id = ra) is null then raise exception 'PRUEBA CB2 · 3: %', j; end if;
end $$;

-- 4 y 5 · «Dejar fuera» y quién ejecuta: sin sesión, nadie es de la cuenta (las funciones de persona se prueban por sus rechazos, como C1).
select set_config('request.jwt.claims', '{}', true);
select set_config('request.jwt.claim.role', '', true);
do $$
declare ok boolean; r uuid;
begin
  select id into r from public.conta_recibo where company_id = 'cb200000-0000-4000-8000-000000000002' and numero is null limit 1;
  begin perform public.conta_cobro_dejar_fuera(r, 'Prueba: se da de baja'); ok := false; exception when sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA CB2 · 4a: deja fuera alguien que no es de la cuenta.'; end if;
  begin perform public.conta_notas_emitir('cb200000-0000-4000-8000-000000000002', '2027-01'); ok := false; exception when sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA CB2 · 4b: emite alguien que no es de la cuenta.'; end if;
  if has_function_privilege('anon', 'public.conta_cobro_dejar_fuera(uuid, text)', 'execute') then raise exception 'PRUEBA CB2 · 5a: anon la ejecuta.'; end if;
  if not has_function_privilege('authenticated', 'public.conta_cobro_dejar_fuera(uuid, text)', 'execute') then raise exception 'PRUEBA CB2 · 5b: quien tiene sesión no la ejecuta.'; end if;
  raise notice 'PRUEBA CB2: todo bien.';
end $$;
rollback;

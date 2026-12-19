-- supabase/staging/sql/20261219_cb3_arreglos_un_clic_prueba.sql
--
-- SOLO STAGING. Prueba de CB3 (20261219T1500_qfj6nv_cb3_arreglos_un_clic), con CB1 (1130) y CB2 (1330) puestas delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. Datos INVENTADOS (T11). Emisora autónoma, enero de 2027, quien arregla es un
-- administrador de la cuenta (sesión de persona), no el servidor:
--   P · persona administradora con 2 cuotas que paga la sociedad S (atada) · Q · otra igual, con tarifa propia (el precio cambiaría)
--   R · sin correo y sin tipo, con pagador de correo conocido · T · pagador sin atar (propuesto) · U · igual con dos candidatas
-- Se comprueba: pasar cuotas (se mueven, el precio no cambia, queda «paga por», la comprobación pasa); facturar aquí (pide motivo, queda);
-- no pasa con precio que cambiaría ni con nota emitida ni con pagador sin atar; aceptar pagador (una propuesta sí, dos candidatas no);
-- correo de GoCardless (no pisa uno puesto); tipo por NIF (letra de sociedad sí; NIF de persona pide elegir); quien no es de la cuenta, rechazado.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CB3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_cobro_comprobar_filas(uuid,text,uuid)') is null then raise exception 'PRUEBA CB3 · 0: falta la 1130 (CB1) delante.'; end if;
  if to_regprocedure('public.conta_cobro_pasar_al_pagador(uuid,uuid,text)') is null then raise exception 'PRUEBA CB3 · 0: falta la 1500 delante.'; end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.role', 'service_role', true);

create temp table _c3 (k text primary key, v text);
grant all on _c3 to public;
do $$
declare
  a uuid := 'cb300000-0000-4000-8000-000000000001';
  e uuid := 'cb300000-0000-4000-8000-000000000002';
  v_ret uuid; v_srv uuid; pp uuid; ps uuid; pq uuid; pr uuid; pt uuid; pu uuid; pv uuid; i int;
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba CB3', 'prueba-cb3');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Autónoma de Prueba CB3', 'self_employed');
  select id into v_ret from public.withholding_rate where code = 'profesional' and is_system limit 1;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, e, 'cb3', 'Gestión inventada', 'fijo_mes') returning id into v_srv;
  insert into public.party (account_id, name, tax_id) values (a, 'Paula Persona Inventada', '00000001R') returning id into pp;
  insert into public.party (account_id, name, tax_id) values (a, 'Sociedad Pagadora Inventada SL', 'B00000021') returning id into ps;
  insert into public.party (account_id, name, tax_id) values (a, 'Quique Persona Inventado', '00000002W') returning id into pq;
  insert into public.party (account_id, name, tax_id) values (a, 'Rosa Sin Correo Inventada SL', 'B00000023') returning id into pr;
  insert into public.party (account_id, name, tax_id) values (a, 'Tomás Pagador Propuesto Inventado SL', 'B00000024') returning id into pt;
  insert into public.party (account_id, name, tax_id) values (a, 'Ursula Dos Candidatas Inventada SL', 'B00000025') returning id into pu;
  insert into public.party (account_id, name, tax_id) values (a, 'Víctor Particular Inventado', '00000003A') returning id into pv;
  insert into public.customer_fiscal (party_id, account_id, entity_kind, email, fiscal_street, fiscal_postal_code, fiscal_city, withholding_rate_id) values
    (pp, a, 'person', 'paula@ejemplo.invalid', 'Calle Inventada 1', '28001', 'Madrid', null),
    (ps, a, 'company', 'sociedad@ejemplo.invalid', 'Calle Inventada 2', '28001', 'Madrid', v_ret),
    (pq, a, 'person', 'quique@ejemplo.invalid', 'Calle Inventada 3', '28001', 'Madrid', null),
    (pr, a, null, null, 'Calle Inventada 4', '28001', 'Madrid', v_ret),
    (pt, a, 'company', 'tomas@ejemplo.invalid', 'Calle Inventada 5', '28001', 'Madrid', v_ret),
    (pu, a, 'company', 'ursula@ejemplo.invalid', 'Calle Inventada 6', '28001', 'Madrid', v_ret),
    (pv, a, null, 'victor@ejemplo.invalid', 'Calle Inventada 7', '28001', 'Madrid', null);
  -- Clientes de GoCardless: SOC paga las cuotas de P (atado a S) y de Q; COR es de R (sin correo en la ficha); PRO está propuesto a T; DOS tiene dos candidatas.
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo, party_id) values
    (e, 'CUSOC', a, 'Pagador Sociedad', 'pagos@sociedad.example', ps), (e, 'CUCOR', a, 'Pagador Rosa', 'rosa@gc.example', pr),
    (e, 'CUPRO', a, 'Pagador Tomás', 'tomas@gc.example', null), (e, 'CUDOS', a, 'Pagador Ursula', 'ursula@gc.example', null),
    (e, 'CUVIC', a, 'Pagador Víctor', 'victor@gc.example', pv);
  insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado, candidatas) values
    (e, 'CUSOC', a, ps, 'nif', 'atado', '{}'), (e, 'CUCOR', a, pr, 'nif', 'atado', '{}'), (e, 'CUVIC', a, pv, 'nif', 'atado', '{}'),
    (e, 'CUPRO', a, pt, 'nombre', 'propuesto', array[pt]), (e, 'CUDOS', a, null, 'nombre', 'propuesto', array[pu, pt]);
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, creado, cuenta_final)
    select e, 'MD' || k, a, k, 'active', now(), '1234' from unnest(array['CUSOC', 'CUCOR', 'CUPRO', 'CUDOS', 'CUVIC']) k;
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, estado, al_mes)
    select e, 'SB' || s.n, a, s.k, 'MD' || s.k, 'Cuota', 121, 'active', 121
      from (values ('P1', 'CUSOC'), ('P2', 'CUSOC'), ('Q1', 'CUSOC'), ('R1', 'CUCOR'), ('T1', 'CUPRO'), ('U1', 'CUDOS'), ('V1', 'CUVIC')) s(n, k);
  -- Cuotas: P y Q en SU ficha pero las paga la sociedad; Q sin precio propio (lo da su tarifa propia).
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id) values
    (a, e, pp, v_srv, 'gocardless', date '2026-01-01', 121, 'SBP1'), (a, e, pp, v_srv, 'gocardless', date '2026-01-01', 60.5, 'SBP2'),
    (a, e, pq, v_srv, 'gocardless', date '2026-01-01', null, 'SBQ1'),
    (a, e, pr, v_srv, 'gocardless', date '2026-01-01', 121, 'SBR1'), (a, e, pt, v_srv, 'gocardless', date '2026-01-01', 121, 'SBT1'),
    (a, e, pu, v_srv, 'gocardless', date '2026-01-01', 121, 'SBU1'), (a, e, pv, v_srv, 'gocardless', date '2026-01-01', 121, 'SBV1');
  insert into public.conta_tarifa (account_id, company_id, servicio_id, party_id, importe, periodo, desde) values (a, e, v_srv, pq, 121, 'mes', date '2026-01-01');
  -- P tiene una nota solo preparada (sin número) con las cuotas viejas: al pasar se descarta.
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, cobrar_cent, decision)
    values (a, e, pp, '2027-01', 'recibo:' || e || ':' || pp || ':2027-01', '[]', 18150, 18150, 'aprobado');
  -- Una persona administradora de la cuenta (sesión de persona).
  insert into auth.users (instance_id, id, aud, role, email) values ('00000000-0000-0000-0000-000000000000', 'cb300000-0000-4000-8000-0000000000f9', 'authenticated', 'authenticated', 'cb3-admin@example.invalid');
  insert into public.user_profiles (user_id, account_id, role, active, display_name) values ('cb300000-0000-4000-8000-0000000000f9', a, 'admin', true, 'Administradora CB3');
  insert into _c3 values ('a', a::text), ('e', e::text), ('pp', pp::text), ('ps', ps::text), ('pq', pq::text), ('pr', pr::text), ('pt', pt::text), ('pu', pu::text), ('pv', pv::text);
end $$;

-- ── Quien arregla es la administradora ──────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"cb300000-0000-4000-8000-0000000000f9","role":"authenticated"}', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

do $$
declare
  e uuid := (select v::uuid from _c3 where k = 'e'); pp uuid := (select v::uuid from _c3 where k = 'pp'); ps uuid := (select v::uuid from _c3 where k = 'ps');
  pq uuid := (select v::uuid from _c3 where k = 'pq'); pr uuid := (select v::uuid from _c3 where k = 'pr'); pt uuid := (select v::uuid from _c3 where k = 'pt');
  pu uuid := (select v::uuid from _c3 where k = 'pu'); pv uuid := (select v::uuid from _c3 where k = 'pv');
  f jsonb; c jsonb; j jsonb; ok boolean;
begin
  -- 0 · La vara: P y Q frenan por «se factura a quien paga» y la acción es pasar; T no está atado: la acción es aceptar.
  f := public.conta_cobro_comprobar_ficha(e, '2027-01', pp);
  c := (select x from jsonb_array_elements(f -> 'comprobaciones') x where x ->> 'clave' = 'factura_a_quien_paga');
  if (c ->> 'ok')::boolean or c ->> 'accion' <> 'pasar_al_pagador' then raise exception 'PRUEBA CB3 · 0a: %', c; end if;
  f := public.conta_cobro_comprobar_ficha(e, '2027-01', pt);
  c := (select x from jsonb_array_elements(f -> 'comprobaciones') x where x ->> 'clave' = 'pagador_atado');
  if (c ->> 'ok')::boolean or c ->> 'accion' <> 'aceptar_pagador' or f -> 'pagador' ->> 'propuesta_party' <> pt::text then raise exception 'PRUEBA CB3 · 0b: % %', c, f -> 'pagador'; end if;
  f := public.conta_cobro_comprobar_ficha(e, '2027-01', pr);
  if (select x ->> 'accion' from jsonb_array_elements(f -> 'comprobaciones') x where x ->> 'clave' = 'correo_factura') <> 'usar_correo_gc'
     or (select x ->> 'accion' from jsonb_array_elements(f -> 'comprobaciones') x where x ->> 'clave' = 'tipo_cliente') <> 'tipo_cliente' then raise exception 'PRUEBA CB3 · 0c: %', f -> 'comprobaciones'; end if;

  -- 1 · Pasar las cuotas de P a la sociedad: 2 cuotas, el precio no cambia, «paga por» guardado, y la comprobación ya no frena por eso.
  j := public.conta_cobro_pasar_al_pagador(e, pp, '2027-01');
  if (j ->> 'cuotas')::int <> 2 or j ->> 'frase' not like 'Pasadas 2 cuotas de Paula Persona Inventada a Sociedad Pagadora Inventada SL.%enero de 2027%' then raise exception 'PRUEBA CB3 · 1a: %', j; end if;
  if (select count(*) from public.conta_linea where party_id = ps) <> 2 or (select count(*) from public.conta_linea where party_id = pp) <> 0 then raise exception 'PRUEBA CB3 · 1b: las cuotas no se movieron.'; end if;
  if (select tipo from public.conta_cobro_paga_por where party_id = pp and paga_party_id = ps) <> 'pasadas' then raise exception 'PRUEBA CB3 · 1c: no quedó «paga por».'; end if;
  if (select count(*) from public.conta_gestoria_cambio where tabla = 'conta_linea' and accion = 'cambio' and (despues ->> 'party_id')::uuid = ps) <> 2 then raise exception 'PRUEBA CB3 · 1d: el cambio no quedó apuntado.'; end if;
  f := public.conta_cobro_comprobar_ficha(e, '2027-01', ps);
  if (f -> 'nota' ->> 'base_cent')::bigint <> round((121 + 60.5) / 1.21 * 100) then raise exception 'PRUEBA CB3 · 1e: la nota de la sociedad no suma las dos cuotas: %', f -> 'nota'; end if;
  if exists (select 1 from public.conta_recibo where party_id = pp and mes = '2027-01') then raise exception 'PRUEBA CB3 · 1g: quedó la nota preparada vieja de P.'; end if;
  begin perform public.conta_cobro_pasar_al_pagador(e, pp, '2027-01'); ok := false; exception when sqlstate 'P0001' then ok := true; end;
  if not ok then raise exception 'PRUEBA CB3 · 1f: pasar dos veces no dice «nada que pasar».'; end if;

  -- 2 · Q: su precio viene de una tarifa propia: al pasar cambiaría. No se pasa nada, y la cuota se queda donde estaba.
  begin perform public.conta_cobro_pasar_al_pagador(e, pq, '2027-01'); ok := false; exception when sqlstate 'P0001' then ok := true; end;
  if not ok or (select count(*) from public.conta_linea where party_id = pq) <> 1 then raise exception 'PRUEBA CB3 · 2: pasó una cuota cuyo precio cambia (o no avisó).'; end if;
  -- 2b · Q: «facturar aquí» pide motivo y deja la comprobación en verde.
  begin perform public.conta_cobro_facturar_aqui(e, pq, '2027-01', 'ab'); ok := false; exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'PRUEBA CB3 · 2b: facturar aquí sin motivo.'; end if;
  j := public.conta_cobro_facturar_aqui(e, pq, '2027-01', 'La sociedad paga, pero la factura es suya');
  f := public.conta_cobro_comprobar_ficha(e, '2027-01', pq);
  if (select (x ->> 'ok')::boolean from jsonb_array_elements(f -> 'comprobaciones') x where x ->> 'clave' = 'factura_a_quien_paga') is not true then raise exception 'PRUEBA CB3 · 2c: sigue frenando: %', f -> 'comprobaciones'; end if;
  if j ->> 'frase' not like 'Queda decidido: Quique Persona Inventado sigue siendo a quien se factura en enero de 2027%' then raise exception 'PRUEBA CB3 · 2d: %', j ->> 'frase'; end if;

  -- 3 · Pagador sin atar: pasar no se hace; aceptar (una propuesta) ata y deja a T en orden; con dos candidatas, no se elige a ciegas.
  begin perform public.conta_cobro_pasar_al_pagador(e, pt, '2027-01'); ok := false; exception when sqlstate 'P0001' then ok := true; end;
  if not ok then raise exception 'PRUEBA CB3 · 3-: pasó cuotas con el pagador sin atar.'; end if;
  begin perform public.conta_cobro_aceptar_pagador(e, pu, '2027-01'); ok := false; exception when sqlstate 'P0001' then ok := true; end;
  if not ok then raise exception 'PRUEBA CB3 · 3a: aceptó entre dos candidatas.'; end if;
  j := public.conta_cobro_aceptar_pagador(e, pt, '2027-01');
  if j ->> 'frase' not like 'Pagador Tomás atado a la ficha «Tomás Pagador Propuesto Inventado SL».' then raise exception 'PRUEBA CB3 · 3b: %', j; end if;
  if (select estado from public.conta_gc_enlace where gc_cliente_id = 'CUPRO') <> 'atado' or (select party_id from public.conta_gc_enlace where gc_cliente_id = 'CUPRO') <> pt then raise exception 'PRUEBA CB3 · 3c: no quedó atado.'; end if;
  f := public.conta_cobro_comprobar_ficha(e, '2027-01', pt);
  if (select (x ->> 'ok')::boolean from jsonb_array_elements(f -> 'comprobaciones') x where x ->> 'clave' = 'pagador_atado') is not true then raise exception 'PRUEBA CB3 · 3d: sigue sin atar.'; end if;
  begin perform public.conta_cobro_aceptar_pagador(e, pt, '2027-01'); ok := false; exception when sqlstate 'P0001' then ok := true; end;
  if not ok then raise exception 'PRUEBA CB3 · 3e: aceptar otra vez no dice «nada que aceptar».'; end if;

  -- 4 · Correo de GoCardless a R (sin correo): se pone; a P (con correo) no se pisa.
  j := public.conta_cobro_usar_correo_gc(e, pr, '2027-01');
  if (select email from public.customer_fiscal where party_id = pr) <> 'rosa@gc.example' or j ->> 'frase' not like 'La factura de Rosa Sin Correo Inventada SL irá a rosa@gc.example%' then raise exception 'PRUEBA CB3 · 4a: %', j; end if;
  begin perform public.conta_cobro_usar_correo_gc(e, ps, '2027-01'); ok := false; exception when sqlstate 'P0001' then ok := true; end;
  if not ok then raise exception 'PRUEBA CB3 · 4b: pisó un correo puesto.'; end if;

  -- 5 · Tipo: R (NIF de sociedad) por su NIF; V (NIF de persona) pide elegir; elegir funciona; uno ya dicho no se cambia aquí.
  j := public.conta_cobro_tipo_cliente(e, pr);
  if j ->> 'tipo' <> 'company' or j ->> 'frase' not like '%queda como sociedad (por su NIF).' then raise exception 'PRUEBA CB3 · 5a: %', j; end if;
  begin perform public.conta_cobro_tipo_cliente(e, pv); ok := false; exception when sqlstate 'P0001' then ok := true; end;
  if not ok then raise exception 'PRUEBA CB3 · 5b: dedujo el tipo de un NIF de persona.'; end if;
  j := public.conta_cobro_tipo_cliente(e, pv, 'person');
  if (select entity_kind from public.customer_fiscal where party_id = pv) <> 'person' then raise exception 'PRUEBA CB3 · 5c: %', j; end if;
  begin perform public.conta_cobro_tipo_cliente(e, pv, 'company'); ok := false; exception when sqlstate 'P0001' then ok := true; end;
  if not ok then raise exception 'PRUEBA CB3 · 5d: cambió un tipo ya dicho.'; end if;
  begin perform public.conta_cobro_tipo_cliente(e, pv, 'xx'); ok := false; exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'PRUEBA CB3 · 5e: tipo raro aceptado.'; end if;
end $$;

-- 6 · Una nota ya emitida frena el paso: se emite la de U (todo en orden menos el pagador, que ya no es de la prueba), y se intenta pasar sus cuotas.
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.role', 'service_role', true);
do $$
declare
  a uuid := (select v::uuid from _c3 where k = 'a'); e uuid := (select v::uuid from _c3 where k = 'e'); ps uuid := (select v::uuid from _c3 where k = 'ps');
  pw uuid; v_srv uuid;
begin
  select id into v_srv from public.conta_servicio where company_id = e limit 1;
  insert into public.party (account_id, name, tax_id) values (a, 'Walter Con Nota Inventado', '00000004G') returning id into pw;
  insert into public.customer_fiscal (party_id, account_id, entity_kind, email, fiscal_street, fiscal_postal_code, fiscal_city) values (pw, a, 'person', 'walter@ejemplo.invalid', 'Calle Inventada 9', '28001', 'Madrid');
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, estado, al_mes) values (e, 'SBW1', a, 'CUSOC', 'MDCUSOC', 'Cuota', 121, 'active', 121);
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id) values (a, e, pw, v_srv, 'gocardless', date '2026-01-01', 121, 'SBW1');
  insert into public.conta_cobro_paga_por (company_id, party_id, paga_party_id, account_id, tipo, motivo) values (e, pw, ps, a, 'facturar_aqui', 'prueba para que emita');
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, cobrar_cent, decision)
    values (a, e, pw, '2027-01', 'recibo:' || e || ':' || pw || ':2027-01', '[]', 12100, 12100, 'aprobado');
  perform public.conta_notas_emitir(e, '2027-01', 'Persona de prueba');
  if (select numero from public.conta_recibo where party_id = pw) is null then raise exception 'PRUEBA CB3 · 6a: la prueba no emitió la nota de W.'; end if;
  -- Se quita la decisión «paga por» de W: ahora paga otra ficha y la ficha ya tiene nota con número.
  delete from public.conta_cobro_paga_por where party_id = pw;
  insert into _c3 values ('pw', pw::text);
end $$;
select set_config('request.jwt.claims', '{"sub":"cb300000-0000-4000-8000-0000000000f9","role":"authenticated"}', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
do $$
declare e uuid := (select v::uuid from _c3 where k = 'e'); pw uuid := (select v::uuid from _c3 where k = 'pw'); ok boolean;
begin
  begin perform public.conta_cobro_pasar_al_pagador(e, pw, '2027-01'); ok := false; exception when sqlstate 'P0001' then ok := true; end;
  if not ok or (select count(*) from public.conta_linea where party_id = pw) <> 1 then raise exception 'PRUEBA CB3 · 6b: pasó cuotas de una ficha con nota emitida.'; end if;
end $$;

-- 6c · Una persona de la cuenta que no es administradora ni encargada: rechazada (42501).
reset role;
do $$ begin
  insert into auth.users (instance_id, id, aud, role, email) values ('00000000-0000-0000-0000-000000000000', 'cb300000-0000-4000-8000-0000000000fa', 'authenticated', 'authenticated', 'cb3-staff@example.invalid');
  insert into public.user_profiles (user_id, account_id, role, active, display_name) values ('cb300000-0000-4000-8000-0000000000fa', 'cb300000-0000-4000-8000-000000000001', 'worker', true, 'Empleada CB3');
exception when others then raise notice 'PRUEBA CB3 · 6c omitida (rol worker no existe: %)', sqlerrm;
end $$;
select set_config('request.jwt.claims', '{"sub":"cb300000-0000-4000-8000-0000000000fa","role":"authenticated"}', true);
set local role authenticated;
do $$
declare e uuid := (select v::uuid from _c3 where k = 'e'); pw uuid := (select v::uuid from _c3 where k = 'pw'); ok boolean := true;
begin
  if exists (select 1 from public.user_profiles where user_id = 'cb300000-0000-4000-8000-0000000000fa') then
    begin perform public.conta_cobro_tipo_cliente(e, pw, 'person'); ok := false; exception when sqlstate '42501' then ok := true; end;
    if not ok then raise exception 'PRUEBA CB3 · 6c: una persona que no es administradora ni encargada arregla.'; end if;
  end if;
end $$;
reset role;

-- 7 · Quien no es de la cuenta (sin sesión) y quien es de otra cuenta, rechazados; los permisos de las funciones.
reset role;
select set_config('request.jwt.claims', '{}', true);
select set_config('request.jwt.claim.role', '', true);
do $$
declare e uuid := (select v::uuid from _c3 where k = 'e'); pp uuid := (select v::uuid from _c3 where k = 'pp'); ok boolean; f text;
begin
  foreach f in array array['conta_cobro_pasar_al_pagador(uuid, uuid, text)', 'conta_cobro_aceptar_pagador(uuid, uuid, text)', 'conta_cobro_usar_correo_gc(uuid, uuid, text)', 'conta_cobro_tipo_cliente(uuid, uuid, text)', 'conta_cobro_facturar_aqui(uuid, uuid, text, text)'] loop
    if has_function_privilege('anon', 'public.' || f, 'execute') then raise exception 'PRUEBA CB3 · 7a: anon ejecuta %.', f; end if;
    if not has_function_privilege('authenticated', 'public.' || f, 'execute') then raise exception 'PRUEBA CB3 · 7b: quien tiene sesión no ejecuta %.', f; end if;
  end loop;
  begin perform public.conta_cobro_pasar_al_pagador(e, pp, '2027-01'); ok := false; exception when sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA CB3 · 7c: arregla alguien que no es de la cuenta.'; end if;
  begin perform public.conta_cobro_tipo_cliente(e, pp, 'person'); ok := false; exception when sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA CB3 · 7d: cambia el tipo alguien que no es de la cuenta.'; end if;
  raise notice 'PRUEBA CB3: todo bien.';
end $$;
rollback;

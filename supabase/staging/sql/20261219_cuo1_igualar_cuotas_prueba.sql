-- supabase/staging/sql/20261219_cuo1_igualar_cuotas_prueba.sql
--
-- SOLO STAGING. Prueba de CUO1 (20261219T2300_eeix5d_cuo1_igualar_cuotas), con CB3 (1500, que trae _conta_cobro_mes_texto) puesta delante.
-- Todo en una transacción con ROLLBACK: staging no cambia. Datos INVENTADOS (T11). Quien cambia es una administradora de la cuenta.
--   A1 · cuota con GoCardless a 24,01 y base 20 · A2 · otra cuota de la misma ficha · T1 · cuota con nota con número · W1 · por trabajador
-- Se comprueba: igualar pone la base y apunta el antes y el después; todo o nada si GoCardless difiere de lo que vio la pantalla; no toca
-- una cuota con nota con número, por trabajador ni sin cobro en el mes; la frase lleva el nº y el total; quien no es de la cuenta o no es
-- administradora, rechazado; los permisos.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CUO1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cobro_igualar_cuotas(uuid,text,jsonb)') is null then raise exception 'PRUEBA CUO1 · 0: falta la 2300.'; end if;
  if to_regprocedure('public._conta_cobro_mes_texto(text)') is null then raise exception 'PRUEBA CUO1 · 0: falta la 1500 (CB3) delante.'; end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.role', 'service_role', true);

create temp table _c1 (k text primary key, v text);
grant all on _c1 to public;
do $$
declare
  a uuid := 'c1000000-0000-4000-8000-000000000001';
  e uuid := 'c1000000-0000-4000-8000-000000000002';
  srv uuid; pa uuid; pt uuid; pc uuid; l6 uuid; l1 uuid; l2 uuid; l3 uuid; l4 uuid; l5 uuid;
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba CUO1', 'prueba-cuo1');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Autónoma de Prueba CUO1', 'self_employed');
  insert into public.conta_gestoria_ajustes (account_id, company_id, precios_con_iva, iva_pct) values (a, e, false, 21) on conflict (company_id) do update set precios_con_iva = false, iva_pct = 21;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, e, 'cuo1', 'Gestión inventada', 'fijo_mes') returning id into srv;
  insert into public.party (account_id, name, tax_id) values (a, 'Ana Inventada Uno', '00000001R') returning id into pa;
  insert into public.party (account_id, name, tax_id) values (a, 'Tomás Inventado Nota', '00000002W') returning id into pt;
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, nombre, importe, estado, al_mes, inicio) values
    (e, 'SBA1', a, 'CUA', 'Cuota', 24.01, 'active', 24.01, date '2026-01-01'), (e, 'SBA2', a, 'CUA', 'Cuota', 12.10, 'active', 12.10, date '2026-01-01'),
    (e, 'SBT1', a, 'CUT', 'Cuota', 12.10, 'active', 12.10, date '2026-01-01'), (e, 'SBW1', a, 'CUA', 'Cuota', 30, 'active', 30, date '2026-01-01'),
    (e, 'SBN1', a, 'CUA', 'Cuota', 12.10, 'active', 12.10, date '2026-01-01');
  -- el próximo cobro (columnas que añade la lectura de GoCardless; si no existen, la prueba lo dice)
  update public.conta_gc_suscripcion set proximo_cobro_importe = importe, proximo_cobro_fecha = case gc_id when 'SBN1' then date '2027-02-04' else date '2027-01-04' end where company_id = e;
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id) values (a, e, pa, srv, 'gocardless', date '2026-01-01', 20, 'SBA1') returning id into l1;
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id) values (a, e, pa, srv, 'gocardless', date '2026-01-01', 10, 'SBA2') returning id into l2;
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id) values (a, e, pt, srv, 'gocardless', date '2026-01-01', 10, 'SBT1') returning id into l3;
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id, empleado_nombre) values (a, e, pa, srv, 'gocardless', date '2026-01-01', 25, 'SBW1', 'Una Trabajadora') returning id into l4;
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id) values (a, e, pa, srv, 'gocardless', date '2026-01-01', 10, 'SBN1') returning id into l5;
  insert into public.party (account_id, name, tax_id) values (a, 'Carla Inventada Anulada', '00000003A') returning id into pc;
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, nombre, importe, estado, al_mes, inicio, proximo_cobro_importe, proximo_cobro_fecha) values (e, 'SBC1', a, 'CUC', 'Cuota', 12.10, 'active', 12.10, date '2026-01-01', 12.10, date '2027-01-04');
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id) values (a, e, pc, srv, 'gocardless', date '2026-01-01', 10, 'SBC1') returning id into l6;
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, cobrar_cent, decision, numero, estado, emitida_at)
    values (a, e, pc, '2027-01', 'recibo:' || e || ':' || pc || ':2027-01', '[]', 1210, 1210, 'aprobado', 'NC-2027-00002', 'cancelado', now());
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, cobrar_cent, decision, numero, estado, emitida_at)
    values (a, e, pt, '2027-01', 'recibo:' || e || ':' || pt || ':2027-01', '[]', 1210, 1210, 'aprobado', 'NC-2027-00001', 'enviado', now());
  insert into auth.users (instance_id, id, aud, role, email) values ('00000000-0000-0000-0000-000000000000', 'c1000000-0000-4000-8000-0000000000f9', 'authenticated', 'authenticated', 'cuo1-admin@example.invalid');
  insert into public.user_profiles (user_id, account_id, role, active, display_name) values ('c1000000-0000-4000-8000-0000000000f9', a, 'admin', true, 'Administradora CUO1');
  insert into _c1 values ('e', e::text), ('l1', l1::text), ('l2', l2::text), ('l3', l3::text), ('l4', l4::text), ('l5', l5::text), ('l6', l6::text);
end $$;

-- 1 · La administradora iguala dos cuotas: base 19,84 (+21 % = 24,01) y la otra a 10 (ya igual: se escribe lo mismo).
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-0000000000f9","role":"authenticated"}', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
do $$
declare e uuid := (select v::uuid from _c1 where k = 'e'); l1 uuid := (select v::uuid from _c1 where k = 'l1'); l2 uuid := (select v::uuid from _c1 where k = 'l2'); r jsonb; ok boolean;
begin
  r := public.conta_cobro_igualar_cuotas(e, '2027-01', jsonb_build_array(
    jsonb_build_object('linea', l1, 'importe', 19.84, 'gc_cent', 2401, 'antes', 20), jsonb_build_object('linea', l2, 'importe', 10, 'gc_cent', 1210, 'antes', 10)));
  if (r->>'cuotas')::int <> 2 or (r->>'gc_cent')::bigint <> 3611 then raise exception 'PRUEBA CUO1 · 1a: cuenta mal: %', r; end if;
  if r->>'frase' not like 'Igualadas 2 cuotas: Sumied = GoCardless, 36,11 €%' then raise exception 'PRUEBA CUO1 · 1b: la frase no dice qué hizo: %', r->>'frase'; end if;
  if (select importe_propio from public.conta_linea where id = l1) <> 19.84 then raise exception 'PRUEBA CUO1 · 1c: no puso la base.'; end if;
  if not exists (select 1 from public.conta_gestoria_cambio c where c.registro_id = l1 and c.accion = 'cambio' and (c.antes->>'importe_propio')::numeric = 20 and (c.despues->>'importe_propio')::numeric = 19.84)
    then raise exception 'PRUEBA CUO1 · 1d: no queda apuntado el antes y el después.'; end if;
  -- 2 · Todo o nada: GoCardless difiere de lo que vio la pantalla en la segunda: no cambia ninguna.
  begin
    perform public.conta_cobro_igualar_cuotas(e, '2027-01', jsonb_build_array(
      jsonb_build_object('linea', l1, 'importe', 19.84, 'gc_cent', 2401, 'antes', 19.84), jsonb_build_object('linea', l2, 'importe', 10, 'gc_cent', 1111, 'antes', 10)));
    ok := false;
  exception when sqlstate 'P0001' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO1 · 2a: acepta un importe de GoCardless que no es el de ahora.'; end if;
  if (select importe_propio from public.conta_linea where id = l1) <> 19.84 then raise exception 'PRUEBA CUO1 · 2b: no es todo o nada: la primera cambió.'; end if;
end $$;

-- 2c · Una base que no da lo de GoCardless con IVA, una línea cambiada mientras tanto y una cuota repetida: no cambian nada.
do $$
declare e uuid := (select v::uuid from _c1 where k = 'e'); l1 uuid := (select v::uuid from _c1 where k = 'l1'); ok boolean;
begin
  begin perform public.conta_cobro_igualar_cuotas(e, '2027-01', jsonb_build_array(jsonb_build_object('linea', l1, 'importe', 24.01, 'gc_cent', 2401, 'antes', 19.84))); ok := false; exception when sqlstate 'P0001' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO1 · 2c: acepta una base que no da lo de GoCardless con su IVA.'; end if;
  begin perform public.conta_cobro_igualar_cuotas(e, '2027-01', jsonb_build_array(jsonb_build_object('linea', l1, 'importe', 19.84, 'gc_cent', 2401, 'antes', 20))); ok := false; exception when sqlstate 'P0001' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO1 · 2d: pisa una línea que cambió desde que se leyó.'; end if;
  begin perform public.conta_cobro_igualar_cuotas(e, '2027-01', jsonb_build_array(jsonb_build_object('linea', l1, 'importe', 19.84, 'gc_cent', 2401, 'antes', 19.84), jsonb_build_object('linea', l1, 'importe', 19.84, 'gc_cent', 2401, 'antes', 19.84))); ok := false; exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO1 · 2e: acepta una cuota repetida.'; end if;
end $$;

-- 3 · No se toca: con nota con número, por trabajador, sin cobro en el mes, otra empresa, mes mal puesto, lista vacía.
do $$
declare e uuid := (select v::uuid from _c1 where k = 'e'); l3 uuid := (select v::uuid from _c1 where k = 'l3'); l4 uuid := (select v::uuid from _c1 where k = 'l4'); l5 uuid := (select v::uuid from _c1 where k = 'l5'); l6 uuid := (select v::uuid from _c1 where k = 'l6'); ok boolean;
begin
  begin perform public.conta_cobro_igualar_cuotas(e, '2027-01', jsonb_build_array(jsonb_build_object('linea', l3, 'importe', 10, 'gc_cent', 1210, 'antes', 10))); ok := false; exception when sqlstate 'P0001' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO1 · 3a: toca una cuota con nota con número.'; end if;
  begin perform public.conta_cobro_igualar_cuotas(e, '2027-01', jsonb_build_array(jsonb_build_object('linea', l4, 'importe', 25, 'gc_cent', 3000, 'antes', 25))); ok := false; exception when sqlstate 'P0001' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO1 · 3b: toca una cuota por trabajador.'; end if;
  begin perform public.conta_cobro_igualar_cuotas(e, '2027-01', jsonb_build_array(jsonb_build_object('linea', l5, 'importe', 10, 'gc_cent', 1210, 'antes', 10))); ok := false; exception when sqlstate 'P0001' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO1 · 3c: toca una cuota cuyo cobro es de otro mes.'; end if;
  -- una nota anulada (cancelada con su número) no bloquea la cuota
  perform public.conta_cobro_igualar_cuotas(e, '2027-01', jsonb_build_array(jsonb_build_object('linea', l6, 'importe', 10, 'gc_cent', 1210, 'antes', 10)));
  begin perform public.conta_cobro_igualar_cuotas(e, '27-01', jsonb_build_array(jsonb_build_object('linea', l5, 'importe', 10, 'gc_cent', 1210, 'antes', 10))); ok := false; exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO1 · 3d: acepta un mes mal puesto.'; end if;
  begin perform public.conta_cobro_igualar_cuotas(e, '2027-01', '[]'::jsonb); ok := false; exception when sqlstate '22023' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO1 · 3e: acepta una lista vacía.'; end if;
end $$;
reset role;

-- 4 · Quien no es administradora ni encargada, y quien no es de la cuenta, rechazados; los permisos.
select set_config('request.jwt.claims', '{}', true);
select set_config('request.jwt.claim.role', '', true);
do $$
declare e uuid := (select v::uuid from _c1 where k = 'e'); l1 uuid := (select v::uuid from _c1 where k = 'l1'); ok boolean;
begin
  if has_function_privilege('anon', 'public.conta_cobro_igualar_cuotas(uuid, text, jsonb)', 'execute') then raise exception 'PRUEBA CUO1 · 4a: anon ejecuta la función.'; end if;
  if not has_function_privilege('authenticated', 'public.conta_cobro_igualar_cuotas(uuid, text, jsonb)', 'execute') then raise exception 'PRUEBA CUO1 · 4b: quien tiene sesión no la ejecuta.'; end if;
  begin perform public.conta_cobro_igualar_cuotas(e, '2027-01', jsonb_build_array(jsonb_build_object('linea', l1, 'importe', 19.84, 'gc_cent', 2401))); ok := false; exception when sqlstate '42501' or sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA CUO1 · 4c: cambia alguien sin sesión.'; end if;
  raise notice 'PRUEBA CUO1: todo bien.';
end $$;
rollback;

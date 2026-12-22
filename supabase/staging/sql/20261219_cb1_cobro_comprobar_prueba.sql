-- supabase/staging/sql/20261219_cb1_cobro_comprobar_prueba.sql
--
-- SOLO STAGING. Prueba de CB1 (20261219T1130_7f3n2p_cb1_cobro_comprobar), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- Datos INVENTADOS (T11). Una autónoma emisora (retiene) con cinco fichas en enero de 2027:
--   A · sociedad con todo en orden (solo avisa: no hay factura anterior)      B · cuota en la ficha de una persona, paga la sociedad C
--   D · sin correo de facturas, GoCardless sí lo tiene                         E · pagador de GoCardless sin atar a una ficha
--   F · mandato cancelado
-- Se comprueba: los números (fichas 5, listas 1, frenan 4), qué comprobación falla en cada una, que la ficha suelta da lo mismo que
-- la lista entera, la nota (base, IVA, retención), el mes mal escrito y que solo la ejecutan quienes deben.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CB1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;

do $$
declare
  a uuid := 'cb100000-0000-4000-8000-000000000001';
  e uuid := 'cb100000-0000-4000-8000-000000000002';
  v_ret uuid; v_srv uuid; pa uuid; pb uuid; pc uuid; pd uuid; pe uuid; pf uuid; j jsonb; fila jsonb; ok boolean; i int;
  p uuid; k text; nif text; correo text; gcp uuid; est text; mand text;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba CB1', 'prueba-cb1');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Autónoma de Prueba CB1', 'self_employed');
  select id into v_ret from public.withholding_rate where code = 'profesional' and is_system limit 1;
  if v_ret is null then raise exception 'PRUEBA CB1: falta la retención profesional del sistema.'; end if;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, e, 'cb1', 'Gestión inventada', 'fijo_mes') returning id into v_srv;

  insert into public.party (account_id, name, tax_id) values (a, 'Alfa Inventada SL', 'B00000001') returning id into pa;
  insert into public.party (account_id, name, tax_id) values (a, 'Beto Inventado Pérez', '00000002Z') returning id into pb;
  insert into public.party (account_id, name, tax_id) values (a, 'Brisa Inventada SL', 'B00000003') returning id into pc;
  insert into public.party (account_id, name, tax_id) values (a, 'Delta Inventada SL', 'B00000004') returning id into pd;
  insert into public.party (account_id, name, tax_id) values (a, 'Eco Inventada SL', 'B00000005') returning id into pe;
  insert into public.party (account_id, name, tax_id) values (a, 'Fox Inventada SL', 'B00000006') returning id into pf;

  insert into public.customer_fiscal (party_id, account_id, entity_kind, email, fiscal_street, fiscal_postal_code, fiscal_city, withholding_rate_id) values
    (pa, a, 'company', 'alfa@ejemplo.invalid', 'Calle Inventada 1', '28001', 'Madrid', v_ret),
    (pb, a, null, 'beto@ejemplo.invalid', 'Calle Inventada 2', '28001', 'Madrid', null),
    (pc, a, 'company', 'brisa@ejemplo.invalid', 'Calle Inventada 3', '28001', 'Madrid', v_ret),
    (pd, a, 'company', null, 'Calle Inventada 4', '28001', 'Madrid', v_ret),
    (pe, a, 'company', 'eco@ejemplo.invalid', 'Calle Inventada 5', '28001', 'Madrid', v_ret),
    (pf, a, 'company', 'fox@ejemplo.invalid', 'Calle Inventada 6', '28001', 'Madrid', v_ret);

  -- (ficha, cliente de GoCardless, ficha que paga, correo de GoCardless, enlace, mandato)
  for p, k, gcp, correo, est, mand in
    select * from (values
      (pa, 'CUCB1A', pa, 'alfa@ejemplo.invalid', 'atado', 'active'),
      (pb, 'CUCB1B', pc, 'brisa@ejemplo.invalid', 'atado', 'active'),
      (pd, 'CUCB1D', pd, 'delta@ejemplo.invalid', 'atado', 'active'),
      (pe, 'CUCB1E', null::uuid, 'eco@ejemplo.invalid', 'propuesto', 'active'),
      (pf, 'CUCB1F', pf, 'fox@ejemplo.invalid', 'atado', 'cancelled')) v(a1, a2, a3, a4, a5, a6)
  loop
    insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo, party_id) values (e, k, a, 'Pagador ' || k, correo, gcp);
    insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado) values (e, k, a, case when est = 'atado' then gcp end, 'correo', est);
    insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado, creado, cuenta_final) values (e, 'MD' || k, a, k, mand, now(), '1234');
    insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, estado, al_mes) values (e, 'SB' || k, a, k, 'MD' || k, 'Cuota', 121, 'active', 121);
    insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio, suscripcion_gc_id) values (a, e, p, v_srv, 'gocardless', date '2026-01-01', 121, 'SB' || k);
  end loop;

  -- 1 · La lista entera.
  j := public.conta_cobro_comprobar(e, '2027-01');
  if (j->>'fichas')::int <> 5 or (j->>'listas')::int <> 1 or (j->>'frenan')::int <> 4 or (j->>'con_aviso')::int <> 1 then raise exception 'PRUEBA CB1 · 1a: números: %', j - 'filas'; end if;
  -- Las que frenan, primero.
  if (j->'filas'->0->>'estado') <> 'frena' or (j->'filas'->4->>'estado') <> 'aviso' then raise exception 'PRUEBA CB1 · 1b: el orden no pone primero las que frenan.'; end if;

  -- 2 · Qué falla en cada una (solo las comprobaciones que no pasan).
  for p, k in select * from (values (pa, 'mismo_titular'), (pb, 'factura_a_quien_paga'), (pd, 'correo_factura'), (pe, 'pagador_atado'), (pf, 'mandato')) v(a1, a2) loop
    select f into fila from jsonb_array_elements(j->'filas') f where (f->>'party_id')::uuid = p;
    if not exists (select 1 from jsonb_array_elements(fila->'comprobaciones') c where c->>'clave' = k and (c->>'ok')::boolean = false) then
      raise exception 'PRUEBA CB1 · 2a: a % le falta el fallo %: %', p, k, fila->'comprobaciones'; end if;
  end loop;
  select f into fila from jsonb_array_elements(j->'filas') f where (f->>'party_id')::uuid = pa;
  if (fila->>'estado') <> 'aviso' or (fila->>'frenan')::int <> 0 or (fila->>'avisos')::int <> 1 then raise exception 'PRUEBA CB1 · 2b: A debería solo avisar: %', fila - 'nota'; end if;
  select f into fila from jsonb_array_elements(j->'filas') f where (f->>'party_id')::uuid = pd;
  if (select c->>'detalle' from jsonb_array_elements(fila->'comprobaciones') c where c->>'clave' = 'correo_factura') not like '%delta@ejemplo.invalid%' then raise exception 'PRUEBA CB1 · 2c: no dice el correo de GoCardless.'; end if;
  select f into fila from jsonb_array_elements(j->'filas') f where (f->>'party_id')::uuid = pb;
  if (select c->>'detalle' from jsonb_array_elements(fila->'comprobaciones') c where c->>'clave' = 'factura_a_quien_paga') not like '%Pagador CUCB1B%' then raise exception 'PRUEBA CB1 · 2d: no dice quién paga.'; end if;

  -- 3 · La nota de A: 121 con IVA incluido → base 100, IVA 21, retención 15 (la emisora es autónoma y A es sociedad): 106.
  select f into fila from jsonb_array_elements(j->'filas') f where (f->>'party_id')::uuid = pa;
  if (fila->'nota'->>'base_cent')::int <> 10000 or (fila->'nota'->>'iva_cent')::int <> 2100 or (fila->'nota'->>'ret_cent')::int <> 1500 or (fila->'nota'->>'total_cent')::int <> 10600 then
    raise exception 'PRUEBA CB1 · 3a: la nota de A: %', fila->'nota'; end if;
  -- B (persona sin retención): 121 enteros.
  select f into fila from jsonb_array_elements(j->'filas') f where (f->>'party_id')::uuid = pb;
  if (fila->'nota'->>'total_cent')::int <> 12100 then raise exception 'PRUEBA CB1 · 3b: la nota de B: %', fila->'nota'; end if;

  -- 4 · La ficha suelta da lo mismo que su fila de la lista; una ficha sin cuotas, null.
  for p in select unnest(array[pa, pb, pd, pe, pf]) loop
    if public.conta_cobro_comprobar_ficha(e, '2027-01', p) is distinct from (select f from jsonb_array_elements(j->'filas') f where (f->>'party_id')::uuid = p) then
      raise exception 'PRUEBA CB1 · 4a: la ficha % no da lo mismo que la lista.', p; end if;
  end loop;
  if public.conta_cobro_comprobar_ficha(e, '2027-01', pc) is distinct from 'null'::jsonb then raise exception 'PRUEBA CB1 · 4b: una ficha sin cuotas debería dar null.'; end if;
  -- Un mes sin cuotas (antes de que empiecen): vacío, sin error.
  if (public.conta_cobro_comprobar(e, '2025-12')->>'fichas')::int <> 0 then raise exception 'PRUEBA CB1 · 4c: un mes anterior a las cuotas debería salir vacío.'; end if;

  -- 5 · Errores en palabras.
  begin perform public.conta_cobro_comprobar(e, '2027-13'); ok := false; exception when invalid_parameter_value then ok := true; end;
  if not ok then raise exception 'PRUEBA CB1 · 5a: acepta un mes mal escrito.'; end if;
  begin perform public.conta_cobro_comprobar('cb100000-0000-4000-8000-0000000000ff', '2027-01'); ok := false; exception when no_data_found then ok := true; end;
  if not ok then raise exception 'PRUEBA CB1 · 5b: acepta una empresa que no existe.'; end if;

  -- 6 · Quién la ejecuta: el servidor y quien tiene sesión; el cálculo interno, nadie; anónimo, nadie.
  if has_function_privilege('anon', 'public.conta_cobro_comprobar(uuid, text)', 'execute') then raise exception 'PRUEBA CB1 · 6a: anon la ejecuta.'; end if;
  if has_function_privilege('anon', 'public.conta_cobro_comprobar_ficha(uuid, text, uuid)', 'execute') then raise exception 'PRUEBA CB1 · 6b: anon ejecuta la de la ficha.'; end if;
  if has_function_privilege('authenticated', 'public._conta_cobro_comprobar_filas(uuid, text, uuid)', 'execute') then raise exception 'PRUEBA CB1 · 6c: el cálculo interno es ejecutable.'; end if;
  if not has_function_privilege('service_role', 'public.conta_cobro_comprobar(uuid, text)', 'execute') then raise exception 'PRUEBA CB1 · 6d: el servidor no la ejecuta.'; end if;
  -- Sin sesión de la cuenta ni servidor: «Esa empresa no está».
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin perform public.conta_cobro_comprobar(e, '2027-01'); ok := false; exception when no_data_found then ok := true; end;
  if not ok then raise exception 'PRUEBA CB1 · 6e: la lee quien no es de la cuenta.'; end if;
  raise notice 'PRUEBA CB1: todo bien.';
end $$;
rollback;

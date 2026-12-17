-- supabase/staging/sql/20261217_5hctz5_cobro_otra_empresa_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261217T1100_5hctz5_cobro_otra_empresa, que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo nuevo y lo cambiado:
-- public.conta_cobro_otra_empresa(uuid,uuid,uuid,text[]) y public.conta_cruce_otra_empresa(uuid).
--
-- En la cuenta del núcleo (semilla K02): el banco es de la gestoría (e3) y las cuotas de GoCardless, de la otra empresa
-- (e2). Clientes inventados (T11). Por sus CAMINOS:
--   1. Equis paga 247,80 € al banco de e3 por dos cuotas de e2 de 74,20 y 21,20 y por deuda de antes: el cruce automático
--      no lo casa (no suma justo); la persona lo casa desde «Cobrado por otra vía»: las dos, pagadas, con movimiento y persona.
--   2. Otra pasada del cruce automático no lo quita ni lo reparte.
--   3. Lo que no se puede: cuotas que no caben, ya pagadas, de otro cliente, un movimiento sin casar o de la misma empresa.
--   4. Lo que el cruce automático puso con un movimiento pasa a ser de la persona si ella lo elige.
--   5. Otra cuenta no puede.
--   6. La vuelta atrás: fuera la función, el cruce como el de la 1725 y lo de la persona sigue pagado (sin movimiento).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA 5hctz5: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cobro_otra_empresa(uuid,uuid,uuid,text[])') is null then raise exception 'PRUEBA 5hctz5 · 0: falta la 1100 delante.'; end if;
  if not exists (select 1 from public.bank_statement where id = 'c0e20000-0000-4000-8000-0000000000b1') then
    raise exception 'PRUEBA 5hctz5 · 0: falta el extracto del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

create temp table _cr (clave text primary key, v text) on commit drop;
grant select, insert, update on _cr to authenticated, anon, service_role;

do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v_banco uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v_gc uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  x uuid; y uuid; m uuid;
begin
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente 5HC Equis', 'B00000646') returning id into x;
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente 5HC Ye', 'B00000653') returning id into y;
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, party_id) values (v_gc, 'CU-5HC-X', a, x), (v_gc, 'CU-5HC-Y', a, y);
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id) values (v_gc, 'MD-5HC-X', a, 'CU-5HC-X'), (v_gc, 'MD-5HC-Y', a, 'CU-5HC-Y');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, importe, fecha, devuelto_el) values
    (v_gc, 'PM-5HC-X1', a, 'MD-5HC-X', 'failed', 74.20, '2026-11-04', '2026-11-10'),
    (v_gc, 'PM-5HC-X2', a, 'MD-5HC-X', 'failed', 21.20, '2026-11-04', '2026-11-10'),
    (v_gc, 'PM-5HC-X3', a, 'MD-5HC-X', 'failed', 300.00, '2026-11-20', '2026-11-25'),
    (v_gc, 'PM-5HC-X4', a, 'MD-5HC-X', 'confirmed', 74.20, '2026-12-04', null),
    (v_gc, 'PM-5HC-Y1', a, 'MD-5HC-Y', 'failed', 84.80, '2026-11-04', '2026-11-06');
  -- El cobro de Equis en el banco de la gestoría: casado a Equis (lo decidió una persona y pasó K14), todo cobro del mes.
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint, bank_concept)
    values (a, v_banco, 'c0e20000-0000-4000-8000-0000000000b0', 'c0e20000-0000-4000-8000-0000000000b1', '2026-12-04', '2026-12-04', 247.80, '5hc-x', '5hc-x', 'TRANSFER INMEDIATA PRUEBA 5HC') returning id into m;
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id, recargo, cobro)
    values (m, a, v_banco, '2026-12-04', 247.80, 'transferencia', 'casado', 'Lo confirmó una persona', '2026-12-01', 'k14f-1', x, 0, 247.80);
  insert into _cr values ('x', x::text), ('y', y::text), ('mx', m::text);
  -- Un movimiento sin casar (por confirmar) y otro de Ye que el cruce automático casa justo.
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint, bank_concept)
    values (a, v_banco, 'c0e20000-0000-4000-8000-0000000000b0', 'c0e20000-0000-4000-8000-0000000000b1', '2026-12-05', '2026-12-05', 95.40, '5hc-p', '5hc-p', 'TRANSFERENCIA SIN CASAR 5HC') returning id into m;
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id, recargo, cobro)
    values (m, a, v_banco, '2026-12-05', 95.40, 'transferencia', 'por_confirmar', 'Trae justo lo que debe', '2026-12-01', 'k14f-1', null, 0, 0);
  insert into _cr values ('mp', m::text);
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint, bank_concept)
    values (a, v_banco, 'c0e20000-0000-4000-8000-0000000000b0', 'c0e20000-0000-4000-8000-0000000000b1', '2026-11-29', '2026-11-29', 86.80, '5hc-y', '5hc-y', 'TRASPASO 5HC YE') returning id into m;
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id, recargo, cobro)
    values (m, a, v_banco, '2026-11-29', 86.80, 'traspaso', 'casado', 'El que paga', '2026-11-01', 'k14f-1', y, 0, 86.80);
  insert into _cr values ('my', m::text);
end $$;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- ── 1 · Lo casa una persona ──────────────────────────────────────────────────
do $$
declare r jsonb; e2 uuid := 'c0e20000-0000-4000-8000-0000000000e2'; mx uuid := (select v::uuid from _cr where clave = 'mx'); x uuid := (select v::uuid from _cr where clave = 'x');
begin
  r := public.conta_cruce_otra_empresa('c0e20000-0000-4000-8000-0000000000e3');
  if exists (select 1 from public.conta_gc_cobro_otra_via where gc_id like 'PM-5HC-X%') then raise exception 'PRUEBA 5hctz5 · 1: el cruce automático ha casado lo que no suma justo.'; end if;
  r := public.conta_cobro_otra_empresa(e2, mx, x, array['PM-5HC-X1', 'PM-5HC-X2']);
  if (r->>'cuotas')::int <> 2 or (r->>'cent')::int <> 9540 then raise exception 'PRUEBA 5hctz5 · 1: dice %.', r; end if;
  if (select count(*) from public.conta_gc_cobro_otra_via where company_id = e2 and gc_id in ('PM-5HC-X1', 'PM-5HC-X2') and movement_id = mx
        and quien = 'c0e20000-0000-4000-8000-0000000000e1' and fecha = '2026-12-04' and via = 'transferencia') <> 2 then
    raise exception 'PRUEBA 5hctz5 · 1: las dos cuotas no están pagadas por la persona con el movimiento.';
  end if;
  raise notice 'PRUEBA 5hctz5 · 1: %', r->>'frase';
end $$;
reset role;
do $$ begin
  if (select por from public._conta_cuota_devuelta_pagada('c0e20000-0000-4000-8000-0000000000e2', 'PM-5HC-X1')) is distinct from 'otra_via' then raise exception 'PRUEBA 5hctz5 · 1: la A19b no la da por pagada.'; end if;
end $$;
set local role authenticated;

-- ── 2 · Otra pasada del cruce automático ─────────────────────────────────────
do $$
declare r jsonb;
begin
  r := public.conta_cruce_otra_empresa('c0e20000-0000-4000-8000-0000000000e3');
  if (r->>'quitadas')::int <> 0 then raise exception 'PRUEBA 5hctz5 · 2: el cruce quita lo de la persona: %.', r; end if;
  if (select count(*) from public.conta_gc_cobro_otra_via where gc_id in ('PM-5HC-X1', 'PM-5HC-X2') and quien is not null) <> 2 then raise exception 'PRUEBA 5hctz5 · 2: falta lo de la persona.'; end if;
  if exists (select 1 from public.conta_gc_cobro_otra_via where gc_id = 'PM-5HC-X3') then raise exception 'PRUEBA 5hctz5 · 2: el cruce ha repartido el cobro de la persona.'; end if;
  raise notice 'PRUEBA 5hctz5 · 2: otra pasada deja lo de la persona (%).', r->>'frase';
end $$;

-- ── 3 · Lo que no se puede ───────────────────────────────────────────────────
do $$
declare e2 uuid := 'c0e20000-0000-4000-8000-0000000000e2'; e3 uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  mx uuid := (select v::uuid from _cr where clave = 'mx'); mp uuid := (select v::uuid from _cr where clave = 'mp');
  x uuid := (select v::uuid from _cr where clave = 'x'); y uuid := (select v::uuid from _cr where clave = 'y');
  casos text[] := '{}'; msg text;
begin
  -- No cabe: quedan 152,40 libres y la cuota es de 300,00.
  begin perform public.conta_cobro_otra_empresa(e2, mx, x, array['PM-5HC-X3']); exception when sqlstate '22023' then get stacked diagnostics msg = message_text; casos := casos || 'no cabe'::text; end;
  -- Ya pagada (por la persona, con el mismo movimiento cuenta como suya; con otro, no).
  begin perform public.conta_cobro_otra_empresa(e2, (select v::uuid from _cr where clave = 'my'), y, array['PM-5HC-X1']); exception when sqlstate '22023' then casos := casos || 'otro cliente'::text; end;
  -- Cobrada en GoCardless: no está devuelta.
  begin perform public.conta_cobro_otra_empresa(e2, mx, x, array['PM-5HC-X4']); exception when sqlstate '22023' then casos := casos || 'no devuelta'::text; end;
  -- El movimiento sin casar.
  begin perform public.conta_cobro_otra_empresa(e2, mp, x, array['PM-5HC-X3']); exception when sqlstate '22023' then casos := casos || 'sin casar'::text; end;
  -- La misma empresa.
  begin perform public.conta_cobro_otra_empresa(e3, mx, x, array['PM-5HC-X1']); exception when sqlstate '22023' then casos := casos || 'misma'::text; end;
  if cardinality(casos) <> 5 then raise exception 'PRUEBA 5hctz5 · 3: solo frena %.', casos; end if;
  raise notice 'PRUEBA 5hctz5 · 3: frena los cinco casos («%»).', msg;
end $$;

-- ── 4 · Lo del cruce automático pasa a ser de la persona ─────────────────────
do $$
declare e2 uuid := 'c0e20000-0000-4000-8000-0000000000e2'; my uuid := (select v::uuid from _cr where clave = 'my'); y uuid := (select v::uuid from _cr where clave = 'y');
begin
  if not exists (select 1 from public.conta_gc_cobro_otra_via where gc_id = 'PM-5HC-Y1' and movement_id = my and quien is null) then
    raise exception 'PRUEBA 5hctz5 · 4: el cruce automático no había casado a Ye (86,80 = 84,80 + 2,00).';
  end if;
  perform public.conta_cobro_otra_empresa(e2, my, y, array['PM-5HC-Y1']);
  if not exists (select 1 from public.conta_gc_cobro_otra_via where gc_id = 'PM-5HC-Y1' and movement_id = my and quien is not null) then
    raise exception 'PRUEBA 5hctz5 · 4: no ha pasado a la persona.';
  end if;
  raise notice 'PRUEBA 5hctz5 · 4: lo del cruce automático, ya de la persona.';
end $$;

-- ── 5 · Otra cuenta ──────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000dead","role":"authenticated"}', true);
do $$
declare ok boolean := false;
begin
  begin perform public.conta_cobro_otra_empresa('c0e20000-0000-4000-8000-0000000000e2', (select v::uuid from _cr where clave = 'mx'), (select v::uuid from _cr where clave = 'x'), array['PM-5HC-X3']);
  exception when sqlstate 'P0002' or sqlstate '42501' then ok := true; end;
  if not ok then raise exception 'PRUEBA 5hctz5 · 5: otra cuenta puede.'; end if;
  raise notice 'PRUEBA 5hctz5 · 5: otra cuenta no puede.';
end $$;
reset role;

-- ── 6 · La vuelta atrás ──────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
\i supabase/vuelta-atras/20261217T1100_5hctz5_cobro_otra_empresa.down.sql
do $$ begin
  if to_regprocedure('public.conta_cobro_otra_empresa(uuid,uuid,uuid,text[])') is not null then raise exception 'PRUEBA 5hctz5 · 6: la función sigue.'; end if;
  if (select count(*) from public.conta_gc_cobro_otra_via where gc_id in ('PM-5HC-X1', 'PM-5HC-X2', 'PM-5HC-Y1') and movement_id is null and quien is not null) <> 3 then
    raise exception 'PRUEBA 5hctz5 · 6: lo de la persona no sigue pagado sin movimiento.';
  end if;
  perform public.conta_cruce_otra_empresa('c0e20000-0000-4000-8000-0000000000e3');
  if position('quien is null' in (select prosrc from pg_proc where oid = 'public.conta_cruce_otra_empresa(uuid)'::regprocedure)) > 0 then
    raise exception 'PRUEBA 5hctz5 · 6: el cruce no ha vuelto a la 1725.';
  end if;
  raise notice 'PRUEBA 5hctz5 · 6: la vuelta atrás quita la función y deja lo de la persona pagado.';
end $$;

rollback;

-- supabase/staging/sql/20261210_e9b5_recibo_pagado_por_el_banco_prueba.sql
--
-- SOLO STAGING. Prueba de la E9b · paso 5 (20261210T2245_e9b5_recibo_pagado_por_el_banco), con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. Lo que cambia: public.conta_recibos_control_igualar(uuid,text).
-- Sobre datos inventados (todo de ceros, T11), una cuenta y una empresa nuevas con tres clientes, en diciembre de 2026:
--   C1 · una cuota devuelta (72,60 €) que K14 casa con una entrada del banco de 74,60 € (cuota y recargo);
--   C2 · una cuota devuelta (36,30 €) sin ningún pago;
--   C3 · dos cuotas devueltas (50,00 € y 22,60 €) y el banco paga solo la primera (pago parcial).
--   0. Con la función de antes, como lo deja hoy la lectura de la noche: los tres, «devuelto» (el fallo).
--   1. Con la nueva: C1 pasa a PAGADO, con el día y la vía en su línea y en su historial; C2 y C3 siguen devueltos, sin
--      cambiar ninguna cifra de ninguno.
--   2. Volver a igualar (la noche siguiente) no cambia nada ni apunta nada.
--   3. K14 descasa la entrada de C1: vuelve a devuelto.
--   4. Noviembre, como estaba: la misma cuota de C2 en noviembre, igualada con las dos funciones, da lo mismo.
--   5. La vuelta atrás: la función de antes (el mismo md5) y fuera la de la vía en palabras.
-- Desde la rama, la 2245 ya llega pasada (va antes en el manifiesto): la prueba vuelve primero a la de antes.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA E9B5: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_recibos_control_igualar(uuid,text)') is null or to_regprocedure('public._conta_cuota_devuelta_pagada(uuid,text)') is null then
    raise exception 'PRUEBA E9B5: faltan la A19 (conta_recibos_control_igualar) o la A19b (_conta_cuota_devuelta_pagada).';
  end if;
end $$;
set local statement_timeout = '120s';
-- Desde la rama, el workflow pasa la 2245 (antes en el manifiesto) en la misma transacción: para probar el «antes», se
-- vuelve a la función de antes desde su respaldo (y el \i de abajo la vuelve a poner). En la base local no hace falta.
do $$ begin
  if exists (select 1 from public.funcion_respaldo where firma = 'public.conta_recibos_control_igualar(uuid,text)' and migracion = '20261210T2245_e9b5_recibo_pagado_por_el_banco') then
    perform public._restaurar_funcion('public.conta_recibos_control_igualar(uuid,text)', '20261210T2245_e9b5_recibo_pagado_por_el_banco');
  end if;
end $$;
create temp table e9b5_antes on commit drop as
  select md5(prosrc) cuerpo from pg_proc where oid = 'public.conta_recibos_control_igualar(uuid,text)'::regprocedure;

-- Lo inventado (dentro del ROLLBACK), sin los disparadores de alta de cuenta.
set local session_replication_role = replica;
insert into public.accounts (id, name, slug) values ('e9b50000-0000-4000-8000-0000000000c1', 'Cuenta E9b5 de Prueba', 'e9b5-prueba-cuenta');
insert into public.company (id, account_id, legal_name, tax_id) values
  ('e9b50000-0000-4000-8000-000000000011', 'e9b50000-0000-4000-8000-0000000000c1', 'GESTORIA E9B5 DE PRUEBA SL', 'B00000000');
insert into public.party (id, account_id, name, tax_id) values
  ('e9b50000-0000-4000-8000-0000000000a1', 'e9b50000-0000-4000-8000-0000000000c1', 'CLIENTE UNO INVENTADO SL', 'B00000001'),
  ('e9b50000-0000-4000-8000-0000000000a2', 'e9b50000-0000-4000-8000-0000000000c1', 'CLIENTE DOS INVENTADO SL', 'B00000002'),
  ('e9b50000-0000-4000-8000-0000000000a3', 'e9b50000-0000-4000-8000-0000000000c1', 'CLIENTE TRES INVENTADO SL', 'B00000003');
insert into public.conta_gc_mandato (account_id, company_id, gc_id, gc_cliente_id) values
  ('e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', 'MD-E9B5-1', 'CU-E9B5-1'),
  ('e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', 'MD-E9B5-2', 'CU-E9B5-2'),
  ('e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', 'MD-E9B5-3', 'CU-E9B5-3');
insert into public.conta_cobro_cliente (account_id, company_id, party_id, gc_cliente_id) values
  ('e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', 'e9b50000-0000-4000-8000-0000000000a1', 'CU-E9B5-1'),
  ('e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', 'e9b50000-0000-4000-8000-0000000000a2', 'CU-E9B5-2'),
  ('e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', 'e9b50000-0000-4000-8000-0000000000a3', 'CU-E9B5-3');
insert into public.conta_gc_cobro (account_id, company_id, gc_id, mandato_gc_id, estado, fecha, importe, descripcion, motivo_es, causa) values
  ('e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', 'PM-E9B5-1', 'MD-E9B5-1', 'failed', date '2026-12-02', 72.60, 'GESTORIA MENSUAL', 'Sin saldo en la cuenta', 'insufficient_funds'),
  ('e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', 'PM-E9B5-2', 'MD-E9B5-2', 'failed', date '2026-12-02', 36.30, 'GESTORIA MENSUAL', 'Sin saldo en la cuenta', 'insufficient_funds'),
  ('e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', 'PM-E9B5-3A', 'MD-E9B5-3', 'failed', date '2026-12-02', 50.00, 'GESTORIA MENSUAL', 'Sin saldo en la cuenta', 'insufficient_funds'),
  ('e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', 'PM-E9B5-3B', 'MD-E9B5-3', 'failed', date '2026-12-03', 22.60, 'NOMINAS', 'Sin saldo en la cuenta', 'insufficient_funds'),
  -- Noviembre (paso 4): la misma clase de cuota, de C2, sin pago.
  ('e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', 'PM-E9B5-N2', 'MD-E9B5-2', 'failed', date '2026-11-02', 36.30, 'GESTORIA MENSUAL', 'Sin saldo en la cuenta', 'insufficient_funds');
insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint, bank_concept) values
  ('e9b50000-0000-4000-8000-0000000000d1', 'e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', 'e9b50000-0000-4000-8000-0000000000e1',
   'e9b50000-0000-4000-8000-0000000000e2', date '2026-12-09', date '2026-12-09', 74.60, 'e9b5-1', 'e9b5-1', 'TRANSFERENCIA, UNO INVENTADO, Recibo'),
  ('e9b50000-0000-4000-8000-0000000000d3', 'e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', 'e9b50000-0000-4000-8000-0000000000e1',
   'e9b50000-0000-4000-8000-0000000000e2', date '2026-12-08', date '2026-12-08', 52.00, 'e9b5-3', 'e9b5-3', 'TRANSFERENCIA, TRES INVENTADO, Recibo');
-- Lo que deja K14 al casar: C1, su cuota entera con recargo; C3, solo la primera de sus dos cuotas.
insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, party_id, porque, recargo, cobro, mes, motor, calculado_en) values
  ('e9b50000-0000-4000-8000-0000000000d1', 'e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', date '2026-12-09', 74.60, 'transferencia', 'casado',
   'e9b50000-0000-4000-8000-0000000000a1', 'Lo ha dicho una persona', 2, 0, date '2026-12-01', 'k14-prueba', now()),
  ('e9b50000-0000-4000-8000-0000000000d3', 'e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', date '2026-12-08', 52.00, 'transferencia', 'casado',
   'e9b50000-0000-4000-8000-0000000000a3', 'Lo ha dicho una persona', 2, 0, date '2026-12-01', 'k14-prueba', now());
insert into public.conta_banco_cobro_recibo (account_id, company_id, movement_id, gc_id, importe) values
  ('e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', 'e9b50000-0000-4000-8000-0000000000d1', 'PM-E9B5-1', 72.60),
  ('e9b50000-0000-4000-8000-0000000000c1', 'e9b50000-0000-4000-8000-000000000011', 'e9b50000-0000-4000-8000-0000000000d3', 'PM-E9B5-3A', 50.00);
set local session_replication_role = origin;
select set_config('request.jwt.claims', '{"role": "service_role"}', true);

-- 0 · Con la función de antes: los tres, devueltos (el fallo) ───────────────────────────────────────────────────────────
select public.conta_recibos_control_igualar('e9b50000-0000-4000-8000-000000000011', '2026-12');
select public.conta_recibos_control_igualar('e9b50000-0000-4000-8000-000000000011', '2026-11');
create temp table e9b5_nov on commit drop as
  select party_id, estado, previsto_cent, mandado_cent, cobrado_cent, devuelto_cent, lineas from public.conta_recibo_control
   where company_id = 'e9b50000-0000-4000-8000-000000000011' and mes = '2026-11';
create temp table e9b5_cifras on commit drop as
  select party_id, previsto_cent, mandado_cent, cobrado_cent, devuelto_cent, arrastrado_cent, recargo_cent, sin_cargo, devuelto_el, cobrado_el, forma_pago
    from public.conta_recibo_control where company_id = 'e9b50000-0000-4000-8000-000000000011' and mes = '2026-12';
do $$
declare n int;
begin
  select count(*) into n from public.conta_recibo_control where company_id = 'e9b50000-0000-4000-8000-000000000011' and mes = '2026-12' and estado = 'devuelto';
  if n <> 3 then raise exception 'PRUEBA E9B5 0: con la función de antes, los tres de diciembre devueltos, y salen %.', n; end if;
end $$;

-- 1 · Con la nueva ─────────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/migrations/20261210T2245_e9b5_recibo_pagado_por_el_banco.sql
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
do $$
declare r jsonb; v public.conta_recibo_control; l jsonb; e record; n int;
begin
  r := public.conta_recibos_control_igualar('e9b50000-0000-4000-8000-000000000011', '2026-12');
  if (r->>'cambiados')::int <> 1 then raise exception 'PRUEBA E9B5 1a: cambia de estado solo C1, y dice: %', r; end if;
  -- C1 · devuelto + pago por el banco → pagado, con el día y la vía en su línea y en su historial
  select * into v from public.conta_recibo_control where company_id = 'e9b50000-0000-4000-8000-000000000011' and mes = '2026-12' and party_id = 'e9b50000-0000-4000-8000-0000000000a1';
  if v.estado <> 'pagado' then raise exception 'PRUEBA E9B5 1b: C1, devuelto y pagado por el banco, está %.', v.estado; end if;
  select x into l from jsonb_array_elements(v.lineas) x where x->>'id' = 'PM-E9B5-1';
  if l->>'clase' <> 'devuelto' or l->>'pagado_el' <> '2026-12-09' or l->>'pagado_via' <> 'transferencia' then raise exception 'PRUEBA E9B5 1c: C1, la línea de la cuota: %', l; end if;
  -- (cuando es el de la transacción, igual para todos: se busca el cambio a pagado, que tiene que ser uno solo)
  select count(*) into n from public.conta_recibo_control_evento where recibo_id = v.id and a = 'pagado';
  if n <> 1 then raise exception 'PRUEBA E9B5 1d: C1, un solo paso a pagado en su historial, y hay %.', n; end if;
  select * into e from public.conta_recibo_control_evento where recibo_id = v.id and a = 'pagado';
  if e.de <> 'devuelto' or e.a <> 'pagado' or e.texto <> 'Pasa de Devuelto a Pagado: lo devuelto lo pagó por transferencia el 09/12/2026.' then
    raise exception 'PRUEBA E9B5 1d: C1, su historial: % → %: %', e.de, e.a, e.texto;
  end if;
  -- C2 · devuelto sin pago → sigue devuelto
  select * into v from public.conta_recibo_control where company_id = 'e9b50000-0000-4000-8000-000000000011' and mes = '2026-12' and party_id = 'e9b50000-0000-4000-8000-0000000000a2';
  if v.estado <> 'devuelto' then raise exception 'PRUEBA E9B5 1e: C2, sin pago, está %.', v.estado; end if;
  -- C3 · pago parcial (una de dos) → sigue devuelto, con la pagada marcada y la otra no
  select * into v from public.conta_recibo_control where company_id = 'e9b50000-0000-4000-8000-000000000011' and mes = '2026-12' and party_id = 'e9b50000-0000-4000-8000-0000000000a3';
  if v.estado <> 'devuelto' then raise exception 'PRUEBA E9B5 1f: C3, con una de sus dos cuotas pagada, está %.', v.estado; end if;
  select count(*) into n from jsonb_array_elements(v.lineas) x where x->>'clase' = 'devuelto' and x ? 'pagado_el';
  if n <> 1 then raise exception 'PRUEBA E9B5 1g: C3, una sola cuota con su pago: %', v.lineas; end if;
  -- Ninguna cifra cambia: solo el estado
  select count(*) into n from public.conta_recibo_control r join e9b5_cifras c using (party_id)
   where r.company_id = 'e9b50000-0000-4000-8000-000000000011' and r.mes = '2026-12'
     and (r.previsto_cent, r.mandado_cent, r.cobrado_cent, r.devuelto_cent, r.arrastrado_cent, r.recargo_cent, r.sin_cargo, r.devuelto_el, r.cobrado_el, r.forma_pago)
         is not distinct from (c.previsto_cent, c.mandado_cent, c.cobrado_cent, c.devuelto_cent, c.arrastrado_cent, c.recargo_cent, c.sin_cargo, c.devuelto_el, c.cobrado_el, c.forma_pago);
  if n <> 3 then raise exception 'PRUEBA E9B5 1h: las cifras de los tres no cambian, y cambian en %.', 3 - n; end if;
end $$;

-- 2 · La noche siguiente no cambia nada ─────────────────────────────────────────────────────────────────────────────────
do $$
declare r jsonb; antes jsonb; despues jsonb; ev int; ev2 int;
begin
  select jsonb_agg(to_jsonb(x) - 'igualado_at' order by x.id) into antes from public.conta_recibo_control x where x.company_id = 'e9b50000-0000-4000-8000-000000000011';
  select count(*) into ev from public.conta_recibo_control_evento where company_id = 'e9b50000-0000-4000-8000-000000000011';
  r := public.conta_recibos_control_igualar('e9b50000-0000-4000-8000-000000000011', '2026-12');
  select jsonb_agg(to_jsonb(x) - 'igualado_at' order by x.id) into despues from public.conta_recibo_control x where x.company_id = 'e9b50000-0000-4000-8000-000000000011';
  select count(*) into ev2 from public.conta_recibo_control_evento where company_id = 'e9b50000-0000-4000-8000-000000000011';
  if antes is distinct from despues or ev <> ev2 or (r->>'cambiados')::int <> 0 then raise exception 'PRUEBA E9B5 2: otra pasada cambia algo (% eventos → %): %', ev, ev2, r; end if;
end $$;

-- 3 · K14 descasa la entrada de C1: vuelve a devuelto ──────────────────────────────────────────────────────────────────
delete from public.conta_banco_cobro_recibo where movement_id = 'e9b50000-0000-4000-8000-0000000000d1';
update public.conta_banco_cobro set estado = 'por_confirmar' where movement_id = 'e9b50000-0000-4000-8000-0000000000d1';
do $$
declare v public.conta_recibo_control;
begin
  perform public.conta_recibos_control_igualar('e9b50000-0000-4000-8000-000000000011', '2026-12');
  select * into v from public.conta_recibo_control where company_id = 'e9b50000-0000-4000-8000-000000000011' and mes = '2026-12' and party_id = 'e9b50000-0000-4000-8000-0000000000a1';
  if v.estado <> 'devuelto' then raise exception 'PRUEBA E9B5 3: C1, sin el pago, está %.', v.estado; end if;
end $$;

-- 4 · Noviembre, como estaba ─────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare n int;
begin
  perform public.conta_recibos_control_igualar('e9b50000-0000-4000-8000-000000000011', '2026-11');
  select count(*) into n from public.conta_recibo_control r join e9b5_nov v using (party_id)
   where r.company_id = 'e9b50000-0000-4000-8000-000000000011' and r.mes = '2026-11'
     and (r.estado, r.previsto_cent, r.mandado_cent, r.cobrado_cent, r.devuelto_cent, r.lineas) is not distinct from (v.estado, v.previsto_cent, v.mandado_cent, v.cobrado_cent, v.devuelto_cent, v.lineas);
  if n <> (select count(*) from e9b5_nov) or n = 0 then raise exception 'PRUEBA E9B5 4: noviembre ha cambiado (% de %).', n, (select count(*) from e9b5_nov); end if;
end $$;
select set_config('request.jwt.claims', '', true);

-- 5 · La vuelta atrás ──────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261210T2245_e9b5_recibo_pagado_por_el_banco.down.sql
do $$ begin
  if (select md5(prosrc) from pg_proc where oid = 'public.conta_recibos_control_igualar(uuid,text)'::regprocedure) <> (select cuerpo from e9b5_antes) then
    raise exception 'PRUEBA E9B5 5a: la función de igualar no ha vuelto a la de antes.';
  end if;
  if to_regprocedure('public._conta_recibo_via_en_palabras(text)') is not null then raise exception 'PRUEBA E9B5 5b: la vía en palabras sigue.'; end if;
end $$;

select 'PRUEBA E9B5: bien' resultado;
rollback;

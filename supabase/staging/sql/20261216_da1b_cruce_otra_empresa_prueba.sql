-- supabase/staging/sql/20261216_da1b_cruce_otra_empresa_prueba.sql
--
-- SOLO STAGING. Prueba del DA1b (20261216T1725_da1b_cruce_otra_empresa), que el ensayo de staging pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo nuevo: public.conta_cruce_otra_empresa(uuid)
-- y la columna movement_id de public.conta_gc_cobro_otra_via.
--
-- En la cuenta del núcleo (semilla K02): el banco es de la gestoría (e3) y las cuotas de GoCardless, de la otra empresa
-- (e2). Tres clientes inventados (T11). Por sus CAMINOS:
--   1. X paga 284,00 € al banco de e3 el 12/11 por sus dos cuotas de e2 devueltas el 11/11 (159,00 + 121,00 + 2 × 2,00):
--      las dos quedan pagadas en e2 «por otra vía», con el movimiento. Y (100,00 € por una de 84,80) y Z (pagó antes de
--      que se devolviera) no se tocan.
--   2. Lo apuntado a mano no se toca, y otra pasada no pone nada nuevo.
--   3. Si el cobro de X deja de estar casado, lo del cruce se quita.
--   4. Otra cuenta no lo lanza.
--   5. La vuelta atrás quita la función, la columna y lo que puso el cruce.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA DA1b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cruce_otra_empresa(uuid)') is null then raise exception 'PRUEBA DA1b · 0: falta la 1725 delante.'; end if;
  if not exists (select 1 from public.bank_statement where id = 'c0e20000-0000-4000-8000-0000000000b1') then
    raise exception 'PRUEBA DA1b · 0: falta el extracto del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

create temp table _cr (clave text primary key, v text) on commit drop;
grant select, insert, update on _cr to authenticated, anon, service_role;

do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v_banco uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v_gc uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  x uuid; y uuid; z uuid; m uuid;
begin
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente DA1b Equis', 'B00000612') returning id into x;
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente DA1b Ye', 'B00000620') returning id into y;
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente DA1b Zeta', 'B00000638') returning id into z;
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, party_id) values (v_gc, 'CU-DA1B-X', a, x), (v_gc, 'CU-DA1B-Y', a, y), (v_gc, 'CU-DA1B-Z', a, z);
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id) values (v_gc, 'MD-DA1B-X', a, 'CU-DA1B-X'), (v_gc, 'MD-DA1B-Y', a, 'CU-DA1B-Y'), (v_gc, 'MD-DA1B-Z', a, 'CU-DA1B-Z');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, importe, fecha, devuelto_el) values
    (v_gc, 'PM-DA1B-X1', a, 'MD-DA1B-X', 'failed', 159.00, '2026-11-04', '2026-11-11'),
    (v_gc, 'PM-DA1B-X2', a, 'MD-DA1B-X', 'failed', 121.00, '2026-11-04', '2026-11-11'),
    (v_gc, 'PM-DA1B-X3', a, 'MD-DA1B-X', 'failed', 159.00, '2026-12-04', '2026-12-11'),
    (v_gc, 'PM-DA1B-Y1', a, 'MD-DA1B-Y', 'failed', 84.80, '2026-11-04', '2026-11-06'),
    (v_gc, 'PM-DA1B-Y2', a, 'MD-DA1B-Y', 'failed', 24.20, '2026-11-04', '2026-11-06'),
    (v_gc, 'PM-DA1B-Z1', a, 'MD-DA1B-Z', 'failed', 50.00, '2026-11-04', '2026-11-20');
  -- Los cobros del banco de la gestoría, casados por K14 como cobro del mes.
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint, bank_concept)
    values (a, v_banco, 'c0e20000-0000-4000-8000-0000000000b0', 'c0e20000-0000-4000-8000-0000000000b1', '2026-11-12', '2026-11-12', 284.00, 'da1b-x', 'da1b-x', 'TRANSFERENCIA CLIENTE DA1B EQUIS') returning id into m;
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id, recargo, cobro)
    values (m, a, v_banco, '2026-11-12', 284.00, 'transferencia', 'casado', 'El que paga', '2026-11-01', 'k14f-1', x, 0, 284.00);
  insert into _cr values ('x', x::text), ('mx', m::text);
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint, bank_concept)
    values (a, v_banco, 'c0e20000-0000-4000-8000-0000000000b0', 'c0e20000-0000-4000-8000-0000000000b1', '2026-11-29', '2026-11-29', 100.00, 'da1b-y', 'da1b-y', 'TRASPASO') returning id into m;
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id, recargo, cobro)
    values (m, a, v_banco, '2026-11-29', 100.00, 'traspaso', 'casado', 'Lo confirmó una persona', '2026-11-01', 'k14f-1', y, 0, 100.00);
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint, bank_concept)
    values (a, v_banco, 'c0e20000-0000-4000-8000-0000000000b0', 'c0e20000-0000-4000-8000-0000000000b1', '2026-11-15', '2026-11-15', 50.00, 'da1b-z', 'da1b-z', 'TRANSFERENCIA CLIENTE DA1B ZETA') returning id into m;
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id, recargo, cobro)
    values (m, a, v_banco, '2026-11-15', 50.00, 'transferencia', 'casado', 'El que paga', '2026-11-01', 'k14f-1', z, 0, 50.00);
  -- Lo apuntado a mano por una persona (sin movimiento): la segunda de Y.
  insert into public.conta_gc_cobro_otra_via (company_id, gc_id, account_id, via, fecha, nota, quien_name) values (v_gc, 'PM-DA1B-Y2', a, 'efectivo', '2026-11-30', 'En la oficina', 'Persona de Prueba');
end $$;

-- ── 1 · El cruce ─────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.conta_cruce_otra_empresa('c0e20000-0000-4000-8000-0000000000e3');
  if (r->>'nuevas')::int <> 2 or (r->>'cuotas')::int <> 2 then raise exception 'PRUEBA DA1b · 1: el cruce dice %.', r; end if;
  insert into _cr values ('frase', r->>'frase');
end $$;
reset role;
do $$
declare v_gc uuid := 'c0e20000-0000-4000-8000-0000000000e2'; n int;
begin
  select count(*) into n from public.conta_gc_cobro_otra_via
   where company_id = v_gc and gc_id in ('PM-DA1B-X1', 'PM-DA1B-X2') and movement_id = (select v::uuid from _cr where clave = 'mx') and fecha = '2026-11-12' and quien_name = 'Cruce del banco';
  if n <> 2 then raise exception 'PRUEBA DA1b · 1: las dos de X no están pagadas por el cruce (%).', n; end if;
  if (select por from public._conta_cuota_devuelta_pagada(v_gc, 'PM-DA1B-X1')) is distinct from 'otra_via' then raise exception 'PRUEBA DA1b · 1: la A19b no la da por pagada.'; end if;
  if exists (select 1 from public.conta_gc_cobro_otra_via where company_id = v_gc and gc_id in ('PM-DA1B-X3', 'PM-DA1B-Y1', 'PM-DA1B-Z1')) then
    raise exception 'PRUEBA DA1b · 1: ha tocado lo que no encaja (diciembre de X, Y o Z).';
  end if;
  raise notice 'PRUEBA DA1b · 1: las dos cuotas de X, pagadas por el cobro de 284,00 €; Y y Z, sin tocar (%).', (select v from _cr where clave = 'frase');
end $$;

-- ── 2 · Lo de una persona y otra pasada ──────────────────────────────────────
do $$
declare r jsonb;
begin
  r := public.conta_cruce_otra_empresa('c0e20000-0000-4000-8000-0000000000e3');
  if (r->>'nuevas')::int <> 0 or (r->>'quitadas')::int <> 0 then raise exception 'PRUEBA DA1b · 2: otra pasada cambia cosas: %.', r; end if;
  if not exists (select 1 from public.conta_gc_cobro_otra_via where gc_id = 'PM-DA1B-Y2' and via = 'efectivo' and movement_id is null) then
    raise exception 'PRUEBA DA1b · 2: se ha tocado lo apuntado a mano.';
  end if;
  raise notice 'PRUEBA DA1b · 2: otra pasada no cambia nada y lo apuntado a mano sigue.';
end $$;

-- ── 3 · Si el cobro se descasa ───────────────────────────────────────────────
update public.conta_banco_cobro set estado = 'por_confirmar' where movement_id = (select v::uuid from _cr where clave = 'mx');
do $$
declare r jsonb;
begin
  r := public.conta_cruce_otra_empresa('c0e20000-0000-4000-8000-0000000000e3');
  if (r->>'quitadas')::int <> 2 then raise exception 'PRUEBA DA1b · 3: el cruce dice %.', r; end if;
  if exists (select 1 from public.conta_gc_cobro_otra_via where gc_id in ('PM-DA1B-X1', 'PM-DA1B-X2')) then raise exception 'PRUEBA DA1b · 3: siguen pagadas.'; end if;
  raise notice 'PRUEBA DA1b · 3: descasado el cobro, sus dos cuotas vuelven a deberse.';
end $$;

-- ── 4 · Otra cuenta ──────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000dead","role":"authenticated"}', true);
set local role authenticated;
do $$
declare ok boolean := false;
begin
  begin perform public.conta_cruce_otra_empresa('c0e20000-0000-4000-8000-0000000000e3'); exception when sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA DA1b · 4: otra cuenta lanza el cruce.'; end if;
  raise notice 'PRUEBA DA1b · 4: otra cuenta no lo lanza.';
end $$;
reset role;

-- ── 5 · La vuelta atrás ──────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261216T1725_da1b_cruce_otra_empresa.down.sql
do $$ begin
  if to_regprocedure('public.conta_cruce_otra_empresa(uuid)') is not null
     or exists (select 1 from information_schema.columns where table_name = 'conta_gc_cobro_otra_via' and column_name = 'movement_id') then
    raise exception 'PRUEBA DA1b · 5: la función o la columna siguen.';
  end if;
  if not exists (select 1 from public.conta_gc_cobro_otra_via where gc_id = 'PM-DA1B-Y2') then raise exception 'PRUEBA DA1b · 5: se ha llevado lo apuntado a mano.'; end if;
  raise notice 'PRUEBA DA1b · 5: la vuelta atrás quita la función y la columna, y deja lo de las personas.';
end $$;

rollback;

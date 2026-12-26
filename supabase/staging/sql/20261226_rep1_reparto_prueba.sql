-- supabase/staging/sql/20261226_rep1_reparto_prueba.sql
--
-- SOLO STAGING O LOCAL. Prueba del REP1 (20261226T1900_819rdn_rep1_reparto_no_se_rehace y 20261226T1910_819rdn_rep1_deudas_pagadas).
-- Todo en una transacción con ROLLBACK. Nombra lo que cambia y lo nuevo: public._conta_cuota_devuelta_pagada(uuid,text),
-- public._conta_recibo_via_en_palabras(text), public.conta_banco_cobros_reparto(uuid) y la tabla public.conta_gc_cobro_no_debido.
--
-- En la gestoría del núcleo (semilla K02), con un cliente inventado (T11), dos cuotas devueltas y dos entradas del banco:
--   1. conta_banco_cobros_reparto da lo repartido y el cliente de «Facturar el mes» con su recargo; una decisión posterior en Bancos gana.
--   2. Una cuota que no se debe deja de ser deuda en el recibo del mes siguiente, y no se dice que se pagó; la otra sigue.
--   3. Permisos: nadie de fuera la lee; una persona de la cuenta la ve y no la escribe.
--   4. La 1910, donde no está QBO, no hace nada.
--   5. La vuelta atrás deja las dos funciones como estaban y quita lo nuevo.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REP1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_banco_cobros_reparto(uuid)') is null then raise exception 'PRUEBA REP1 · 0: falta la 1900 delante.'; end if;
  if not exists (select 1 from public.company where id = 'c0e20000-0000-4000-8000-0000000000e3') then
    raise exception 'PRUEBA REP1 · 0: falta la gestoría del núcleo (seed_k02_nucleo_staging.sql).';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

create temp table _p1 (clave text primary key, v text) on commit drop;
grant select on _p1 to authenticated, anon, service_role;

do $$
declare a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; s uuid; t uuid; st uuid; m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid();
begin
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente REP1 Uno', 'B00000190') returning id into s;
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, party_id) values (e, 'CU0000P1UNO', a, 'Cliente REP1 Uno', s);
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, gc_cliente_id, codigo_cliente) values (e, s, a, 'CU0000P1UNO', 99190);
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado) values (e, 'MD0000P1UNO', a, 'CU0000P1UNO', 'active');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, mandato_gc_id, motivo_es) values
    (e, 'PM0000P1A', a, 'failed', date '2026-11-04', 60.50, 'MD0000P1UNO', 'Fondos insuficientes'),
    (e, 'PM0000P1B', a, 'charged_back', date '2026-11-18', 24.20, 'MD0000P1UNO', 'Fondos insuficientes'),
    (e, 'PM0000P1V', a, 'failed', date '2026-08-04', 60.50, 'MD0000P1UNO', 'Fondos insuficientes');
  insert into public.treasury_account (account_id, company_id, kind, name) values (a, e, 'cash', 'Banco (prueba REP1)') returning id into t;
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
    values (a, e, t, 'fichero', 'csv', '2026-11-01', '2026-12-31', 2, 2, 0, 'sin_saldo', 'Prueba REP1') returning id into st;
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint, bank_concept) values
    (m1, a, e, t, st, '2026-11-20', '2026-11-20', 62.50, 'rep1-1', 'rep1-1', 'TRANSFER INMEDIATA, Cliente REP1 Uno, pago'),
    (m2, a, e, t, st, '2026-12-28', '2026-12-28', 64.50, 'rep1-2', 'rep1-2', 'TRASPASO, , pago');
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, party_id, porque, recargo, cobro, mes, motor, calculado_en) values
    (m1, a, e, '2026-11-20', 62.50, 'transferencia', 'casado', s, 'Prueba REP1', 2, 0, '2026-11-01', 'prueba', now()),
    (m2, a, e, '2026-12-28', 64.50, 'traspaso', 'sin_cliente', null, 'Prueba REP1', 0, 0, '2026-12-01', 'prueba', now());
  insert into public.conta_banco_cobro_recibo (company_id, gc_id, account_id, movement_id, importe) values (e, 'PM0000P1V', a, m1, 60.50);
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, quien, at) values (e, a, 'mov:' || m2, 'facturar', '00001', 99190, 'PERSONA DE PRUEBA', timestamptz '2026-12-28 23:30:00+00');
  insert into public.conta_banco_decision_linea (company_id, account_id, clave, n, concepto, texto, cent) values
    (e, a, 'mov:' || m2, 1, '00001', 'Gestoría', 6050), (e, a, 'mov:' || m2, 2, '0018', 'Recargo', 400);
  insert into _p1 values ('s', s::text), ('m1', m1::text), ('m2', m2::text);
  perform public.conta_recibos_control_igualar(e, '2026-11');
  perform public.conta_recibos_control_igualar(e, '2026-12');
end $$;

-- ── 1 · Lo que lee el motor ──────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; j jsonb; x jsonb; v_s text := (select v from _p1 where clave = 's'); m1 text := (select v from _p1 where clave = 'm1'); m2 text := (select v from _p1 where clave = 'm2');
begin
  j := public.conta_banco_cobros_reparto(e);
  select y into x from jsonb_array_elements(j->'repartidos') y where y->>'movement_id' = m1;
  if x is distinct from jsonb_build_object('movement_id', m1, 'party_id', v_s, 'recibos', jsonb_build_array('PM0000P1V')) then raise exception 'PRUEBA REP1 · 1: lo repartido sale %.', x; end if;
  select y into x from jsonb_array_elements(j->'facturan') y where y->>'movement_id' = m2;
  if x->>'party_id' is distinct from v_s or x->>'el' <> '2026-12-29' or (x->>'ultima')::boolean is not true or (x->>'recargo')::numeric <> 4 then raise exception 'PRUEBA REP1 · 1: el cliente de «Facturar el mes» sale %.', x; end if;
  update public.conta_banco_cobro set decidido_en = timestamptz '2026-12-29 10:00:00+00', decidido_ninguno = true, decidido_nombre = 'PERSONA DE PRUEBA' where movement_id = m2::uuid;
  j := public.conta_banco_cobros_reparto(e);
  select y into x from jsonb_array_elements(j->'facturan') y where y->>'movement_id' = m2;
  if (x->>'ultima')::boolean is not false then raise exception 'PRUEBA REP1 · 1: lo decidido después en Bancos no gana.'; end if;
  raise notice 'PRUEBA REP1 · 1: lo repartido y el cliente de «Facturar el mes», con su recargo.';
end $$;

-- ── 2 · Lo que no se debe ────────────────────────────────────────────────────
do $$
declare e uuid := 'c0e20000-0000-4000-8000-0000000000e3'; a uuid := 'c0e20000-0000-4000-8000-0000000000e0'; r public.conta_recibo_control; p record; v_s uuid := (select v::uuid from _p1 where clave = 's');
begin
  select * into r from public.conta_recibo_control where company_id = e and party_id = v_s and mes = '2026-12';
  if r.arrastrado_cent is distinct from 8470 then raise exception 'PRUEBA REP1 · 2: antes, diciembre arrastra % (esperaba 8470).', r.arrastrado_cent; end if;
  insert into public.conta_gc_cobro_no_debido (company_id, gc_id, account_id, fecha, motivo, quien_name) values (e, 'PM0000P1B', a, date '2026-11-25', 'Trabajador de baja', 'PERSONA DE PRUEBA');
  perform public.conta_recibos_control_igualar(e, '2026-12');
  select * into r from public.conta_recibo_control where company_id = e and party_id = v_s and mes = '2026-12';
  if r.arrastrado_cent is distinct from 6050 then raise exception 'PRUEBA REP1 · 2: después, diciembre arrastra % (esperaba 6050).', r.arrastrado_cent; end if;
  select * into p from public._conta_cuota_devuelta_pagada(e, 'PM0000P1B');
  if p.por is distinct from 'no_se_debe' or p.via is distinct from 'no_se_debe' then raise exception 'PRUEBA REP1 · 2: sale como % por %.', p.via, p.por; end if;
  if exists (select 1 from public._conta_cuota_devuelta_pagada(e, 'PM0000P1A')) then raise exception 'PRUEBA REP1 · 2: la otra cuota sale pagada.'; end if;
  if not public.conta_banco_cobros_reparto(e)->'no_debidos' ? 'PM0000P1B' then raise exception 'PRUEBA REP1 · 2: el motor no se entera.'; end if;
  if public._conta_recibo_via_en_palabras('no_se_debe') !~ 'no se debe' or public._conta_recibo_via_en_palabras('transferencia') <> 'por transferencia' then raise exception 'PRUEBA REP1 · 2: las palabras.'; end if;
  raise notice 'PRUEBA REP1 · 2: la que no se debe deja de ser deuda; la otra sigue.';
end $$;

-- ── 3 · Permisos ─────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$ declare ok boolean := false; begin
  if (select count(*) from public.conta_gc_cobro_no_debido where gc_id = 'PM0000P1B') <> 1 then raise exception 'PRUEBA REP1 · 3: una persona de la cuenta no la ve.'; end if;
  begin delete from public.conta_gc_cobro_no_debido; exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'PRUEBA REP1 · 3: se puede borrar a mano.'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000ff","role":"authenticated"}', true);
do $$ declare ok boolean := false; begin
  if (select count(*) from public.conta_gc_cobro_no_debido) <> 0 then raise exception 'PRUEBA REP1 · 3: alguien de fuera la lee.'; end if;
  begin perform public.conta_banco_cobros_reparto('c0e20000-0000-4000-8000-0000000000e3'); exception when sqlstate 'P0002' then ok := true; end;
  if not ok then raise exception 'PRUEBA REP1 · 3: alguien de fuera lee el reparto.'; end if;
  raise notice 'PRUEBA REP1 · 3: permisos.';
end $$;
reset role;

-- ── 4 · Donde no está QBO, la 1910 no hace nada ──────────────────────────────
do $$ begin
  if exists (select 1 from public.conta_gc_cobro_otra_via where nota like 'REP1 ·%') then raise exception 'PRUEBA REP1 · 4: la 1910 ha escrito aquí.'; end if;
end $$;

-- ── 5 · La vuelta atrás ──────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261226T1910_819rdn_rep1_deudas_pagadas.down.sql
\i supabase/vuelta-atras/20261226T1900_819rdn_rep1_reparto_no_se_rehace.down.sql
do $$ begin
  if to_regclass('public.conta_gc_cobro_no_debido') is not null or to_regprocedure('public.conta_banco_cobros_reparto(uuid)') is not null then raise exception 'PRUEBA REP1 · 5: queda algo nuevo.'; end if;
  if strpos(pg_get_functiondef('public._conta_cuota_devuelta_pagada(uuid,text)'::regprocedure), 'no_debido') > 0
     or strpos(pg_get_functiondef('public._conta_recibo_via_en_palabras(text)'::regprocedure), 'no_se_debe') > 0 then raise exception 'PRUEBA REP1 · 5: las funciones no han vuelto.'; end if;
  raise notice 'PRUEBA REP1 · 5: la vuelta atrás lo deja como estaba.';
end $$;

select 'REP1 · prueba en verde' as resultado;
rollback;

-- supabase/staging/sql/20261216_bancos_quitar_validar_de_la_base_prueba.sql
--
-- SOLO STAGING. Prueba de 20261216T0100_bancos_quitar_validar_de_la_base, que el ensayo de staging pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Nombra lo que cambia: public.conta_pendientes.
--
-- En la empresa A de staging, como su administrador (role authenticated con su jwt). Lo sembrado (un banco, su 572, un
-- movimiento casado con un asiento del banco PROPUESTO, como los de antes del R08) lo pone el dueño, como la prueba de
-- la 0490. Por sus CAMINOS (regla 10):
--   0. La 0100 está delante y la empresa A está.
--   1. conta_pendientes devuelve SIETE claves (sin bancos_validar), cada número un entero ≥ 0.
--   2. Con un asiento del banco propuesto (casado con su movimiento): asientos_por_validar sube 1 (se decide en
--      Asientos, salvo que espere) y bancos_confirmar y bancos_aclarar no se mueven (lo casado no es de ninguna bandeja).
--   3. Validarlo (journal_entry_validar, como el usuario): asientos_por_validar vuelve a lo de antes.
--   4. Quién: B no ve lo de A (42501); sin sesión (anon) no se puede llamar.
--   5. La vuelta atrás: conta_pendientes vuelve a la de la 0490 byte a byte (md5 del cuerpo a07ed820…, el de
--      producción medido el 08/12), con sus ocho claves. Y otra vez delante.
-- Solo lee (la función): sin los cuatro caminos de la regla 10.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA BANCOS SIN VALIDAR: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos((select prosrc from pg_proc where oid = 'public.conta_pendientes(uuid)'::regprocedure), 'bancos_validar') > 0 then
    raise exception 'PRUEBA BANCOS SIN VALIDAR · 0: falta la 0100 delante (conta_pendientes aún cuenta bancos_validar).';
  end if;
  if not exists (select 1 from public.company where id = '3b34403a-a7d6-4a48-a8d7-737e8cababdc' and account_id = 'c01a0000-0000-4000-8000-00000000000a') then
    raise exception 'PRUEBA BANCOS SIN VALIDAR · 0: no está la empresa A de staging.';
  end if;
end $$;
set local statement_timeout = '180s';

create temp table _bv (clave text primary key, id uuid, x jsonb) on commit drop;
grant all on _bv to authenticated;

-- ── 1 · Las siete claves, como el usuario de A ───────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare p jsonb; k text;
begin
  p := public.conta_pendientes('3b34403a-a7d6-4a48-a8d7-737e8cababdc');
  if (select array_agg(x order by x collate "C") from jsonb_object_keys(p) x) <> array['asientos_por_validar', 'bancos_aclarar', 'bancos_confirmar',
       'compras_decidir', 'compras_filas', 'facturas_para_mirar', 'facturas_por_aclarar'] then
    raise exception 'PRUEBA BANCOS SIN VALIDAR · 1: conta_pendientes no devuelve exactamente sus siete claves: %', p;
  end if;
  foreach k in array array['asientos_por_validar', 'bancos_aclarar', 'bancos_confirmar', 'facturas_para_mirar', 'facturas_por_aclarar'] loop
    if jsonb_typeof(p->k) <> 'number' or (p->>k)::int < 0 then
      raise exception 'PRUEBA BANCOS SIN VALIDAR · 1: % no es un número ≥ 0 (%).', k, p->k;
    end if;
  end loop;
  insert into _bv values ('p0', null, p);
  raise notice 'PRUEBA BANCOS SIN VALIDAR · 1: siete claves, sin bancos_validar: %', p - 'compras_filas';
end $$;
reset role;

-- ── 2 · Un asiento del banco propuesto, casado con su movimiento (el dueño) ──
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  emp constant uuid := '3b34403a-a7d6-4a48-a8d7-737e8cababdc';
  loc constant uuid := 'c01a0000-0000-4000-8000-0000000000a2';
  t uuid; s uuid; m uuid; c572 uuid; c400 uuid; v_y uuid; e uuid;
begin
  select id into c572 from public.company_account where company_id = emp and account_id = a and code like '572%' and status <> 'cerrada' order by code limit 1;
  select id into c400 from public.company_account where company_id = emp and account_id = a and code like '400%' and status <> 'cerrada'
     and coalesce(plain_name, name) not ilike '%por localizar%' order by code limit 1;
  select id into v_y from public.fiscal_year where company_id = emp and code = '2026';
  if c572 is null or c400 is null or v_y is null then
    raise exception 'PRUEBA BANCOS SIN VALIDAR · 2: A no tiene una 572 y una 400 abiertas o el ejercicio 2026.';
  end if;
  insert into public.treasury_account (account_id, company_id, kind, name, iban)
  values (a, emp, 'bank', 'Bancos sin validar · banco de prueba', 'ES7921000813610123456789') returning id into t;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  values (a, emp, c572, 'bank_account', t::text, 'principal', 'manual');
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, file_name, period_from, period_to,
     opening_balance, closing_balance, movements_count, new_count, repeated_count, possible_repeated_count, balanced, unchecked_reason, continuity)
  values (a, emp, t, 'fichero', 'norma43', 'bancos-sin-validar.n43', date '2026-10-01', date '2026-10-20', 0, 7, 1, 1, 0, 0, true, null, 'primero')
  returning id into s;
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, bank_concept, fingerprint, soft_fingerprint, status)
  values (a, emp, t, s, date '2026-10-09', date '2026-10-09', 7.00, 'BANCOS SIN VALIDAR CASADO', 'bsv-1', 'bsv-s1', 'casado') returning id into m;
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason)
  values (a, emp, v_y, 3, '2026-10-09', 'Prueba bancos sin validar · propuesto del banco', 'bank', 'propuesto', 'seguro', 'Prueba bancos sin validar')
  returning id into e;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, location_id)
  values (a, emp, e, 1, c572, 7, 0, loc), (a, emp, e, 2, c400, 0, 7, loc);
  insert into public.bank_match (account_id, company_id, movement_id, kind, journal_entry_id, entry_created, amount, confidence, reason, by_who)
  values (a, emp, m, 'asiento', e, true, 7, 'seguro', 'Prueba bancos sin validar', 'folvy');
  insert into _bv values ('e', e, null),
    ('espera', null, to_jsonb(exists (select 1 from public.conta_esperan(emp, date '1900-01-01', date '2999-12-31') w where w.entry_id = e)));
end $$;

select set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare p0 jsonb := (select x from _bv where clave = 'p0'); p jsonb; d jsonb;
  esp boolean := (select (x#>>'{}')::boolean from _bv where clave = 'espera');
begin
  p := public.conta_pendientes('3b34403a-a7d6-4a48-a8d7-737e8cababdc');
  if p ? 'bancos_validar' then raise exception 'PRUEBA BANCOS SIN VALIDAR · 2: con un casado de asiento propuesto vuelve bancos_validar: %', p - 'compras_filas'; end if;
  d := jsonb_build_object(
    'asientos_por_validar', (p->>'asientos_por_validar')::int - (p0->>'asientos_por_validar')::int,
    'bancos_confirmar', (p->>'bancos_confirmar')::int - (p0->>'bancos_confirmar')::int,
    'bancos_aclarar', (p->>'bancos_aclarar')::int - (p0->>'bancos_aclarar')::int);
  -- El propuesto del banco ya no se aparta: es de Asientos (salvo que espere, como cualquier otro).
  if d <> jsonb_build_object('asientos_por_validar', case when esp then 0 else 1 end, 'bancos_confirmar', 0, 'bancos_aclarar', 0) then
    raise exception 'PRUEBA BANCOS SIN VALIDAR · 2: con un propuesto del banco los números no se mueven lo suyo: % (espera: %)', d, esp;
  end if;
  raise notice 'PRUEBA BANCOS SIN VALIDAR · 2: el propuesto del banco cuenta en Asientos (%; espera: %), y Bancos no se mueve.', d, esp;
end $$;

-- ── 3 · Validarlo: vuelve a lo de antes ─────────────────────────────────────
do $$
declare p0 jsonb := (select x from _bv where clave = 'p0'); p jsonb;
begin
  perform public.journal_entry_validar((select id from _bv where clave = 'e'));
  p := public.conta_pendientes('3b34403a-a7d6-4a48-a8d7-737e8cababdc');
  if (p->>'asientos_por_validar')::int <> (p0->>'asientos_por_validar')::int then
    raise exception 'PRUEBA BANCOS SIN VALIDAR · 3: validado, asientos_por_validar no vuelve a % (%).', p0->>'asientos_por_validar', p->>'asientos_por_validar';
  end if;
  raise notice 'PRUEBA BANCOS SIN VALIDAR · 3: validado, Asientos vuelve a %.', p->>'asientos_por_validar';
end $$;
reset role;

-- ── 4 · Quién: B no ve lo de A; sin sesión, nada ─────────────────────────────
select set_config('request.jwt.claims', '{"sub":"c01b0000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform public.conta_pendientes('3b34403a-a7d6-4a48-a8d7-737e8cababdc');
    raise exception 'PRUEBA BANCOS SIN VALIDAR · 4: B ve los pendientes de A.';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
do $$ begin
  begin
    perform public.conta_pendientes('3b34403a-a7d6-4a48-a8d7-737e8cababdc');
    raise exception 'PRUEBA BANCOS SIN VALIDAR · 4: sin sesión se puede llamar.';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PRUEBA BANCOS SIN VALIDAR · 4: B no ve lo de A y sin sesión no se llama.';
end $$;
reset role;

-- ── 5 · La vuelta atrás, y otra vez delante ─────────────────────────────────
\i supabase/vuelta-atras/20261216T0100_bancos_quitar_validar_de_la_base.down.sql
do $$ begin
  if (select md5(prosrc) from pg_proc where oid = 'public.conta_pendientes(uuid)'::regprocedure) <> 'a07ed82094799aecdcbf8a888d1de728' then
    raise exception 'PRUEBA BANCOS SIN VALIDAR · 5: la vuelta atrás no deja conta_pendientes como la 0490.';
  end if;
  if not has_function_privilege('authenticated', 'public.conta_pendientes(uuid)', 'execute') or has_function_privilege('anon', 'public.conta_pendientes(uuid)', 'execute') then
    raise exception 'PRUEBA BANCOS SIN VALIDAR · 5: la vuelta atrás cambia los permisos.';
  end if;
  raise notice 'PRUEBA BANCOS SIN VALIDAR · 5: la vuelta atrás la deja como la 0490 (a07ed820…), con sus permisos.';
end $$;
\i supabase/migrations/20261216T0100_bancos_quitar_validar_de_la_base.sql
do $$ begin
  if strpos((select prosrc from pg_proc where oid = 'public.conta_pendientes(uuid)'::regprocedure), 'bancos_validar') > 0 then
    raise exception 'PRUEBA BANCOS SIN VALIDAR · 5: otra vez delante, no queda sin bancos_validar.';
  end if;
end $$;

rollback;

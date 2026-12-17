-- supabase/staging/sql/20261217_2fz6rv_c5b_cuadre_prueba.sql
--
-- SOLO STAGING. Prueba del C5b (20261217T0030_2fz6rv_c5b_cuadre_del_cobro), en la cuenta A de pruebas, con clientes,
-- notas, cargos, abonos y banco inventados (T11), y ROLLBACK: staging no cambia.
--   1. La 0030, dos veces.
--   2. Dos notas de enero de 2027 (una con su cargo cobrado, abonado y en el banco; otra sin cargo), un cargo de
--      suscripción sin nota y un abono con sus partidas (cobro, comisión y un contracargo descontado).
--   3. Como persona de la cuenta A: la lectura trae las 2 notas, los 2 cargos, el abono con sus 3 partidas y su
--      movimiento del banco, y el ingreso de GoCardless del banco.
--   4. Las partidas no se repiten (clave empresa, abono, orden).
--   5. Como persona de la cuenta A, la empresa de otra cuenta: no (42501). Un mes mal escrito: no (22023).
--   6. La vuelta atrás, y otra vez la 0030.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA C5b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

-- 1 · La 0030, dos veces.
\i supabase/migrations/20261217T0030_2fz6rv_c5b_cuadre_del_cobro.sql
\i supabase/migrations/20261217T0030_2fz6rv_c5b_cuadre_del_cobro.sql

create temp table _g (clave text primary key, v text) on commit drop;
grant select, insert, update on _g to authenticated, service_role;
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_otra uuid;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  if v_e is null then raise exception 'PRUEBA C5b: la cuenta A no tiene empresa.'; end if;
  select c.id into v_otra from public.company c where c.account_id <> v_acc order by c.created_at limit 1;
  insert into _g values ('empresa', v_e::text), ('otra', coalesce(v_otra::text, ''));
end $$;

-- 2 · Los clientes (como persona de la cuenta A) y lo demás (como el servidor).
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb;
begin
  r := public.party_save_customer(v_acc, null, 'Cliente Inventado C5b Uno', '12345678Z', '{}'::jsonb, 'Prueba C5b');
  insert into _g values ('c1', r->>'party_id');
  r := public.party_save_customer(v_acc, null, 'Cliente Inventado C5b Dos', '00000000T', '{}'::jsonb, 'Prueba C5b');
  insert into _g values ('c2', r->>'party_id');
end $$;
reset role;
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'empresa');
  v_t uuid; v_s uuid;
begin
  insert into public.treasury_account (account_id, company_id, kind, name, iban) values (v_acc, v_e, 'bank', 'Banco Inventado C5b', 'ES9121000418450200051332') returning id into v_t;
  insert into public.conta_cobro_gocardless (company_id, account_id, entorno, abono_treasury_id) values (v_e, v_acc, 'pruebas', v_t)
    on conflict (company_id) do update set abono_treasury_id = excluded.abono_treasury_id;
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, party_id) values
    (v_e, 'CUC5BUNO', v_acc, 'Cliente Inventado C5b Uno', (select v::uuid from _g where clave = 'c1')),
    (v_e, 'CUC5BTRES', v_acc, 'Cliente Inventado C5b Tres', null);
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado) values
    (v_e, 'MDC5BUNO', v_acc, 'CUC5BUNO', 'active'), (v_e, 'MDC5BTRES', v_acc, 'CUC5BTRES', 'active');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe, moneda, payout_gc_id) values
    (v_e, 'PMC5BUNO', v_acc, 'MDC5BUNO', null, 'paid_out', date '2027-01-04', 53.00, 'EUR', 'POC5BUNO'),
    (v_e, 'PMC5BTRES', v_acc, 'MDC5BTRES', 'SBC5BTRES', 'confirmed', date '2027-01-04', 24.20, 'EUR', null),
    (v_e, 'PMC5BVIEJO', v_acc, 'MDC5BTRES', null, 'charged_back', date '2026-12-04', 10.00, 'EUR', null);
  insert into public.conta_gc_payout (company_id, gc_id, account_id, estado, llegada, importe, comision, moneda, referencia) values
    (v_e, 'POC5BUNO', v_acc, 'paid', date '2027-01-08', 42.20, 0.80, 'EUR', 'INVENTADA-C5B');
  insert into public.conta_gc_payout_partida (company_id, account_id, payout_gc_id, n, tipo, pago_gc_id, cent) values
    (v_e, v_acc, 'POC5BUNO', 0, 'payment_paid_out', 'PMC5BUNO', 5300.0),
    (v_e, v_acc, 'POC5BUNO', 1, 'gocardless_fee', 'PMC5BUNO', -80.0),
    (v_e, v_acc, 'POC5BUNO', 2, 'payment_charged_back', 'PMC5BVIEJO', -1000.0);
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, total_cent, cobrar_cent, numero, emitida_at, gc_cobro_id, gc_estado, cargo_el, estado, decision)
  select v_acc, v_e, x.party, '2027-01', 'recibo:' || v_e || ':' || x.party || ':2027-01', x.cent, x.cent, x.num, now(), x.cobro, x.gc, x.dia, x.estado, 'aprobado'
    from (values ((select v::uuid from _g where clave = 'c1'), 5300, 'NC-2027-99901', 'PMC5BUNO', 'paid_out', date '2027-01-04', 'enviado'),
                 ((select v::uuid from _g where clave = 'c2'), 4240, 'NC-2027-99902', null, null, date '2027-01-11', 'preparado')) x(party, cent, num, cobro, gc, dia, estado);
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
    values (v_acc, v_e, v_t, 'fichero', 'csv', date '2027-01-01', date '2027-01-31', 2, 2, 0, 'sin_saldo', 'Prueba C5b') returning id into v_s;
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, bank_concept, fingerprint, soft_fingerprint) values
    (v_acc, v_e, v_t, v_s, date '2027-01-08', date '2027-01-08', 42.20, 'INVENTADA-C5B · GOCARDLESS SAS', 'c5b-1', 'c5b-1'),
    (v_acc, v_e, v_t, v_s, date '2027-01-09', date '2027-01-09', 99.99, 'TRANSFER GOCARDLESS SAS', 'c5b-2', 'c5b-2');
end $$;

-- 3 · Lo que lee la pantalla, como persona de la cuenta A.
set local role authenticated;
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid := (select v::uuid from _g where clave = 'empresa'); r jsonb; o jsonb;
begin
  r := public.conta_pantalla_cuadre_cobro(v_acc, v_e, '2027-01');
  if jsonb_array_length(r->'notas') <> 2 then raise exception 'C5b · 3: salen % notas y son 2.', jsonb_array_length(r->'notas'); end if;
  if jsonb_array_length(r->'cargos') <> 2 then raise exception 'C5b · 3: salen % cargos y son 2 (el de diciembre no es del mes).', jsonb_array_length(r->'cargos'); end if;
  select x into o from jsonb_array_elements(r->'payouts') x where x->>'id' = 'POC5BUNO';
  if o is null then raise exception 'C5b · 3: falta el abono del cargo de la nota.'; end if;
  if jsonb_array_length(o->'partidas') <> 3 or (o->'partidas'->2->>'tipo') <> 'payment_charged_back' then raise exception 'C5b · 3: las partidas no salen en su orden: %', o->'partidas'; end if;
  if jsonb_array_length(o->'movimientos') <> 1 or (o->'movimientos'->0->>'importe')::numeric <> 42.20 then raise exception 'C5b · 3: el movimiento del banco del abono no sale: %', o->'movimientos'; end if;
  if jsonb_array_length(o->'cobros') <> 1 then raise exception 'C5b · 3: los cobros del abono no salen.'; end if;
  if jsonb_array_length(r->'ingresos_gc') <> 2 then raise exception 'C5b · 3: los ingresos de GoCardless del banco son 2 y salen %.', jsonb_array_length(r->'ingresos_gc'); end if;
  if r->>'banco' <> 'Banco Inventado C5b' or (r->>'banco_hasta')::date <> date '2027-01-09' then raise exception 'C5b · 3: el banco del abono no sale: % %', r->>'banco', r->>'banco_hasta'; end if;
  raise notice 'C5b · 3: notas, cargos, abono con partidas y banco. OK';
end $$;
reset role;

-- 4 · Las partidas no se repiten.
do $$ declare v_e uuid := (select v::uuid from _g where clave = 'empresa'); begin
  begin
    insert into public.conta_gc_payout_partida (company_id, account_id, payout_gc_id, n, tipo, pago_gc_id, cent)
      values (v_e, 'c01a0000-0000-4000-8000-00000000000a', 'POC5BUNO', 0, 'payment_paid_out', 'PMC5BUNO', 5300.0);
    raise exception 'C5b · 4: una partida repetida ha entrado.';
  exception when unique_violation then raise notice 'C5b · 4: una partida repetida no entra. OK';
  end;
end $$;

-- 5 · Otra cuenta y un mes mal escrito: no.
set local role authenticated;
do $$ declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_otra text := (select v from _g where clave = 'otra'); begin
  if v_otra <> '' then
    begin
      perform public.conta_pantalla_cuadre_cobro(v_acc, v_otra::uuid, '2027-01');
      raise exception 'C5b · 5: ha leído la empresa de otra cuenta.';
    exception when insufficient_privilege then null;
    end;
  end if;
  begin
    perform public.conta_pantalla_cuadre_cobro(v_acc, (select v::uuid from _g where clave = 'empresa'), '2027-1');
    raise exception 'C5b · 5: un mes mal escrito ha pasado.';
  exception when invalid_parameter_value then null;
  end;
  raise notice 'C5b · 5: otra cuenta y un mes mal escrito, no. OK';
end $$;
reset role;

-- 6 · La vuelta atrás, y otra vez la 0030.
\i supabase/vuelta-atras/20261217T0030_2fz6rv_c5b_cuadre_del_cobro.down.sql
do $$ begin
  if to_regclass('public.conta_gc_payout_partida') is not null or to_regprocedure('public.conta_pantalla_cuadre_cobro(uuid, uuid, text)') is not null then
    raise exception 'C5b · 6: la vuelta atrás no lo quita todo.';
  end if;
end $$;
\i supabase/migrations/20261217T0030_2fz6rv_c5b_cuadre_del_cobro.sql
do $$ begin raise notice 'C5b · 6: vuelta atrás y otra vez la 0030. OK'; end $$;

rollback;

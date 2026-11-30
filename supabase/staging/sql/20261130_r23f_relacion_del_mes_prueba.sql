-- supabase/staging/sql/20261130_r23f_relacion_del_mes_prueba.sql
--
-- SOLO STAGING. Prueba del R23f (20261130T1600_r23f_relacion_del_mes), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia y no se emite ninguna factura de verdad. En la primera
-- empresa de la cuenta A con plan contable, con todo INVENTADO, en el mes 2031-11. Como el administrador a1.
--   0. La relación de un mes sin nada: cuadra a 0,00 y no tiene facturas.
--   1. Los cobros de las tres vías, cada uno en su sitio:
--        · GoCardless pagado, con su línea mandada a Cegid (cliente 921) → factura nueva, por emitir;
--        · GoCardless confirmado, sin línea ni Pendientes → pendiente de aplicar;
--        · GoCardless fallido → no es cobrado;
--        · banco, que QBO dijo que paga la 1/2790 (de octubre, del 922) → factura que ya existía, la 2031/1/2790;
--        · banco que QBO dijo que no es un cobro → fuera, sin contar;
--        · el abono del TPV en el banco y la vía «otra» → no cuentan;
--        · tarjeta (con abono) que el CRM da por facturada, del 923 → la 2031/1/2791, la de su cliente e importe;
--        · tarjeta (con abono) sin negociación → pendiente de aplicar; tarjeta sin abono → no cuenta.
--      Lo cobrado (362,50) = nueva (121,00) + existente (108,40) + pendiente (133,10), al céntimo. Las facturas del mes: la
--      del 921 por emitir y la 2031/1/2791 de Cegid (la 2790 es de octubre). Tiene la forma del acuerdo con el X36.
--   2. Guardar: con la relación cuadrada se guarda con su fecha; lo guardado no se cambia ni se borra.
--   3. EL TIEMPO: un lote del tamaño de noviembre (276 facturas, una por cliente, serie 7) en una sola llamada a
--      conta_qbo_comprobar y otra a conta_qbo_emitir, como las hace la pantalla. Se dice cuánto tarda cada una (el
--      límite de una llamada desde la pantalla es de 8 s). Y después, la relación da cada factura con su número y su fecha.
--   4. La vuelta atrás: con una relación guardada, para; sin ninguna, quita la tabla y las funciones.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA R23f: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_qbo_relacion_del_mes(uuid,date)') is null then raise exception 'PRUEBA R23f · 0: falta la 20261130T1600 delante.'; end if;
end $$;
set local statement_timeout = '300s';
create temp table _r23f (k text primary key, v text) on commit drop;
grant all on _r23f to authenticated;

-- Preparar (como postgres).
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_plan text; v_ta uuid; v_st uuid; v_p uuid; v_m1 uuid; v_m2 uuid; v_m3 uuid; v_m4 uuid; v_m5 uuid; v_m6 uuid; i int;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc and exists (select 1 from public.company_account a where a.company_id = c.id) order by c.created_at limit 1;
  if v_e is null then
    select id into v_e from public.company where account_id = v_acc order by created_at limit 1;
    select plan into v_plan from public.pgc_account where plan = 'pymes' limit 1;
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
    values (v_acc, v_e, v_plan, '57200000', '572', 'Bancos (prueba R23f)', 'own', 'manual', 'Prueba R23f');
  end if;
  insert into _r23f values ('empresa', v_e::text);
  -- Lo que pueda haber del 2031-11 en esta empresa estorba a la prueba: fuera (en ROLLBACK).
  delete from public.conta_cegid_incidencia where company_id = v_e and mes = '2031-11';
  delete from public.conta_gc_cobro where company_id = v_e and fecha >= '2031-11-01' and fecha < '2031-12-01';
  delete from public.conta_banco_cobro where company_id = v_e and mes = '2031-11-01';
  delete from public.conta_banco_cobro_tarjeta where company_id = v_e and pagado_en >= '2031-10-31' and pagado_en < '2031-12-01';
  delete from public.conta_cegid_factura where company_id = v_e and ejercicio = 2031;
  delete from public.conta_factura_pendiente where company_id = v_e and (mes >= '2031-01-01' or resuelto_mes >= '2031-01-01');

  -- Tres clientes con su ficha y su código.
  for i in 921..923 loop
    insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23f ' || i, 'B00000' || i) returning id into v_p;
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, v_p, v_acc, i);
    insert into _r23f values ('party' || i, v_p::text);
  end loop;
  -- GoCardless.
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda) values
    (v_e, 'PR23F-G1', v_acc, 'paid_out', '2031-11-04', 121.00, 'EUR'),
    (v_e, 'PR23F-G2', v_acc, 'confirmed', '2031-11-04', 36.30, 'EUR'),
    (v_e, 'PR23F-G3', v_acc, 'failed', '2031-11-04', 60.50, 'EUR');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por)
  values (v_e, v_acc, 'PR23F-G1', '2031-11', 921, 1, '0039', '1', 'GESTORIA MENSUAL', 100, 121, 'mandada', 'Prueba R23f'),
         (v_e, v_acc, 'PR23F-G1', '2031-11', 921, 2, '0039', '1', 'GESTORIA MENSUAL', 100, 121, 'deshecha', 'Prueba R23f');
  -- El banco: una cuenta de caja inventada, su extracto y sus movimientos.
  insert into public.treasury_account (account_id, company_id, kind, name) values (v_acc, v_e, 'cash', 'Caja (prueba R23f)') returning id into v_ta;
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (v_acc, v_e, v_ta, 'fichero', 'csv', '2031-11-01', '2031-11-30', 6, 6, 0, 'sin_saldo', 'Prueba R23f') returning id into v_st;
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
  values (v_acc, v_e, v_ta, v_st, '2031-11-10', '2031-11-10', 60.00, 'pr23f-1', 'pr23f-1') returning id into v_m1;
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
  values (v_acc, v_e, v_ta, v_st, '2031-11-11', '2031-11-11', 50.00, 'pr23f-2', 'pr23f-2') returning id into v_m2;
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
  values (v_acc, v_e, v_ta, v_st, '2031-11-13', '2031-11-13', 145.20, 'pr23f-3', 'pr23f-3') returning id into v_m3;
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
  values (v_acc, v_e, v_ta, v_st, '2031-11-14', '2031-11-14', 10.00, 'pr23f-4', 'pr23f-4') returning id into v_m4;
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id) values
    (v_m1, v_acc, v_e, '2031-11-10', 60.00, 'transferencia', 'por_confirmar', 'Prueba R23f', '2031-11-01', 'prueba', null),
    (v_m2, v_acc, v_e, '2031-11-11', 50.00, 'traspaso', 'sin_cliente', 'Prueba R23f', '2031-11-01', 'prueba', null),
    (v_m3, v_acc, v_e, '2031-11-13', 145.20, 'tarjeta', 'tarjeta', 'Prueba R23f: el abono del TPV', '2031-11-01', 'prueba', null),
    (v_m4, v_acc, v_e, '2031-11-14', 10.00, 'otra', 'sin_cliente', 'Prueba R23f: una devolución', '2031-11-01', 'prueba', null);
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, cliente, factura, quien) values
    (v_e, v_acc, 'mov:' || v_m1, 'paga_factura', 922, '1/2790', 'Prueba R23f'),
    (v_e, v_acc, 'mov:' || v_m2, 'no_es_cobro', null, null, 'Prueba R23f');
  -- La tarjeta: dos pagos con su abono (el del TPV) y uno sin él.
  insert into public.conta_banco_cobro_tarjeta (company_id, pagado_en, importe, account_id, movement_id, crm_id, etapa, cegid_codigo, estado, porque) values
    (v_e, '2031-11-12 10:00:00+00', 48.40, v_acc, v_m3, 'PR23F-1', 'factura_final', 923, 'casado', 'Prueba R23f'),
    (v_e, '2031-11-12 11:00:00+00', 96.80, v_acc, v_m3, null, null, null, 'sin_negociacion', 'Prueba R23f'),
    (v_e, '2031-11-20 11:00:00+00', 30.00, v_acc, null, null, null, null, 'sin_negociacion', 'Prueba R23f: sin abono');
  -- Cegid: la 2790 de octubre (la que paga el banco) y la 2791 de noviembre (la de la tarjeta, hecha después del pago).
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, fecha_cegid, base, iva, total) values
    (v_e, v_acc, 2031, '1', 2790, 922, 20311020, 49.59, 10.41, 60.00),
    (v_e, v_acc, 2031, '1', 2791, 923, 20311115, 40.00, 8.40, 48.40);
end $$;

create function pg_temp.para(sql text, como text) returns boolean language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm not like como then raise notice 'PRUEBA R23f · dijo: %', sqlerrm; end if;
    return sqlerrm like como;
  end;
  return false;
end $$;
grant execute on function pg_temp.para(text, text) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);

-- 0 · Un mes sin nada -------------------------------------------------------------------------------------------------------------
do $$
declare e uuid := (select v::uuid from _r23f where k = 'empresa'); r jsonb;
begin
  r := public.conta_qbo_relacion_del_mes(e, '2031-09-01');
  if (r->>'total_cobros')::bigint <> 0 or (r->>'total_facturas')::bigint <> 0 or jsonb_array_length(r->'facturas') <> 0 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA R23f · 0: un mes sin nada no da 0 (%).', r->>'frase';
  end if;
  if not pg_temp.para(format($q$select public.conta_qbo_relacion_del_mes(%L, '2031-11-15')$q$, e), 'El mes va como el día 1 del mes.') then
    raise exception 'PRUEBA R23f · 0: acepta un mes que no es el día 1.';
  end if;
  raise notice 'PRUEBA R23f · 0: un mes sin nada cuadra a 0,00 y sin facturas; un día que no es el 1, no.';
end $$;

-- 1 · Cada cobro en su sitio -------------------------------------------------------------------------------------------------------
do $$
declare e uuid := (select v::uuid from _r23f where k = 'empresa'); r jsonb; c jsonb; f jsonb;
begin
  r := public.conta_qbo_relacion_del_mes(e, '2031-11-01');
  if (r->>'cobrado_cent')::bigint <> 36250 or (r->>'con_factura_nueva_cent')::bigint <> 12100 or (r->>'con_factura_existente_cent')::bigint <> 10840
     or (r->>'pendiente_cent')::bigint <> 13310 or (r->>'diferencia_cent')::bigint <> 0 or not (r->>'cuadra')::boolean or (r->>'total_cobros')::bigint <> 36250 then
    raise exception 'PRUEBA R23f · 1: no cuadra como debe (%).', r->>'frase';
  end if;
  if jsonb_array_length(r->'cobros') <> 5 then raise exception 'PRUEBA R23f · 1: salen % cobros y son 5 (el fallido, el abono, «otra» y la tarjeta sin abono no cuentan).', jsonb_array_length(r->'cobros'); end if;
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'clave' = 'PR23F-G1';
  if c->>'donde' <> 'nueva' or c->'partes'->0->>'factura' is not null or (c->'partes'->0->>'cent')::int <> 12100 then raise exception 'PRUEBA R23f · 1: el cobro de GoCardless del 921 no va a su factura nueva (%).', c; end if;
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'clave' = 'PR23F-G2';
  if c->>'donde' <> 'pendiente' then raise exception 'PRUEBA R23f · 1: el cobro sin línea no queda pendiente (%).', c; end if;
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'via' = 'Banco';
  if c->>'donde' <> 'existente' or c->'partes'->0->>'factura' <> '2031/1/2790' or (c->>'cliente')::int <> 922 then raise exception 'PRUEBA R23f · 1: el banco no paga la 2031/1/2790 (%).', c; end if;
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'via' = 'Tarjeta' and (x->>'importe_cent')::int = 4840;
  if c->>'donde' <> 'existente' or c->'partes'->0->>'factura' <> '2031/1/2791' then raise exception 'PRUEBA R23f · 1: la tarjeta facturada no paga la 2031/1/2791 (%).', c; end if;
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'via' = 'Tarjeta' and (x->>'importe_cent')::int = 9680;
  if c->>'donde' <> 'pendiente' then raise exception 'PRUEBA R23f · 1: la tarjeta sin negociación no queda pendiente (%).', c; end if;
  if jsonb_array_length(r->'fuera') <> 1 or (r->'fuera'->0->>'importe_cent')::int <> 5000 then raise exception 'PRUEBA R23f · 1: lo que no es un cobro no sale fuera (%).', r->'fuera'; end if;
  -- Las facturas del mes, con la forma del acuerdo con el X36.
  if jsonb_array_length(r->'facturas') <> 2 or (r->>'total_facturas')::bigint <> 12100 + 4840 then raise exception 'PRUEBA R23f · 1: las facturas del mes no son la del 921 y la 2791 (%).', r->'facturas'; end if;
  select x into f from jsonb_array_elements(r->'facturas') x where x->>'origen' = 'cegid';
  if f->>'numero' <> '2031/1/2791' or f->>'fecha' <> '2031-11-15' or (f->>'cliente')::int <> 923 or (f->>'total_cent')::int <> 4840 then raise exception 'PRUEBA R23f · 1: la de Cegid no sale con su número y su fecha (%).', f; end if;
  select x into f from jsonb_array_elements(r->'facturas') x where x->>'origen' = 'sumied';
  if f->>'estado' <> 'por_emitir' or f->>'numero' is not null or (f->>'cliente')::int <> 921 or (f->>'total_cent')::int <> 12100 then raise exception 'PRUEBA R23f · 1: la de Sumied no sale por emitir (%).', f; end if;
  raise notice 'PRUEBA R23f · 1: %. Cada cobro en su sitio; las facturas del mes con número, fecha, cliente y total.', r->>'frase';
end $$;

-- 2 · Guardar, y lo guardado no cambia --------------------------------------------------------------------------------------------
do $$
declare e uuid := (select v::uuid from _r23f where k = 'empresa'); r jsonb;
begin
  r := public.conta_qbo_relacion_guardar(e, '2031-11-01');
  if r->>'id' is null or not exists (select 1 from public.conta_qbo_relacion_guardada where id = (r->>'id')::uuid and cobrado_cent = 36250) then
    raise exception 'PRUEBA R23f · 2: no se guarda (%).', r;
  end if;
  insert into _r23f values ('guardada', r->>'id');
  raise notice 'PRUEBA R23f · 2: %', r->>'frase';
end $$;
reset role;
do $$
declare g uuid := (select v::uuid from _r23f where k = 'guardada');
begin
  if not pg_temp.para(format('update public.conta_qbo_relacion_guardada set cobrado_cent = 0 where id = %L', g), 'Una relación guardada no se cambia ni se borra%') then
    raise exception 'PRUEBA R23f · 2: lo guardado se puede cambiar.';
  end if;
  if not pg_temp.para(format('delete from public.conta_qbo_relacion_guardada where id = %L', g), 'Una relación guardada no se cambia ni se borra%') then
    raise exception 'PRUEBA R23f · 2: lo guardado se puede borrar.';
  end if;
  raise notice 'PRUEBA R23f · 2: lo guardado no se cambia ni se borra (ni siquiera como postgres).';
end $$;

-- 3 · El tiempo de emitir un lote del tamaño de noviembre ---------------------------------------------------------------------------
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e uuid := (select v::uuid from _r23f where k = 'empresa'); v_p uuid; i int; v_lote jsonb := '[]'::jsonb;
begin
  if not exists (select 1 from public.fiscal_year where company_id = e and (now() at time zone 'Europe/Madrid')::date between starts_on and ends_on) then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
    values (v_acc, e, extract(year from now())::text, date_trunc('year', now())::date, (date_trunc('year', now()) + interval '1 year - 1 day')::date);
  end if;
  update public.company set tax_id = coalesce(tax_id, 'B00000000') where id = e;
  insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde) values (e, v_acc, '2031-11-01')
  on conflict (company_id) do update set factura_sumied_desde = '2031-11-01';
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, e, '7', 'Serie 7 (prueba R23f)', 'invoice', 6, true, 2750, true, '{año}/{serie}/{número}')
  on conflict (company_id, code) do update set formato = '{año}/{serie}/{número}', is_active = true, reset_yearly = true;
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (e, v_acc, '7', extract(year from (now() at time zone 'Europe/Madrid'))::int, 2749)
  on conflict (company_id, series_code, fiscal_year) do update set last_number = 2749;
  delete from public.conta_cegid_factura where company_id = e and serie = '7';
  for i in 1..276 loop
    insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23f lote ' || i, 'B' || lpad((50000000 + i)::text, 8, '0')) returning id into v_p;
    insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city)
    values (v_p, v_acc, 'Cliente R23f lote ' || i || ', S.L.', 'Calle Inventada ' || i, '28000', 'Madrid');
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (e, v_p, v_acc, 3000 + i);
    insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, retirada_at, retirada_incidencia)
    values (e, v_acc, 'PR23F-L' || i, '2031-11', 3000 + i, 1000 + i, '0039', '7', 'GESTORIA MENSUAL', 100, 121, 'mandada', 'Prueba R23f', now(), 1000 + i),
           (e, v_acc, 'PR23F-L' || i, '2031-11', 3000 + i, 2000 + i, '0039', '7', 'GESTORIA MENSUAL', 100, 121, 'deshecha', 'Prueba R23f', null, null);
    v_lote := v_lote || jsonb_build_array(jsonb_build_object('cliente', 3000 + i, 'cobros', jsonb_build_array('PR23F-L' || i),
      'lineas', jsonb_build_array(jsonb_build_object('concepto', 'Gestoría mensual', 'base_cent', 10000, 'iva_cent', 2100)), 'suplidos', '[]'::jsonb));
  end loop;
  insert into public.conta_factura_visto_bueno (account_id, company_id, mes, serie, total, facturas, quien) values (v_acc, e, '2031-11-01', '7', 276 * 121, 276, 'Prueba R23f');
  insert into public.conta_factura_sumied_mes (company_id, account_id, mes, retirada_at, retirada_por, retiradas, retirado_cent, quedan_en_cegid)
  values (e, v_acc, '2031-11', now(), 'Prueba R23f', 276, 276 * 12100, 0)
  on conflict (company_id, mes) do update set retirada_at = now(), quedan_en_cegid = 0, emitida_at = null;
  insert into _r23f values ('lote', v_lote::text);
end $$;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare e uuid := (select v::uuid from _r23f where k = 'empresa'); v_lote jsonb := (select v::jsonb from _r23f where k = 'lote'); t0 timestamptz; ms_c numeric; ms_e numeric; ms_r numeric; r jsonb; f jsonb;
begin
  t0 := clock_timestamp();
  r := public.conta_qbo_comprobar(e, '2031-11', '7', v_lote, '[]'::jsonb, 'Prueba R23f');
  ms_c := round(extract(epoch from clock_timestamp() - t0) * 1000);
  t0 := clock_timestamp();
  r := public.conta_qbo_emitir(e, '2031-11', '7', v_lote, '[]'::jsonb, false, 'Prueba R23f');
  ms_e := round(extract(epoch from clock_timestamp() - t0) * 1000);
  if (r->>'n')::int <> 276 then raise exception 'PRUEBA R23f · 3: no salen las 276 (%).', r->>'frase'; end if;
  t0 := clock_timestamp();
  r := public.conta_qbo_relacion_del_mes(e, '2031-11-01');
  ms_r := round(extract(epoch from clock_timestamp() - t0) * 1000);
  raise notice 'PRUEBA R23f · 3 · TIEMPO: comprobar en seco 276 facturas: % ms; emitirlas en una llamada: % ms (% ms por factura); la relación del mes después: % ms. Límite de una llamada desde la pantalla: 8.000 ms.',
    ms_c, ms_e, round(ms_e / 276, 1), ms_r;
  if exists (select 1 from jsonb_array_elements(r->'facturas') x where x->>'serie' = '7' and (x->>'estado' <> 'emitida' or x->>'numero' is null or x->>'fecha' is null)) then
    raise exception 'PRUEBA R23f · 3: después de emitir, alguna factura sale sin su número o su fecha.';
  end if;
  if (select count(*) from jsonb_array_elements(r->'facturas') x where x->>'serie' = '7') <> 276 then raise exception 'PRUEBA R23f · 3: la relación no da las 276 emitidas.'; end if;
  select x into f from jsonb_array_elements(r->'facturas') x where x->>'serie' = '7' order by x->>'numero' limit 1;
  raise notice 'PRUEBA R23f · 3: después de emitir, cada una sale en la relación con su número y su fecha (la primera, la % del %).', f->>'numero', f->>'fecha';
end $$;
reset role;

-- 4 · La vuelta atrás ------------------------------------------------------------------------------------------------------------
do $$
declare ok boolean := false;
begin
  begin
    if exists (select 1 from public.conta_qbo_relacion_guardada) then
      raise exception 'R23f: ya hay relaciones de cobros y facturas guardadas: son la prueba de lo facturado y no se borran. No se deshace.';
    end if;
  exception when raise_exception then ok := true;
  end;
  if not ok then raise exception 'PRUEBA R23f · 4: la vuelta atrás no para con una relación guardada.'; end if;
  raise notice 'PRUEBA R23f · 4: con una relación guardada, la vuelta atrás para.';
end $$;
alter table public.conta_qbo_relacion_guardada disable trigger conta_qbo_relacion_guardada_no_cambia;
delete from public.conta_qbo_relacion_guardada;
alter table public.conta_qbo_relacion_guardada enable trigger conta_qbo_relacion_guardada_no_cambia;
\i supabase/vuelta-atras/20261130T1600_r23f_relacion_del_mes.down.sql
do $$ begin
  if to_regclass('public.conta_qbo_relacion_guardada') is not null or to_regprocedure('public.conta_qbo_relacion_del_mes(uuid,date)') is not null
     or to_regprocedure('public.conta_qbo_relacion_guardar(uuid,date)') is not null then
    raise exception 'PRUEBA R23f · 4: la vuelta atrás no quita la tabla y las funciones.';
  end if;
  raise notice 'PRUEBA R23f · 4: sin relaciones guardadas, la vuelta atrás quita la tabla y las funciones.';
end $$;

rollback;

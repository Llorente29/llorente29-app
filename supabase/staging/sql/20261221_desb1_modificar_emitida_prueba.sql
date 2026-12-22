-- supabase/staging/sql/20261221_desb1_modificar_emitida_prueba.sql
--
-- SOLO STAGING. Prueba del DESB1 «modificar una emitida con el IVA sin presentar» (20261221T1730_hu19ih_desb1_modificar_emitida_sin_presentar),
-- que el ensayo pone delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia.
-- Lo que cambia: public.conta_venta_se_puede_modificar y public.conta_venta_modificar_emitida.
--
-- En la empresa de la gestoría de ejemplo, como su usuario e1, con clientes inventados (T11). Por sus CAMINOS (guardar, emitir, el 303,
-- modificar):
--   1. Se emite una factura de 100,00 al 21 % a «Cliente Uno DESB1», se marca enviada al cliente, se calcula el 303 del trimestre
--      (la lleva) y su mes queda «cerrado» por el corte (migrated).
--   2. Se puede modificar: enviada se dice pero no para; el 303 en borrador sale en «modelos».
--   3. Se cambia el cliente a «Cliente Dos DESB1»: se guarda, el texto dice que se recalculó el 303 y que ya se había enviado; el 303
--      sigue enlazado (las mismas casillas, cada línea con su apunte o su libro vivo del asiento nuevo); el libro de IVA, a nombre del
--      nuevo; la cadena de huellas, sin roturas.
--   4. Con el 303 del trimestre presentado: ya no se puede (motivo «trimestre») y modificar lo para.
--   5. _conta_iva_trimestre_cerrado: un trimestre de hace dos años sin 303 en Sumied está cerrado por el plazo.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA DESB1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_venta_modificar_emitida(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'DESB1') = 0 then
    raise exception 'PRUEBA DESB1 · 0: falta la 20261221T1730 delante.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _d1 (k text primary key, v text) on commit drop;
grant all on _d1 to authenticated;

-- Preparar (como postgres): los tipos y la 70x; sin 303 del trimestre.
do $$
declare v_acc constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_anio int := extract(year from (now() at time zone 'Europe/Madrid'))::int; v_per text := extract(quarter from (now() at time zone 'Europe/Madrid'))::int || 'T';
begin
  delete from public.tax_return where company_id = v_e and form_code = '303' and fiscal_year = v_anio and period = v_per;
  delete from public.vat_reopening where company_id = v_e;
  insert into _d1 values ('anio', v_anio::text), ('periodo', v_per),
    ('t21', (select id::text from public.tax_rate where company_id is null and treatment = 'taxed' and rate = 21 limit 1)),
    ('c7', (select id::text from public.company_account where company_id = v_e and code like '70%' order by code limit 1));
  if exists (select 1 from _d1 where v is null) then raise exception 'PRUEBA DESB1 · 0: falta algo de la empresa de ejemplo (%).', (select string_agg(k, ', ') from _d1 where v is null); end if;
end $$;

-- 1 · Como su usuario e1: los dos clientes, la factura emitida y el 303.
select set_config('request.jwt.claims', json_build_object('sub', 'c0e20000-0000-4000-8000-0000000000e1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare v_acc constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; r jsonb; v_f uuid;
begin
  r := public.party_save_customer(v_acc, null, 'Cliente Uno DESB1', '12345678Z', '{}'::jsonb, 'Prueba DESB1');
  insert into _d1 values ('uno', r->>'party_id');
  r := public.party_save_customer(v_acc, null, 'Cliente Dos DESB1', '87654321X', '{}'::jsonb, 'Prueba DESB1');
  insert into _d1 values ('dos', r->>'party_id');
  r := public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', (select v::uuid from _d1 where k = 'uno'), 'fecha', v_hoy, 'serie', 'F'),
    jsonb_build_array(jsonb_build_object('concepto', 'Servicio (prueba DESB1)', 'cantidad', 1, 'descuento', 0, 'precio', 100,
                                         'tipo_id', (select v::uuid from _d1 where k = 't21'), 'cuenta_id', (select v::uuid from _d1 where k = 'c7'))), 'Prueba DESB1');
  v_f := (r->>'id')::uuid;
  r := public.conta_venta_emitir(v_f, 'Prueba DESB1');
  insert into _d1 values ('f', v_f::text), ('asiento', r->>'asiento'), ('numero', r->>'numero');
end $$;
reset role;

-- Como postgres: enviada al cliente, el mes «cerrado» por el corte, y el 303 calculado.
do $$
declare v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v_f uuid := (select v::uuid from _d1 where k = 'f'); v_n int;
begin
  update public.customer_invoice set sent_at = now() where id = v_f;
  insert into public.fiscal_period_lock (account_id, company_id, fiscal_year_id, month, kind, locked_at, locked_by_name)
  select j.account_id, j.company_id, j.fiscal_year_id, date_trunc('month', j.entry_date)::date, 'migrated', now(), 'Prueba DESB1'
    from public.journal_entry j where j.id = (select v::uuid from _d1 where k = 'asiento')
  on conflict do nothing;
  if not public.conta_mes_cerrado(v_e, (now() at time zone 'Europe/Madrid')::date) then raise exception 'PRUEBA DESB1 · 1: el mes no queda cerrado.'; end if;
  insert into _d1 values ('c1', (public.conta_impuesto_303_calcular(v_e, (select v::int from _d1 where k = 'anio'), (select v from _d1 where k = 'periodo')) -> 'casillas')::text);
  select count(*) into v_n from public.tax_return_line t
   where t.journal_line_id in (select id from public.journal_line where entry_id = (select v::uuid from _d1 where k = 'asiento'))
      or t.vat_book_entry_id in (select id from public.vat_book_entry where entry_id = (select v::uuid from _d1 where k = 'asiento'));
  if v_n = 0 then raise exception 'PRUEBA DESB1 · 1: el 303 calculado no lleva la factura.'; end if;
  insert into _d1 values ('lineas303', v_n::text);
  raise notice '1 · % emitida, enviada, con su mes cerrado y en el 303 en borrador (% líneas)', (select v from _d1 where k = 'numero'), v_n;
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c0e20000-0000-4000-8000-0000000000e1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v_f uuid := (select v::uuid from _d1 where k = 'f');
  v_as uuid := (select v::uuid from _d1 where k = 'asiento'); se jsonb; r jsonb; c2 jsonb; v_n int; v_sueltas int; v_nombre text;
begin
  -- 2 · Se puede, aunque esté enviada, en un 303 en borrador y con su mes cerrado.
  se := public.conta_venta_se_puede_modificar(v_f);
  if not (se->>'puede')::boolean then raise exception 'PRUEBA DESB1 · 2: no se puede modificar: % (%).', se->>'porque', se->>'motivo'; end if;
  if (se->'condiciones'->'enviada'->>'ok')::boolean then raise exception 'PRUEBA DESB1 · 2: no dice que está enviada.'; end if;
  if jsonb_array_length(se->'modelos') <> 1 then raise exception 'PRUEBA DESB1 · 2: «modelos» no trae su 303: %.', se->'modelos'; end if;
  raise notice '2 · se puede modificar (enviada, en el 303 en borrador y con el mes cerrado)';

  -- 3 · Otro cliente.
  r := public.conta_venta_modificar_emitida(v_f, jsonb_build_object('cliente_id', (select v::uuid from _d1 where k = 'dos')), null, null, false, 'Prueba DESB1');
  if r->>'texto' not like '%Recalculado el 303 del%' or r->>'texto' not like '%mándale la nueva%' then
    raise exception 'PRUEBA DESB1 · 3: el texto no dice lo del 303 o lo de enviada: %', r->>'texto';
  end if;
  if (select party_id from public.customer_invoice where id = v_f) <> (select v::uuid from _d1 where k = 'dos') then raise exception 'PRUEBA DESB1 · 3: el cliente no cambió.'; end if;
  select r2.casillas into c2 from (select public.conta_impuesto_303_calcular(v_e, (select v::int from _d1 where k = 'anio'), (select v from _d1 where k = 'periodo')) -> 'casillas' casillas) r2;
  if c2 is distinct from (select v::jsonb from _d1 where k = 'c1') then
    raise exception 'PRUEBA DESB1 · 3: las casillas del 303 cambiaron: antes %, después %.', (select v from _d1 where k = 'c1'), c2;
  end if;
  select count(*) into v_n from public.tax_return_line t
   where t.journal_line_id in (select id from public.journal_line where entry_id = v_as) or t.vat_book_entry_id in (select id from public.vat_book_entry where entry_id = v_as);
  select count(*) into v_sueltas from public.tax_return_line t join public.tax_return x on x.id = t.tax_return_id
   where x.company_id = v_e and t.journal_line_id is null and t.vat_book_entry_id is null and t.supplier_invoice_id is null and not (t.frozen ? 'origen');
  if v_n <> (select v::int from _d1 where k = 'lineas303') or v_sueltas <> 0 then
    raise exception 'PRUEBA DESB1 · 3: el 303 lleva % líneas del asiento (y eran %), % sueltas.', v_n, (select v from _d1 where k = 'lineas303'), v_sueltas;
  end if;
  select string_agg(distinct counterpart_name, ', ') into v_nombre from public.vat_book_entry where entry_id = v_as;
  if v_nombre is distinct from 'Cliente Dos DESB1' then raise exception 'PRUEBA DESB1 · 3: el libro de IVA está a nombre de %.', v_nombre; end if;
  raise notice '3 · %', r->>'texto';
end $$;
reset role;
do $$ begin
  if public._conta_cadena_rota('c0e20000-0000-4000-8000-0000000000e3') <> 0 then raise exception 'PRUEBA DESB1 · 3: la cadena de huellas queda rota.'; end if;
  raise notice '3 · la cadena de huellas, sin roturas';
end $$;

-- 4 · Con el 303 del trimestre presentado (como postgres), ya no.
do $$
declare v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  update public.tax_return set status = 'filed', result_kind = 'zero', amount = 0, filed_at = now(), filed_via = 'outside', aeat_csv = 'PRUEBADESB1'
   where company_id = v_e and form_code = '303' and fiscal_year = (select v::int from _d1 where k = 'anio') and period = (select v from _d1 where k = 'periodo');
  if not found then raise exception 'PRUEBA DESB1 · 4: no está el 303 del trimestre.'; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c0e20000-0000-4000-8000-0000000000e1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare v_f uuid := (select v::uuid from _d1 where k = 'f'); se jsonb; v_ok boolean := false;
begin
  se := public.conta_venta_se_puede_modificar(v_f);
  if (se->>'puede')::boolean or se->>'motivo' <> 'trimestre' then raise exception 'PRUEBA DESB1 · 4: con el 303 presentado sale puede=% motivo=%.', se->>'puede', se->>'motivo'; end if;
  begin
    perform public.conta_venta_modificar_emitida(v_f, jsonb_build_object('cliente_id', (select v::uuid from _d1 where k = 'uno')), null, null, false, 'Prueba DESB1');
  exception when others then v_ok := sqlerrm like '%ya está presentado%';
  end;
  if not v_ok then raise exception 'PRUEBA DESB1 · 4: con el 303 presentado se pudo modificar (o falló por otra cosa).'; end if;
  raise notice '4 · con el 303 presentado: %', se->>'porque';
end $$;
reset role;

-- 5 · Un trimestre de hace dos años, sin 303 en Sumied: cerrado por el plazo.
do $$
declare v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v_d date := ((now() at time zone 'Europe/Madrid')::date - interval '2 years')::date; v_p jsonb;
begin
  delete from public.tax_return where company_id = v_e and form_code = '303' and fiscal_year = extract(year from v_d)::int;
  v_p := public._conta_iva_trimestre_cerrado(v_e, v_d);
  if v_p is null or v_p->>'por' <> 'plazo' then raise exception 'PRUEBA DESB1 · 5: el trimestre del % no sale cerrado por el plazo: %.', v_d, v_p; end if;
  raise notice '5 · el % está cerrado por el plazo (%)', v_d, v_p->>'plazo';
end $$;
rollback;

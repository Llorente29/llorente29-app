-- supabase/staging/sql/20261219_req1_recargo_303_prueba.sql
--
-- SOLO STAGING. Prueba del REQ1 (20261219T1700_sm7hby_req1_recargo_303), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia.
--
-- En la empresa de la gestoría de ejemplo, puesta en estimación directa (como la autónoma), con lo de ERP10 inventado dentro de la
-- transacción (T11), en el año 2031 (sin nada suyo):
--   1T, emitidas de ERP10 con el recargo por tramo:
--     9101  21 %: 1.000,00 / 210,00, recargo 52,00 (5,2 %)                      → [07]/[09] y [22]/[24]
--     9102  10 %: 200,00 / 20,00, recargo 2,80 (1,4 %) y 4 %: 100,00 / 4,00, recargo 0,50 (0,5 %) → [04]/[06] [19]/[21] y [01]/[03] [168]/[170]
--     9103  rectificativa 21 %: −100,00 / −21,00, recargo −5,20                → resta en [07]/[09] y [22]/[24]
--     9104  tabaco 21 %: 100,00 / 21,00, recargo 1,75 (1,75 %)                   → [07]/[09] y [156]/[158]
--     9105  de antes (sin recargo por tramo, uno solo): 50,00 / 10,50, recargo de la factura 2,60 → [07]/[09] y [22]/[24]
--   1T, recibidas: una con recargo (300,00 / 63,00 + 15,60), que no se deduce; otra corriente (100,00 / 21,00) → [28]/[29].
--   2T: una emitida de antes con dos tramos y el recargo entero (no se sabe de cuál): «recargo», el 303 no se calcula.
-- Lo que tiene que dar:
--   a. «Desde el libro» del 1T: [07] 1.050,00 [09] 220,50 [22] 950,00 [24] 49,40 [04] 200,00 [06] 20,00 [19] 200,00 [21] 2,80
--      [01] 100,00 [03] 4,00 [168] 100,00 [170] 0,50 [156] 100,00 [158] 1,75 [28] 100,00 [29] 21,00; [27] 298,95, [45] 21,00; sin «no_sabe».
--   b. El cálculo del 1T: las mismas casillas (y el libro por casilla, igual que en a).
--   c. El 2T: no_sabe «recargo» = 1.
--   d. Las casillas de apuntes del libro de IVA: con surcharge_rate 5,2 → [07] [09] [22] [24]; un recargo que no casa → «recargo»;
--      una recibida con recargo → sin casillas y sin «no_sabe».

-- sin usuario: lo que cambia es el cálculo (funciones security definer; su puerta de permisos no se toca); se ejecuta como la tanda.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA REQ1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_impuesto_303_cajas(public.vat_book_entry)'::regprocedure), 'REQ1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), 'REQ1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_390_calcular(uuid,integer)'::regprocedure), 'coalesce(v.surcharge_amount, 0) <> 0') = 0 then
    raise exception 'PRUEBA REQ1 · 0: falta la 20261219T1700 delante.';
  end if;
end $$;
set local statement_timeout = '120s';

do $$
declare v_acc constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_r1 uuid; v_r2 uuid; v_ob uuid; x jsonb; y jsonb; v_esp jsonb; k text; n jsonb; c record;
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (v_e, v_acc, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  delete from public.tax_return where company_id = v_e and form_code = '303' and fiscal_year = 2031;
  select id into v_ob from public.tax_obligation where company_id = v_e and form_code = '303' and valid_to is null and active;
  if v_ob is null then raise exception 'PRUEBA REQ1 · 0: la empresa de ejemplo no presenta el 303.'; end if;
  -- 2031 no tiene festivos cargados (el plazo los necesita): sin ninguno, solo para esta prueba.
  insert into public.tax_holiday_year (year, scope, source_key, provisional_reason)
  select 2031, s, 'boe-fiestas-laborales-2026', 'prueba' from unnest(array['ES', 'ES-MD']) s on conflict do nothing;

  -- Las emitidas (traídas de ERP10).
  insert into public.conta_estimacion_emitida (account_id, company_id, ejercicio, numero, factura, fecha, actividad_erp10, grupo, tramos, base, iva, recargo, total)
  values (v_acc, v_e, 2031, 9101, '2031/1/1', '2031-02-10', 2, '01', '[{"pct": 21, "base": 1000, "cuota": 210, "recargo": 52}]', 1000, 210, 52, 1262),
         (v_acc, v_e, 2031, 9102, '2031/1/2', '2031-02-11', 2, '01',
          '[{"pct": 10, "base": 200, "cuota": 20, "recargo": 2.8}, {"pct": 4, "base": 100, "cuota": 4, "recargo": 0.5}]', 300, 24, 3.3, 327.3),
         (v_acc, v_e, 2031, 9103, '2031/2/1', '2031-02-12', 2, '01', '[{"pct": 21, "base": -100, "cuota": -21, "recargo": -5.2}]', -100, -21, -5.2, -126.2),
         (v_acc, v_e, 2031, 9104, '2031/1/3', '2031-03-01', 2, '01', '[{"pct": 21, "base": 100, "cuota": 21, "recargo": 1.75}]', 100, 21, 1.75, 122.75),
         (v_acc, v_e, 2031, 9105, '2031/1/4', '2031-03-02', 2, '01', '[{"pct": 21, "base": 50, "cuota": 10.5}]', 50, 10.5, 2.6, 63.1),
         (v_acc, v_e, 2031, 9106, '2031/1/5', '2031-05-02', 2, '01', '[{"pct": 21, "base": 100, "cuota": 21}, {"pct": 10, "base": 100, "cuota": 10}]', 200, 31, 6.6, 237.6);

  -- Las recibidas: una con recargo (de una actividad en recargo: no se deduce) y otra corriente.
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, surcharge_total, grand_total, status, doc_kind)
  values (v_acc, v_e, 'REQ1-R-1', '2031-03-10', 'B00000000', 300, 63, 15.6, 378.6, 'aprobada', 'invoice') returning id into v_r1;
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (v_acc, v_e, 'REQ1-R-2', '2031-03-11', 'B00000000', 100, 21, 121, 'aprobada', 'invoice') returning id into v_r2;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo)
  values (v_acc, v_e, 'recibida', v_r1, '01'), (v_acc, v_e, 'recibida', v_r2, '01');
  -- Una recibida solo de Sumied va al trimestre en que llegó (conta_estimacion_llegada, que se apunta al entrar): en el 1T.
  update public.conta_estimacion_llegada set llegada_en = '2031-03-12 10:00+01' where account_id = v_acc and documento_id in (v_r1, v_r2);
  insert into public.conta_estimacion_llegada (account_id, company_id, documento_id, llegada_en)
  select v_acc, v_e, d, '2031-03-12 10:00+01' from unnest(array[v_r1, v_r2]) d
   where not exists (select 1 from public.conta_estimacion_llegada l where l.account_id = v_acc and l.documento_id = d);

  v_esp := '{"01": 100.00, "03": 4.00, "04": 200.00, "06": 20.00, "07": 1050.00, "09": 220.50, "19": 200.00, "21": 2.80, "22": 950.00, "24": 49.40,
             "156": 100.00, "158": 1.75, "168": 100.00, "170": 0.50, "28": 100.00, "29": 21.00}';

  -- a · Desde el libro del 1T.
  x := public.conta_impuesto_303_desde_libro(v_e, 2031, '1T');
  if x -> 'casillas' is distinct from v_esp then raise exception 'PRUEBA REQ1 · a: el 1T desde el libro no es el esperado: %', x -> 'casillas'; end if;
  if (x ->> '27')::numeric <> 298.95 or (x ->> '45')::numeric <> 21 then raise exception 'PRUEBA REQ1 · a: [27] %, [45] % (y eran 298,95 y 21,00).', x ->> '27', x ->> '45'; end if;
  if x -> 'no_sabe' <> '{}'::jsonb then raise exception 'PRUEBA REQ1 · a: el 1T no debería tener nada sin casilla: %', x -> 'no_sabe'; end if;
  select jsonb_object_agg(caja, valor) into y from public._conta_303_libro_por_casilla(v_e, 2031, '1T');
  if y is distinct from v_esp then raise exception 'PRUEBA REQ1 · a: el libro por casilla del 1T no es el esperado: %', y; end if;

  -- b · El cálculo del 1T.
  y := public.conta_impuesto_303_calcular(v_e, 2031, '1T');
  -- Sin un 303 anterior presentado en Sumied, la [110] se pide y no se calcula: se pone a mano a 0 (como lo haría una persona) y se recalcula.
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, origin, manual_reason, source)
  values ((y ->> 'declaracion')::uuid, v_acc, v_e, '110', 0, 'manual', 'prueba REQ1: nada que compensar', '{}'::jsonb)
  on conflict (tax_return_id, box) do update set value = 0, origin = 'manual', manual_reason = 'prueba REQ1: nada que compensar';
  y := public.conta_impuesto_303_calcular(v_e, 2031, '1T');
  -- Las casillas calculadas se leen de la declaración guardada (sin una [110] sabida, el resultado puede no salir pero las casillas sí).
  select jsonb_object_agg(box, value) into x from public.tax_return_box where tax_return_id = (y ->> 'declaracion')::uuid;
  for k in select jsonb_object_keys(v_esp) loop
    if (x ->> k)::numeric is distinct from (v_esp ->> k)::numeric then
      raise exception 'PRUEBA REQ1 · b: la [%] calculada es % (y era %): %', k, x ->> k, v_esp ->> k, x;
    end if;
  end loop;
  if (x ->> '27')::numeric is distinct from 298.95 then raise exception 'PRUEBA REQ1 · b: la [27] calculada es %.', x ->> '27'; end if;

  -- c · El 2T: la emitida de antes con dos tramos no se sabe colocar.
  x := public.conta_impuesto_303_desde_libro(v_e, 2031, '2T');
  if (x -> 'no_sabe' ->> 'recargo')::int is distinct from 1 then raise exception 'PRUEBA REQ1 · c: el 2T tenía que decir «recargo» = 1: %', x -> 'no_sabe'; end if;

  -- d · Las casillas de un apunte del libro de IVA.
  for c in select * from (values
      ('{"book": "issued", "qualification": "S1", "invoice_type": "F1", "tax_base": 100, "tax_rate": 21, "tax_amount": 21, "surcharge_rate": 5.2, "surcharge_amount": 5.2, "reverse_charge": false}'::jsonb,
       '{07,09,22,24}'::text[], null::text),
      ('{"book": "issued", "qualification": "S1", "invoice_type": "F1", "tax_base": 100, "tax_rate": 10, "tax_amount": 10, "surcharge_amount": 3, "reverse_charge": false}'::jsonb,
       '{}'::text[], 'recargo'),
      ('{"book": "received", "invoice_type": "F1", "operation_key": "01", "tax_base": 100, "tax_rate": 21, "tax_amount": 21, "deductible_amount": 21, "surcharge_amount": 5.2, "reverse_charge": false}'::jsonb,
       '{}'::text[], null::text)) t(v, cajas, no_sabe)
  loop
    select to_jsonb(q) into n from public.conta_impuesto_303_cajas(jsonb_populate_record(null::public.vat_book_entry, c.v)) q;
    if (n ->> 'no_sabe') is distinct from c.no_sabe or array(select jsonb_array_elements_text(n -> 'cajas')) is distinct from c.cajas then
      raise exception 'PRUEBA REQ1 · d: % da % (y era % / %).', c.v, n, c.cajas, c.no_sabe;
    end if;
  end loop;
  raise notice 'PRUEBA REQ1: en verde (a, b, c y d).';
end $$;
rollback;

-- supabase/staging/sql/20261221_req2_recargo_390_prueba.sql
--
-- SOLO STAGING. Prueba del REQ2 (20261221T0900_dvaian_req2_recargo_390), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. Mismos datos inventados que la prueba de REQ1 (T11), en 2031.
-- Lo que tiene que dar el 390 de 2031 (sin corte), de las emitidas con recargo; la 9106 (dos tramos, recargo entero): su tramo con recargo no se coloca y el otro (10 %, 100/10) sí:
--   [01]/[02] 100/4 · [03]/[04] 300/30 · [05]/[06] 1.050/220,50 · [33]/[34] 1.450/254,50
--   recargo: [35]/[36] 100/0,50 · [599]/[600] 200/2,80 · [601]/[602] 950/49,40 · [41]/[42] 100/1,75
--   [47] 308,95 (298,95 del 1T + 10 del tramo de la 9106) · recibida corriente 100/21 → [605]/[606] y [48]/[49] · [64] 21 · [65]/[84]/[86] 287,95
--   [99] y [108] 1.450 (el recargo no suma al volumen). La recibida con recargo no entra.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA REQ2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_impuesto_303_cajas(public.vat_book_entry)'::regprocedure), 'REQ1') = 0
     or strpos(pg_get_functiondef('public._conta_390_lineas(uuid,integer,jsonb,boolean,jsonb)'::regprocedure), 'REQ2') = 0 then
    raise exception 'PRUEBA REQ2 · 0: falta REQ1 o la 20261221T0900 delante.';
  end if;
end $$;
set local statement_timeout = '120s';

do $$
declare v_acc constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_r1 uuid; v_r2 uuid; v_ob uuid; x jsonb; y jsonb; v_esp jsonb; k text;
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (v_e, v_acc, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  delete from public.tax_return where company_id = v_e and form_code = '303' and fiscal_year = 2031;
  select id into v_ob from public.tax_obligation where company_id = v_e and form_code = '303' and valid_to is null and active;
  if v_ob is null then raise exception 'PRUEBA REQ2 · 0: la empresa de ejemplo no presenta el 303.'; end if;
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
  values (v_acc, v_e, 'REQ2-R-1', '2031-03-10', 'B00000000', 300, 63, 15.6, 378.6, 'aprobada', 'invoice') returning id into v_r1;
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (v_acc, v_e, 'REQ2-R-2', '2031-03-11', 'B00000000', 100, 21, 121, 'aprobada', 'invoice') returning id into v_r2;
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
  if x -> 'casillas' is distinct from v_esp then raise exception 'PRUEBA REQ2 · a: el 1T desde el libro no es el esperado: %', x -> 'casillas'; end if;
  if (x ->> '27')::numeric <> 298.95 or (x ->> '45')::numeric <> 21 then raise exception 'PRUEBA REQ2 · a: [27] %, [45] % (y eran 298,95 y 21,00).', x ->> '27', x ->> '45'; end if;
  if x -> 'no_sabe' <> '{}'::jsonb then raise exception 'PRUEBA REQ2 · a: el 1T no debería tener nada sin casilla: %', x -> 'no_sabe'; end if;
  select jsonb_object_agg(caja, valor) into y from public._conta_303_libro_por_casilla(v_e, 2031, '1T');
  if y is distinct from v_esp then raise exception 'PRUEBA REQ2 · a: el libro por casilla del 1T no es el esperado: %', y; end if;

  -- b · El cálculo del 1T.
  y := public.conta_impuesto_303_calcular(v_e, 2031, '1T');
  -- Sin un 303 anterior presentado en Sumied, la [110] se pide y no se calcula: se pone a mano a 0 (como lo haría una persona) y se recalcula.
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, origin, manual_reason, source)
  values ((y ->> 'declaracion')::uuid, v_acc, v_e, '110', 0, 'manual', 'prueba REQ2: nada que compensar', '{}'::jsonb)
  on conflict (tax_return_id, box) do update set value = 0, origin = 'manual', manual_reason = 'prueba REQ2: nada que compensar';
  y := public.conta_impuesto_303_calcular(v_e, 2031, '1T');
  -- Las casillas calculadas se leen de la declaración guardada (sin una [110] sabida, el resultado puede no salir pero las casillas sí).
  select jsonb_object_agg(box, value) into x from public.tax_return_box where tax_return_id = (y ->> 'declaracion')::uuid;
  for k in select jsonb_object_keys(v_esp) loop
    if (x ->> k)::numeric is distinct from (v_esp ->> k)::numeric then
      raise exception 'PRUEBA REQ2 · b: la [%] calculada es % (y era %): %', k, x ->> k, v_esp ->> k, x;
    end if;
  end loop;
  if (x ->> '27')::numeric is distinct from 298.95 then raise exception 'PRUEBA REQ2 · b: la [27] calculada es %.', x ->> '27'; end if;

  -- c · El 2T: la emitida de antes con dos tramos no se sabe colocar.
  x := public.conta_impuesto_303_desde_libro(v_e, 2031, '2T');
  if (x -> 'no_sabe' ->> 'recargo')::int is distinct from 1 then raise exception 'PRUEBA REQ2 · c: el 2T tenía que decir «recargo» = 1: %', x -> 'no_sabe'; end if;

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
      raise exception 'PRUEBA REQ2 · d: % da % (y era % / %).', c.v, n, c.cajas, c.no_sabe;
    end if;
  end loop;
  raise notice 'PRUEBA REQ2: en verde (a, b, c y d).';
end $$;
rollback;

  v_esp := '{"01": 100.00, "02": 4.00, "03": 300.00, "04": 30.00, "05": 1050.00, "06": 220.50, "33": 1450.00, "34": 254.50,
             "35": 100.00, "36": 0.50, "599": 200.00, "600": 2.80, "601": 950.00, "602": 49.40, "41": 100.00, "42": 1.75,
             "47": 308.95, "605": 100.00, "606": 21.00, "48": 100.00, "49": 21.00, "64": 21.00, "65": 287.95, "84": 287.95, "86": 287.95,
             "99": 1450.00, "108": 1450.00}';

  -- a · Las casillas del 390 de 2031, sin corte: exactas, ni una de más.
  select jsonb_object_agg(box, value) into x from public.conta_impuesto_390_casillas(v_e, 2031);
  if x is distinct from v_esp then
    for k in select jsonb_object_keys(v_esp || x) loop
      if (x ->> k)::numeric is distinct from (v_esp ->> k)::numeric then
        raise exception 'PRUEBA REQ2 · a: la [%] es % (y era %).', k, x ->> k, v_esp ->> k;
      end if;
    end loop;
  end if;

  -- b · El 1T del 303 (REQ1) da 298,95 en la [27]: el 390 lleva esos mismos importes (más los 10 del tramo de la 9106, del 2T).
  y := public.conta_impuesto_303_desde_libro(v_e, 2031, '1T');
  if (y ->> '27')::numeric is distinct from 298.95 or (x ->> '47')::numeric is distinct from 308.95 then
    raise exception 'PRUEBA REQ2 · b: [27] del 303 % y [47] del 390 % (y eran 298,95 y 308,95).', y ->> '27', x ->> '47';
  end if;

  -- c · El cálculo guarda las casillas y el aviso «sin casilla» cuenta solo la 9106 (recargo que no casa).
  y := public.conta_impuesto_390_calcular(v_e, 2031);
  select jsonb_object_agg(box, value) into x from public.tax_return_box where tax_return_id = (y ->> 'declaracion')::uuid;
  for k in select unnest(array['35','36','599','600','601','602','41','42','47']) loop
    if (x ->> k)::numeric is distinct from (v_esp ->> k)::numeric then
      raise exception 'PRUEBA REQ2 · c: la [%] guardada es % (y era %).', k, x ->> k, v_esp ->> k;
    end if;
  end loop;
  if (select detail ->> 'tramos' from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid and check_key = 'unmapped_390')::int is distinct from 1 then
    raise exception 'PRUEBA REQ2 · c: el aviso «sin casilla» tenía que contar solo la emitida que no casa: %',
      (select detail from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid and check_key = 'unmapped_390');
  end if;
  raise notice 'PRUEBA REQ2: en verde (a, b y c).';
end $$;
rollback;

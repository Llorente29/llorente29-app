-- supabase/staging/sql/20261218_cua1_303_como_erp10_prueba.sql
--
-- SOLO STAGING. Prueba del CUA1 (20261218T0900_0f2omo_cua1_303_como_erp10), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia.
--
-- En la empresa de la gestoría de ejemplo, puesta en estimación directa (como la autónoma) y con lo de ERP10 inventado dentro de
-- la transacción (T11), en el año 2031 (sin nada suyo):
--   1T: una emitida de 1.000,00 al 21 % y una recibida de Irlanda autoliquidada (100,00 / 21,00) que ERP10 tiene como inversión
--       del sujeto pasivo (TipoFactura 7). Su 303 presentado (como en ERP10) dice [07] 800,00 / [09] 168,00 (200,00 de menos),
--       [12]/[13] 100,00 / 21,00 y [28]/[29] 100,00 / 21,00.
--   2T: una emitida de 500,00 al 21 % y una rectificativa de −50,00 al 0 %.
-- Lo que tiene que dar:
--   a. El libro del 1T: la recibida de Irlanda en la [12]/[13] y la [28]/[29] (antes, la [10]/[11] y la [36]/[37] por ser de la UE).
--   b. Lo no declarado del 1T (conta_impuesto_303_regularizacion del 2T): solo [07] 200,00 y [09] 42,00.
--   c. «Desde el libro» y el cálculo del 2T: [07] 700,00 (500 + 200), [09] 147,00, [150] −50,00; y la comprobación lo dice.
--   e. La lista de comprobaciones del 303 (public.tax_return_check) admite «regularization».
--   d. Otra recibida del mismo proveedor, solo en Sumied (sin TipoFactura), también a la [12]/[13] (la del proveedor en ERP10).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CUA1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_impuesto_303_regularizacion(uuid,integer,text)') is null
     or strpos(pg_get_functiondef('public.conta_impuesto_303_cajas(public.vat_book_entry)'::regprocedure), 'CUA1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), 'CUA1') = 0 then
    raise exception 'PRUEBA CUA1 · 0: falta la 20261218T0900 delante.';
  end if;
end $$;
set local statement_timeout = '120s';

do $$
declare v_acc constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_r1 uuid; v_r2 uuid; v_t1 uuid; v_ob uuid; x jsonb; y jsonb; v_chk text;
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (v_e, v_acc, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  delete from public.tax_return where company_id = v_e and form_code = '303' and fiscal_year = 2031;
  select id into v_ob from public.tax_obligation where company_id = v_e and form_code = '303' and valid_to is null and active;
  if v_ob is null then raise exception 'PRUEBA CUA1 · 0: la empresa de ejemplo no presenta el 303.'; end if;

  -- 2031 no tiene festivos cargados (el plazo los necesita): sin ninguno, solo para esta prueba.
  insert into public.tax_holiday_year (year, scope, source_key, provisional_reason)
  select 2031, s, 'boe-fiestas-laborales-2026', 'prueba' from unnest(array['ES', 'ES-MD']) s on conflict do nothing;
  -- Las emitidas (traídas de ERP10, como las de la autónoma).
  insert into public.conta_estimacion_emitida (account_id, company_id, ejercicio, numero, factura, fecha, actividad_erp10, grupo, tramos, base, iva, total)
  values (v_acc, v_e, 2031, 9001, '2031/1/1', '2031-02-10', 2, '01', '[{"pct": 21, "base": 1000, "cuota": 210}]', 1000, 210, 1210),
         (v_acc, v_e, 2031, 9002, '2031/1/2', '2031-05-10', 2, '01', '[{"pct": 21, "base": 500, "cuota": 105}]', 500, 105, 605),
         (v_acc, v_e, 2031, 9003, '2031/2/1', '2031-05-20', 2, '01', '[{"pct": 0, "base": -50, "cuota": 0}]', -50, 0, -50);

  -- La recibida de Irlanda autoliquidada (el total es la base): ERP10 la tiene con TipoFactura 7.
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (v_acc, v_e, 'CUA1-IE-1', '2031-03-31', 'IE0000000X', 100, 21, 100, 'aprobada', 'invoice') returning id into v_r1;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo) values (v_acc, v_e, 'recibida', v_r1, '01');
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
  values (v_acc, v_e, 'recibida', 2031, 2, 9001, v_r1, 'nueva');
  insert into public.conta_estimacion_erp10_tipo (account_id, company_id, ejercicio, actividad, numero, tipo_factura) values (v_acc, v_e, 2031, 2, 9001, 7);
  -- d · Otra del mismo proveedor, solo en Sumied.
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (v_acc, v_e, 'CUA1-IE-2', '2031-04-30', 'IE0000000X', 40, 8.4, 40, 'aprobada', 'invoice') returning id into v_r2;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo) values (v_acc, v_e, 'recibida', v_r2, '01');
  -- Una recibida solo de Sumied va al trimestre en que llegó (conta_estimacion_llegada, que se apunta al entrar): llegó en el 2T.
  update public.conta_estimacion_llegada set llegada_en = '2031-04-30 10:00+02' where account_id = v_acc and documento_id = v_r2;
  if not found then
    insert into public.conta_estimacion_llegada (account_id, company_id, documento_id, llegada_en) values (v_acc, v_e, v_r2, '2031-04-30 10:00+02');
  end if;

  -- El 1T presentado (como en ERP10): 200,00 de menos en la [07].
  insert into public.tax_return (account_id, company_id, obligation_id, form_code, fiscal_year, cadence, period, due_date, status, result_kind, amount,
                                 filed_at, filed_via, aeat_csv)
  values (v_acc, v_e, v_ob, '303', 2031, 'quarterly', '1T', '2031-04-20', 'filed', 'to_pay', 168, now(), 'outside', 'CUA1PRUEBA') returning id into v_t1;
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value)
  select v_t1, v_acc, v_e, k, v from (values ('07', 800::numeric), ('09', 168), ('12', 100), ('13', 21), ('28', 100), ('29', 21), ('27', 189), ('45', 21), ('46', 168)) t(k, v);

  -- a · El libro del 1T.
  select jsonb_object_agg(caja, valor) into x from public._conta_303_libro_por_casilla(v_e, 2031, '1T');
  if x is distinct from '{"07": 1000.00, "09": 210.00, "12": 100.00, "13": 21.00, "28": 100.00, "29": 21.00}'::jsonb then
    raise exception 'PRUEBA CUA1 · a: el libro del 1T no es el de ERP10: %', x;
  end if;
  -- b · Lo no declarado del 1T.
  select jsonb_object_agg(caja, valor) into x from public.conta_impuesto_303_regularizacion(v_e, 2031, '2T');
  if x is distinct from '{"07": 200.00, "09": 42.00}'::jsonb then raise exception 'PRUEBA CUA1 · b: lo no declarado no es [07] 200 / [09] 42: %', x; end if;
  if exists (select 1 from public.conta_impuesto_303_regularizacion(v_e, 2031, '1T')) then raise exception 'PRUEBA CUA1 · b: el 1T no tiene nada antes.'; end if;
  -- c · El 2T, desde el libro y calculado.
  x := public.conta_impuesto_303_desde_libro(v_e, 2031, '2T') -> 'casillas';
  if x is distinct from '{"07": 700.00, "09": 147.00, "150": -50.00, "152": 0.00, "12": 40.00, "13": 8.40, "28": 40.00, "29": 8.40}'::jsonb then
    raise exception 'PRUEBA CUA1 · c/d: el 2T desde el libro no es el esperado: %', x;
  end if;
  y := public.conta_impuesto_303_calcular(v_e, 2031, '2T');
  if (y -> 'casillas' ->> '07')::numeric <> 700 or (y -> 'casillas' ->> '150')::numeric <> -50 or (y -> 'casillas' ->> '12')::numeric <> 40 then
    raise exception 'PRUEBA CUA1 · c: el 2T calculado no es el esperado: %', y -> 'casillas';
  end if;
  select title into v_chk from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid and check_key = 'regularization';
  if v_chk is null or strpos(v_chk, '[07] 200,00') = 0 then raise exception 'PRUEBA CUA1 · c: la comprobación no lo dice: %', v_chk; end if;
  raise notice 'PRUEBA CUA1: en verde (a, b, c y d).';
end $$;
rollback;

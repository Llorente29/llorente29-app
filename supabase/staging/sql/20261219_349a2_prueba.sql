-- supabase/staging/sql/20261219_349a2_prueba.sql
--
-- SOLO STAGING. Prueba de 349a2 (20261219T1700_lmkbpw_349a2_fichero), que el ensayo pone delante en la misma sesión (la 349a1 ya está).
-- Todo en una transacción con ROLLBACK: staging no cambia. Datos INVENTADOS (T11).
-- Cubre conta_impuesto_349_fichero (cerrojos: errores, abono sin enlace sin confirmación guardada, avisos) y conta_impuesto_349_fuera.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA 349a2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_impuesto_349_fichero(uuid,uuid)') is null then
    raise exception 'PRUEBA 349a2 · 0: falta la 20261219T1700 delante.';
  end if;
end $$;
set local statement_timeout = '120s';

do $$
declare v_acc constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_p1 uuid; v_p2 uuid; v_p2a uuid; v_p3 uuid; v_p4 uuid; v_ab uuid; v_ob uuid; v_ob390 uuid; x jsonb; y jsonb; n int;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (v_e, v_acc, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  delete from public.tax_return where company_id = v_e and form_code = '349' and fiscal_year in (2025, 2027);
  delete from public.conta_349_clave_proveedor where company_id = v_e;

  -- Recibidas de ERP10, autoliquidadas: el total de la factura es la base (sin I.V.A.), con una cuota de I.V.A. que no cobra el proveedor.
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, issuer_name, tax_base_total, tax_total, grand_total, status, doc_kind, vat_operation)
  values (v_acc, v_e, 'T349-1', '2027-02-05', 'FR12345678901', 'Proveedor inventado FR', 1000, 210, 1000, 'aprobada', 'invoice', 'intra_bienes') returning id into v_p1;
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, issuer_name, tax_base_total, tax_total, grand_total, status, doc_kind, vat_operation)
  values (v_acc, v_e, 'T349-2', '2027-02-10', 'DE123456789', 'Proveedor inventado DE', 500, 105, 500, 'aprobada', 'invoice', 'intra_servicios') returning id into v_p2;
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, issuer_name, tax_base_total, tax_total, grand_total, status, doc_kind, vat_operation)
  values (v_acc, v_e, 'T349-2A', '2027-02-20', 'DE123456789', 'Proveedor inventado DE', 100, 21, 100, 'aprobada', 'credit_note', 'intra_servicios') returning id into v_p2a;
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, issuer_name, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (v_acc, v_e, 'T349-3', '2027-02-12', 'NL123456789B01', 'Proveedor inventado NL', 200, 42, 200, 'aprobada', 'invoice') returning id into v_p3;
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, issuer_name, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (v_acc, v_e, 'T349-4', '2027-02-15', '853863751', 'Proveedor inventado sin prefijo', 80, 16.8, 80, 'aprobada', 'invoice') returning id into v_p4;
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, issuer_name, tax_base_total, tax_total, grand_total, status, doc_kind, vat_operation, corrects_invoice_id)
  values (v_acc, v_e, 'T349-1A', '2027-04-10', 'FR12345678901', 'Proveedor inventado FR', 300, 63, 300, 'aprobada', 'credit_note', 'intra_bienes', v_p1) returning id into v_ab;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo)
  select v_acc, v_e, 'recibida', i, '01' from unnest(array[v_p1, v_p2, v_p2a, v_p3, v_p4, v_ab]) i;
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
  select v_acc, v_e, 'recibida', 2027, 2, 900 + row_number() over (), i, 'nueva' from unnest(array[v_p1, v_p2, v_p2a, v_p3, v_p4, v_ab]) i;

  -- Sin P4 (sin NIF de la UE) ni abono de otro periodo: lo que queda en el 1T son P1 (A 1.000), P2 (I 500 − abono 100 sin enlace) y P3 (sin clave).
  delete from public.conta_estimacion_grupo where documento_id in (v_p4, v_ab);
  delete from public.conta_estimacion_erp10 where documento_id in (v_p4, v_ab);
  delete from public.supplier_invoice where id in (v_p4, v_ab);

  select id into v_ob from public.tax_obligation where company_id = v_e and form_code = '349' and valid_to is null and active;
  if v_ob is null then
    select id into v_ob390 from public.tax_obligation where company_id = v_e and form_code = '390' and valid_to is null and active;
    if v_ob390 is null then raise exception 'PRUEBA 349a2 · 0: la empresa de ejemplo no tiene el 390 del que copiar la obligación del 349.'; end if;
    insert into public.tax_obligation (account_id, company_id, form_code, cadence, active, origin, valid_from, why)
    select account_id, company_id, '349', 'quarterly', true, origin, valid_from, 'prueba 349a2' from public.tax_obligation where id = v_ob390
    returning id into v_ob;
  end if;
  update public.tax_obligation set cadence = 'quarterly' where id = v_ob;

  -- a · Con la clave de P3 sin decir, hay un error: no hay fichero.
  y := public.conta_impuesto_349_calcular(v_e, 2027, '1T');
  begin
    perform public.conta_impuesto_349_fichero((y ->> 'declaracion')::uuid, null);
    raise exception 'PRUEBA 349a2 · a: con un error sin resolver no debía dar el fichero.';
  exception when sqlstate '22023' then
    if sqlerrm not like '%que resolver%' then raise exception 'PRUEBA 349a2 · a: el mensaje no es el del error: %', sqlerrm; end if;
  end;

  -- b · Marcada la clave: queda el aviso del abono sin su factura (y los que haya). Sin confirmación guardada del abono, no hay fichero,
  --     aunque los demás avisos estén dados por buenos.
  perform public.conta_349_marcar_clave(v_e, 'NL123456789B01', 'I');
  y := public.conta_impuesto_349_calcular(v_e, 2027, '1T');
  update public.tax_return_check set accepted_at = now(), accepted_reason = 'prueba'
   where tax_return_id = (y ->> 'declaracion')::uuid and result = 'warning' and check_key <> 'eu_349_correction';
  if not exists (select 1 from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid and check_key = 'eu_349_correction' and result = 'warning') then
    raise exception 'PRUEBA 349a2 · b: el abono sin enlace debía dar un aviso: %', (select jsonb_object_agg(check_key, result) from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid);
  end if;
  begin
    perform public.conta_impuesto_349_fichero((y ->> 'declaracion')::uuid, null);
    raise exception 'PRUEBA 349a2 · b: sin la confirmación guardada del abono no debía dar el fichero.';
  exception when sqlstate '22023' then
    if sqlerrm not like '%abonos sin la factura%' then raise exception 'PRUEBA 349a2 · b: el mensaje no es el del abono: %', sqlerrm; end if;
  end;

  -- c · Con la confirmación guardada, los datos del fichero: 3 operadores (A 1.000; I 400; I 200) y el número identificativo del 1T.
  update public.tax_return_check set accepted_at = now(), accepted_reason = 'prueba: se compensa en el periodo'
   where tax_return_id = (y ->> 'declaracion')::uuid and check_key = 'eu_349_correction';
  x := public.conta_impuesto_349_fichero((y ->> 'declaracion')::uuid, null);
  if jsonb_array_length(x -> 'operadores') <> 3 or (select sum((o ->> 'base')::numeric) from jsonb_array_elements(x -> 'operadores') o) <> 1600
     or x ->> 'numero' <> '349202721' || '0001' or x ->> 'periodo' <> '1T' or jsonb_array_length(x -> 'rectificaciones') <> 0
     or not exists (select 1 from jsonb_array_elements(x -> 'operadores') o where o ->> 'pais' = 'FR' and o ->> 'numero' = '12345678901' and o ->> 'clave' = 'A') then
    raise exception 'PRUEBA 349a2 · c: los datos del fichero no son los esperados: %', x;
  end if;

  -- d · Recalcular rehace «Lo comprobado»: la confirmación se pierde y hay que darla otra vez.
  y := public.conta_impuesto_349_calcular(v_e, 2027, '1T');
  update public.tax_return_check set accepted_at = now(), accepted_reason = 'prueba' where tax_return_id = (y ->> 'declaracion')::uuid and check_key <> 'eu_349_correction' and result = 'warning';
  begin
    perform public.conta_impuesto_349_fichero((y ->> 'declaracion')::uuid, null);
    raise exception 'PRUEBA 349a2 · d: tras recalcular, la confirmación debía haberse perdido.';
  exception when sqlstate '22023' then null;
  end;

  -- e · «Ya lo presenté fuera»: CSV mal formado, fecha futura y fecha dentro del periodo se niegan; uno bueno (2025, 1T) queda presentado y con candado.
  begin perform public.conta_impuesto_349_fuera(v_e, 2025, '1T', 'CORTO', date '2025-05-01', null); raise exception 'PRUEBA 349a2 · e: un CSV corto no valía.';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_impuesto_349_fuera(v_e, 2025, '1T', 'ABCD1234ABCD1234', date '2099-01-01', null); raise exception 'PRUEBA 349a2 · e: una fecha futura no valía.';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_impuesto_349_fuera(v_e, 2025, '1T', 'ABCD1234ABCD1234', date '2025-03-31', null); raise exception 'PRUEBA 349a2 · e: una fecha del propio periodo no valía.';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_impuesto_349_fuera(v_e, 2025, '3', 'ABCD1234ABCD1234', date '2025-05-01', null); raise exception 'PRUEBA 349a2 · e: un periodo que no es de un 349 trimestral no valía.';
  exception when sqlstate '22023' then null; end;
  x := public.conta_impuesto_349_fuera(v_e, 2025, '1T', 'abcd 1234 abcd 1234', date '2025-05-01', '1234567890123');
  if (x ->> 'ok')::boolean is not true or not exists (select 1 from public.tax_return where company_id = v_e and form_code = '349' and fiscal_year = 2025 and period = '1T' and status = 'filed' and filed_via = 'outside' and aeat_csv = 'ABCD1234ABCD1234') then
    raise exception 'PRUEBA 349a2 · e: el 349 de 2025 1T no ha quedado presentado fuera: %', x;
  end if;
  begin perform public.conta_impuesto_349_calcular(v_e, 2025, '1T'); raise exception 'PRUEBA 349a2 · e: un presentado fuera no debía recalcularse.';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_impuesto_349_fichero((select id from public.tax_return where company_id = v_e and form_code = '349' and fiscal_year = 2025 and period = '1T'), null);
    raise exception 'PRUEBA 349a2 · e: de un presentado no hay fichero.';
  exception when sqlstate '22023' then null; end;
  raise notice 'PRUEBA 349a2: en verde (a–e).';
end $$;
rollback;

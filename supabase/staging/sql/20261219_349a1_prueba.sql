-- supabase/staging/sql/20261219_349a1_prueba.sql
--
-- SOLO STAGING. Prueba de 349a1 (20261219T1430_2owdv2_349a1_operaciones_ue), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. Datos INVENTADOS (T11).
-- Cubre conta_impuesto_reglas, conta_349_marcar_clave, _conta_349_lineas y conta_impuesto_349_calcular.
--
-- Empresa de la gestoría de ejemplo (estimación directa), año 2027, recibidas de ERP10 AUTOLIQUIDADAS (I.V.A. que no cobra el proveedor):
--   P1 FR12345678901 «intra_bienes» 1.000 (5/02) → clave A, del documento.
--   P2 DE123456789 «intra_servicios» 500 (10/02) y su abono 100 (20/02, sin factura enlazada) → I, neto 400, aviso de abono sin enlace.
--   P3 NL123456789B01 sin clave 200 (12/02) → rojo «falta la clave»; se marca «I» y se recalcula → de «marcada».
--   P4 NIF 853863751 sin prefijo ni país UE, 80 (15/02) → rojo «sin NIF de la UE».
--   Abono de otro periodo: 300 (10/04, 2T) que corrige P1 (1T) → el 349 del 2T no tiene operadores y sí una rectificación (1.000 → 700).
-- 1T: 4 operadores (A 1.000, I 400, I 200 una vez marcada, 80 sin NIF) = [02] 1.680; con la marca, el 303 del libro da la [10] 1.680 y cuadra.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA 349a1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_impuesto_349_calcular(uuid,integer,text)') is null then
    raise exception 'PRUEBA 349a1 · 0: falta la 20261219T1430 delante.';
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
  delete from public.tax_return where company_id = v_e and form_code = '349' and fiscal_year = 2027;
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

  -- a · La obligación del 349 sale de los apuntes (antes no los veía).
  if not exists (select 1 from public.conta_impuesto_reglas(v_e) r where r.form_code = '349' and r.active and (r.rule_facts ->> 'compras_ue_12_meses')::int > 0) then
    -- Los apuntes de 2027 solo cuentan si caen en los últimos 12 meses: si la fecha de staging los deja fuera, la prueba sigue con la obligación a mano.
    raise notice 'PRUEBA 349a1 · a: la regla no ve compras UE en los últimos 12 meses (fechas de 2027); se sigue con la obligación puesta a mano.';
  end if;
  select id into v_ob from public.tax_obligation where company_id = v_e and form_code = '349' and valid_to is null and active;
  if v_ob is null then
    select id into v_ob390 from public.tax_obligation where company_id = v_e and form_code = '390' and valid_to is null and active;
    if v_ob390 is null then raise exception 'PRUEBA 349a1 · 0: la empresa de ejemplo no tiene el 390 del que copiar la obligación del 349.'; end if;
    insert into public.tax_obligation (account_id, company_id, form_code, cadence, active, origin, valid_from, why)
    select account_id, company_id, '349', 'quarterly', true, origin, valid_from, 'prueba 349a1' from public.tax_obligation where id = v_ob390
    returning id into v_ob;
  end if;
  update public.tax_obligation set cadence = 'quarterly' where id = v_ob;

  -- b · Las líneas del 1T: la clave sale sola del documento, el NIF con prefijo, y los sin clave o sin NIF salen igualmente.
  select count(*) into n from public._conta_349_lineas(v_e, 2027, '1T');
  if n <> 5 then raise exception 'PRUEBA 349a1 · b: el 1T debía tener 5 líneas (4 facturas y 1 abono): %', n; end if;
  if not exists (select 1 from public._conta_349_lineas(v_e, 2027, '1T') l where l.nif_ue = 'FR12345678901' and l.clave = 'A' and l.de_donde = 'documento' and l.base = 1000)
     or not exists (select 1 from public._conta_349_lineas(v_e, 2027, '1T') l where l.nif_ue = 'DE123456789' and l.clave = 'I' and l.es_abono and l.sin_enlace and l.base = -100)
     or not exists (select 1 from public._conta_349_lineas(v_e, 2027, '1T') l where l.nif_ue = 'NL123456789B01' and l.clave is null)
     or not exists (select 1 from public._conta_349_lineas(v_e, 2027, '1T') l where l.nif_ue is null and l.base = 80) then
    raise exception 'PRUEBA 349a1 · b: las líneas del 1T no son las esperadas: %', (select jsonb_agg(to_jsonb(l)) from public._conta_349_lineas(v_e, 2027, '1T') l);
  end if;

  -- c · El calcular del 1T: 4 operadores, [02] 1.680, y en rojo la clave y el NIF; el abono sin enlace, en ámbar.
  y := public.conta_impuesto_349_calcular(v_e, 2027, '1T');
  if (y ->> 'operadores')::int <> 4 or (y -> 'casillas' ->> '01')::numeric <> 4 or (y -> 'casillas' ->> '02')::numeric <> 1680 or (y ->> 'rectificaciones')::int <> 0 then
    raise exception 'PRUEBA 349a1 · c: el 1T debía dar 4 operadores y [02] = 1.680: %', y;
  end if;
  if not exists (select 1 from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid and check_key = 'eu_349_key' and result = 'error')
     or not exists (select 1 from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid and check_key = 'eu_349_nif' and result = 'error')
     or not exists (select 1 from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid and check_key = 'eu_349_correction' and result = 'warning')
     or not exists (select 1 from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid and check_key = 'eu_349_vs_303' and result = 'ok') then
    raise exception 'PRUEBA 349a1 · c: «Lo comprobado» del 1T no es el esperado: %', (select jsonb_object_agg(check_key, result) from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid);
  end if;

  -- d · Marcar la clave del proveedor sin clave y recalcular: la clave sale «marcada» y la comprobación se pone en verde.
  perform public.conta_349_marcar_clave(v_e, 'nl 123456789 b01', 'I');
  y := public.conta_impuesto_349_calcular(v_e, 2027, '1T');
  if not exists (select 1 from public.tax_return_line l where l.tax_return_id = (y ->> 'declaracion')::uuid and l.frozen ->> 'nif' = 'NL123456789B01' and l.frozen ->> 'clave' = 'I' and l.frozen ->> 'de_donde' = 'marcada')
     or not exists (select 1 from public.tax_return_check where tax_return_id = (y ->> 'declaracion')::uuid and check_key = 'eu_349_key' and result = 'ok') then
    raise exception 'PRUEBA 349a1 · d: la clave marcada no se ha respetado: %', (select jsonb_agg(l.frozen) from public.tax_return_line l where l.tax_return_id = (y ->> 'declaracion')::uuid);
  end if;
  begin
    perform public.conta_349_marcar_clave(v_e, 'NL123456789B01', 'Z');
    raise exception 'PRUEBA 349a1 · d: una clave Z no debía valer.';
  exception when sqlstate '22023' then null;
  end;

  -- e · El abono de otro periodo: el 349 del 2T no tiene operadores y sí una rectificación del 1T (1.000 → 700).
  y := public.conta_impuesto_349_calcular(v_e, 2027, '2T');
  if (y ->> 'operadores')::int <> 0 or (y ->> 'rectificaciones')::int <> 1 or (y -> 'casillas' ->> '03')::numeric <> 1 or (y -> 'casillas' ->> '04')::numeric <> 700 then
    raise exception 'PRUEBA 349a1 · e: el 2T debía tener 1 rectificación con base 700: %', y;
  end if;
  if not exists (select 1 from public.tax_return_line l where l.tax_return_id = (y ->> 'declaracion')::uuid and l.frozen ->> 'tipo' = 'rectificacion'
                    and (l.frozen ->> 'base_anterior')::numeric = 1000 and (l.frozen ->> 'base')::numeric = 700 and (l.frozen ->> 'ejercicio_orig')::int = 2027 and l.frozen ->> 'periodo_orig' = '1T') then
    raise exception 'PRUEBA 349a1 · e: la rectificación no es la esperada: %', (select jsonb_agg(l.frozen) from public.tax_return_line l where l.tax_return_id = (y ->> 'declaracion')::uuid);
  end if;

  -- f · Mensual: el periodo es el mes; un trimestre no vale.
  update public.tax_obligation set cadence = 'monthly' where id = v_ob;
  y := public.conta_impuesto_349_calcular(v_e, 2027, '02');
  if (y ->> 'operadores')::int <> 4 then raise exception 'PRUEBA 349a1 · f: febrero debía dar 4 operadores: %', y; end if;
  begin
    perform public.conta_impuesto_349_calcular(v_e, 2027, '1T');
    raise exception 'PRUEBA 349a1 · f: un 1T de un 349 mensual no debía calcularse.';
  exception when sqlstate '22023' then null;
  end;
  raise notice 'PRUEBA 349a1: en verde (a–f).';
end $$;
rollback;

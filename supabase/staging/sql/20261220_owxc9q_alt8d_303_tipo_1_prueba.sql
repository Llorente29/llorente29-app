-- supabase/staging/sql/20261220_owxc9q_alt8d_303_tipo_1_prueba.sql
--
-- SOLO STAGING. Prueba del ALT8d (20261220T1100), que el ensayo de staging pone delante en la misma sesión. Todo en una transacción con
-- ROLLBACK: staging no cambia. En la gestoría de ejemplo del núcleo. Todo inventado (T11). Recibidas traídas de ERP10:
--   1. española, total = base (1,00 de cuota sobre 10,00), TipoFactura 1: no se autoliquida: solo [28]/[29];
--   2. igual, TipoFactura 0 (ejercicio viejo): por sus totales, como siempre: ISP, [12]/[13] y [28]/[29];
--   3. igual, sin TipoFactura guardado: igual que la 2;
--   4. de Francia que COBRA el I.V.A. (10,00 + 1,00 = 11,00), TipoFactura 3: intracomunitaria, [10]/[11] y [36]/[37];
--   5. igual que la 4 sin TipoFactura: normal, [28]/[29], como siempre;
--   6. española, total = base, TipoFactura 7: ISP.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA ALT8d: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), 'ALT8d') = 0 then
    raise exception 'PRUEBA ALT8d · 0: falta la 20261220T1100 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2a8d8-0000-4000-8000-0000000000e9';
  v_inv uuid; v text; i int; tipos int[] := array[1, 0, null, 3, null, 7];
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values (emp, a, 'AUTONOMO DE PRUEBA ALT8D', '00000001R', 'nif_es', 'self_employed', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada');
  for i in 1 .. 6 loop
    insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
    values (a, emp, 'ALT8D-' || i, '2031-02-10', case when i in (4, 5) then 'FR00000000000' else 'B00000431' end, 10, 1, case when i in (4, 5) then 11 else 10 end, 'aprobada', 'invoice') returning id into v_inv;
    insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount, surcharge_amount, import_position)
    values (a, v_inv, 10, 10, 1, 0, 1);
    insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo) values (a, emp, 'recibida', v_inv, '14');
    delete from public.conta_estimacion_llegada l where l.account_id = a and l.documento_id = v_inv;
    insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
    values (a, emp, 'recibida', 2031, 1, i, v_inv, 'nueva');
    if tipos[i] is not null then
      insert into public.conta_estimacion_erp10_tipo (account_id, company_id, ejercicio, actividad, numero, tipo_factura)
      values (a, emp, 2031, 1, i, tipos[i]);
    end if;
  end loop;

  select string_agg(ap.number || '|' || ap.reverse_charge || '|' || array_to_string(cj.cajas, ','), ';' order by ap.number) into v
    from public.conta_impuesto_303_apuntes(emp, 2031, '1T') ap cross join lateral public.conta_impuesto_303_cajas(ap) cj
   where ap.source_type = 'supplier_invoice';
  if v is distinct from 'ALT8D-1|false|28,29;ALT8D-2|true|12,13,28,29;ALT8D-3|true|12,13,28,29;ALT8D-4|false|10,11,36,37;ALT8D-5|false|28,29;ALT8D-6|true|12,13,28,29' then
    raise exception 'PRUEBA ALT8d: no es lo esperado: %', v;
  end if;
  raise notice 'PRUEBA ALT8d: verde (%).', v;
end $$;

rollback;

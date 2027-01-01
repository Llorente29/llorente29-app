-- supabase/staging/sql/20270101_fichero_111_115_prueba.sql
--
-- SOLO STAGING. Prueba de conta_impuesto_retenciones_fichero (20270101T1400, rama claude/project-thread-173p4y), que el ensayo pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK. Empresa de la gestoría de ejemplo, datos inventados (T11), en el 1T de 2027.
--   1. Un 111 y un 115 calculados desde los libros de un autónomo: los datos del fichero, uno a uno, con los apellidos y el nombre aparte.
--   2. Domiciliado: tipo U con su cuenta. 3. No sale con un aviso sin mirar, con un error, sin «APELLIDOS, NOMBRE», sin nada retenido, con sueldos sin retención ni ya presentado.
--   4. Solo la llama el servidor. 5. La vuelta atrás la quita.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA 111/115: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_impuesto_retenciones_fichero(uuid)') is null then raise exception 'PRUEBA 111/115 · 0: falta la 20270101T1400 delante.'; end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

create function pg_temp.dice(p_return uuid, p_que text, p_donde text) returns void language plpgsql as $$
declare v_msg text;
begin
  begin perform public.conta_impuesto_retenciones_fichero(p_return); exception when others then v_msg := sqlerrm; end;
  if v_msg is null or v_msg not like p_que then raise exception 'PRUEBA 111/115 · %: tenía que decir «%» y dice «%».', p_donde, p_que, coalesce(v_msg, 'nada: ha dado el fichero'); end if;
end $$;

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  act constant uuid := 'a2e20000-0000-4000-8000-0000000000a2'; r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); r3 uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  w_pro uuid; w_alq uuid; x jsonb; d111 uuid; d115 uuid;
begin
  select id into w_pro from public.withholding_rate where code = 'profesional' and is_system;
  select id into w_alq from public.withholding_rate where code = 'alquiler' and is_system;
  update public.company set entity_kind = 'self_employed', legal_name = 'APELLIDO INVENTADO, NOMBRE' where id = emp;
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, vat_regime, income_group, expense_group)
  values (act, a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA 111', not exists (select 1 from public.company_activity where company_id = emp and is_main), 'general', '01', '18');
  delete from public.tax_return where company_id = emp and form_code in ('111', '115');
  delete from public.tax_obligation where company_id = emp and form_code in ('111', '115');
  insert into public.tax_obligation (account_id, company_id, form_code, cadence, active, origin, why, reason, valid_from, payment_mode)
  select a, emp, f, 'quarterly', true, 'added', 'Prueba 111/115', 'Prueba 111/115', '2020-01-01', 'none' from unnest(array['111', '115']) f;
  insert into public.supplier_invoice (id, account_id, company_id, doc_kind, status, invoice_number, invoice_date, issuer_name, issuer_tax_id,
                                       tax_base_total, tax_total, grand_total, withholding_rate_id, withholding_base, withholding_amount, created_at)
  values (r1, a, emp, 'invoice', 'aprobada', 'FIC-R1', '2027-01-20', 'Profesional inventado', 'B00000011', 1000, 210, 1060, w_pro, 1000, 150, '2027-01-21'),
         (r2, a, emp, 'invoice', 'aprobada', 'FIC-R2', '2027-03-01', 'Arrendador inventado', 'B00000013', 1000, 210, 1020, w_alq, 1000, 190, '2027-03-02');
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo) select a, emp, 'recibida', y, '07' from unnest(array[r1, r2]) y;
  insert into public.conta_estimacion_llegada (documento_id, account_id, company_id, llegada_en, medida)
  values (r1, a, emp, '2027-01-21 10:00+01', 'al_guardar'), (r2, a, emp, '2027-03-02 10:00+01', 'al_guardar')
  on conflict (documento_id) do update set llegada_en = excluded.llegada_en, medida = excluded.medida;
  insert into public.conta_estimacion_personal (account_id, company_id, actividad_id, ejercicio, mes, linea, trabajadores, sueldo, base_irpf, cuota_irpf) values (a, emp, act, 2027, 1, 1, 2, 3000, 3000, 300);

  -- 1 · Los datos del fichero.
  d111 := (public.conta_impuesto_retenciones_calcular(emp, 2027, '1T', '111')->>'declaracion')::uuid;
  d115 := (public.conta_impuesto_retenciones_calcular(emp, 2027, '1T', '115')->>'declaracion')::uuid;
  x := public.conta_impuesto_retenciones_fichero(d111);
  if x->>'modelo' <> '111' or x->>'periodo' <> '1T' or (x->>'ejercicio')::int <> 2027 or x->>'tipo' <> 'I' or x->>'nombre' <> 'APELLIDO INVENTADO' or x->>'nombre_pila' <> 'NOMBRE' or x->>'iban' is not null
     or (x#>>'{casillas,01}')::numeric <> 2 or (x#>>'{casillas,02}')::numeric <> 3000 or (x#>>'{casillas,03}')::numeric <> 300 or (x#>>'{casillas,07}')::numeric <> 1
     or (x#>>'{casillas,08}')::numeric <> 1000 or (x#>>'{casillas,09}')::numeric <> 150 or (x#>>'{casillas,28}')::numeric <> 450 or (x#>>'{casillas,30}')::numeric <> 450 then
    raise exception 'PRUEBA 111/115 · 1a: los datos del 111: %', x - 'nif'; end if;
  x := public.conta_impuesto_retenciones_fichero(d115);
  if x->>'modelo' <> '115' or (x#>>'{casillas,01}')::numeric <> 1 or (x#>>'{casillas,02}')::numeric <> 1000 or (x#>>'{casillas,03}')::numeric <> 190 or (x#>>'{casillas,05}')::numeric <> 190 then
    raise exception 'PRUEBA 111/115 · 1b: los datos del 115: %', x - 'nif'; end if;

  -- 2 · Domiciliado.
  insert into public.treasury_account (id, account_id, company_id, name, kind, iban) values (b, a, emp, 'Banco de prueba 111', 'bank', 'ES0000000000000000000000');
  update public.tax_return set payment_mode = 'direct_debit', payment_treasury_account_id = b where id = d115;
  x := public.conta_impuesto_retenciones_fichero(d115);
  if x->>'tipo' <> 'U' or x->>'iban' <> 'ES0000000000000000000000' then raise exception 'PRUEBA 111/115 · 2: domiciliado, tipo U con su cuenta: %', x->>'tipo'; end if;

  -- 3 · Cuándo no sale.
  update public.company set legal_name = 'NOMBRE SIN COMA' where id = emp;
  perform pg_temp.dice(d115, '%«APELLIDOS, NOMBRE»%', '3a');
  update public.company set legal_name = 'APELLIDO INVENTADO, NOMBRE' where id = emp;
  insert into public.supplier_invoice (id, account_id, company_id, doc_kind, status, invoice_number, invoice_date, issuer_name, issuer_tax_id, tax_base_total, tax_total, grand_total, created_at)
  values (r3, a, emp, 'invoice', 'en_revision', 'FIC-R3', '2027-03-10', 'Sin guardar', 'B00000015', 300, 63, 363, '2027-03-11');
  d111 := (public.conta_impuesto_retenciones_calcular(emp, 2027, '1T', '111')->>'declaracion')::uuid;
  perform pg_temp.dice(d111, 'Antes, mira el aviso%', '3b');
  update public.tax_return_check set result = 'error' where tax_return_id = d111 and check_key = 'payees_111';
  perform pg_temp.dice(d111, 'Este 111 tiene una cosa que resolver%', '3c');
  d115 := (public.conta_impuesto_retenciones_calcular(emp, 2027, '2T', '115')->>'declaracion')::uuid;
  perform pg_temp.dice(d115, '%no se pagó nada con retención: el 115 no se presenta.', '3d');
  update public.tax_return set status = 'filed', filed_at = now(), filed_via = 'outside', aeat_csv = 'PRUEBA0000000000' where id = d111;
  perform pg_temp.dice(d111, 'Este 111 está «%»: el fichero sale de uno calculado y sin presentar.', '3e');

  -- 3f · Con diario: una nómina sin retención también va en el 111, y el cálculo no la pone.
  update public.company set entity_kind = 'company' where id = emp;
  update public.company_tax_profile set tax_regime = null where company_id = emp;
  if public._conta_303_estimacion(emp) then raise exception 'PRUEBA 111/115 · 3f: la empresa de la prueba tenía que llevar diario.'; end if;
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
  select a, emp, 'P111-2027', '2027-01-01', '2027-12-31' where not exists (select 1 from public.fiscal_year where company_id = emp and date '2027-04-30' between starts_on and ends_on);
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
  select a, emp, (select plan from public.company_account where company_id = emp limit 1), k, left(k, 3), 'Cuenta ' || k, 'own', 'manual'
    from unnest(array['64000000', '46500000']) k where not exists (select 1 from public.company_account where company_id = emp and code = k);
  x := to_jsonb(public.journal_entry_proponer(emp, jsonb_build_object('series', 4, 'fecha', '2027-04-30', 'concepto', 'Nómina inventada', 'source_type', 'manual', 'confianza', 'seguro', 'porque', 'Prueba 111/115'),
    '[{"cuenta":"64000000","debe":1500,"haber":0,"comun":true},{"cuenta":"46500000","debe":0,"haber":1500,"comun":true}]'::jsonb, null, 'Prueba'));
  perform public.journal_entry_validar((x->>'id')::uuid, 'Prueba');
  d111 := (public.conta_impuesto_retenciones_calcular(emp, 2027, '2T', '111')->>'declaracion')::uuid;
  perform pg_temp.dice(d111, 'En el 2T hay 1.500,00 € de sueldos sin retención%', '3f');
  -- Con esa base ya en la [02] (el sueldo en un asiento y la retención en otro), no es un sueldo de menos.
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, origin, source, manual_reason) values (d111, a, emp, '02', 1500, 'manual', '{}', 'Prueba 111/115');
  begin perform public.conta_impuesto_retenciones_fichero(d111); exception when others then
    if sqlerrm like '%sueldos sin retención%' then raise exception 'PRUEBA 111/115 · 3g: la base ya está en la [02] y la sigue echando en falta.'; end if; end;

  -- 4 · Solo el servidor.
  if has_function_privilege('authenticated', 'public.conta_impuesto_retenciones_fichero(uuid)', 'execute') or has_function_privilege('anon', 'public.conta_impuesto_retenciones_fichero(uuid)', 'execute')
     or not has_function_privilege('service_role', 'public.conta_impuesto_retenciones_fichero(uuid)', 'execute') then raise exception 'PRUEBA 111/115 · 4: solo la llama el servidor.'; end if;
end $$;

-- Como usuario: no la puede llamar, ni para una declaración que no existe.
set local role authenticated;
do $$ declare v_codigo text; begin
  begin perform public.conta_impuesto_retenciones_fichero(gen_random_uuid()); exception when others then v_codigo := sqlstate; end;
  if v_codigo is distinct from '42501' then raise exception 'PRUEBA 111/115 · 4b: un usuario no la llama, y contesta %.', coalesce(v_codigo, 'nada'); end if;
end $$;
reset role;

-- 5 · La vuelta atrás: fuera la función.
\i supabase/vuelta-atras/20270101T1400_173p4y_fichero_111_115.down.sql
do $$ begin
  if to_regprocedure('public.conta_impuesto_retenciones_fichero(uuid)') is not null then raise exception 'PRUEBA 111/115 · 5: la vuelta atrás no quita la función.'; end if;
  raise notice 'PRUEBA 111/115: comprobaciones en verde';
end $$;
rollback;

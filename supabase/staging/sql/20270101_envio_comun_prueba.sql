-- supabase/staging/sql/20270101_envio_comun_prueba.sql
--
-- SOLO STAGING. Prueba de conta_impuesto_envio_preparar y conta_impuesto_envio_fichero (20270101T1600, rama claude/project-thread-173p4y), que el ensayo
-- pone delante en la misma sesión. Todo en una transacción con ROLLBACK, en la gestoría de ejemplo y con datos inventados (T11), en el 1T de 2027.
--   1. Un 115 revisado y domiciliado: da los datos y apunta que sale. 2. Un segundo envío a la vez, no; cuando se sabe cómo acabó el primero, sí.
--   3. No sale sin revisar, con la confirmación de otra persona o de otra declaración, a ingresar sin domiciliar ni con la domiciliación fuera de plazo.
--   4. El fichero apunta su diseño. 5. Solo el servidor. 6. La vuelta atrás las quita.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA envío: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_impuesto_envio_preparar(uuid,uuid,uuid)') is null then raise exception 'PRUEBA envío · 0: falta la 20270101T1600 delante.'; end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

create function pg_temp.dice(p_return uuid, p_user uuid, p_conf uuid, p_que text, p_donde text) returns void language plpgsql as $$
declare v_msg text;
begin
  begin perform public.conta_impuesto_envio_preparar(p_return, p_user, p_conf); exception when others then v_msg := sqlerrm; end;
  if v_msg is null or v_msg not like p_que then raise exception 'PRUEBA envío · %: tenía que decir «%» y dice «%».', p_donde, p_que, coalesce(v_msg, 'nada: ha dejado mandarlo'); end if;
end $$;

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; yo constant uuid := 'c0e20000-0000-4000-8000-0000000000e1';
  act constant uuid := 'a2e20000-0000-4000-8000-0000000000a3'; f1 uuid := gen_random_uuid(); b uuid := gen_random_uuid(); cert uuid := gen_random_uuid(); k uuid := gen_random_uuid(); k2 uuid := gen_random_uuid(); k3 uuid := gen_random_uuid();
  w_alq uuid; d uuid; x jsonb; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_titulo text;
begin
  select id into w_alq from public.withholding_rate where code = 'alquiler' and is_system;
  update public.company set entity_kind = 'self_employed', legal_name = 'APELLIDO INVENTADO, NOMBRE' where id = emp;
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, vat_regime, income_group, expense_group)
  values (act, a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA ENVÍO', not exists (select 1 from public.company_activity where company_id = emp and is_main), 'general', '01', '18');
  delete from public.tax_return where company_id = emp and form_code = '115';
  delete from public.tax_obligation where company_id = emp and form_code = '115';
  insert into public.tax_obligation (account_id, company_id, form_code, cadence, active, origin, why, reason, valid_from, payment_mode)
  values (a, emp, '115', 'quarterly', true, 'added', 'Prueba envío', 'Prueba envío', '2020-01-01', 'none');
  insert into public.supplier_invoice (id, account_id, company_id, doc_kind, status, invoice_number, invoice_date, issuer_name, issuer_tax_id,
                                       tax_base_total, tax_total, grand_total, withholding_rate_id, withholding_base, withholding_amount, created_at)
  values (f1, a, emp, 'invoice', 'aprobada', 'ENV-R1', '2027-03-01', 'Arrendador inventado', 'B00000013', 1000, 210, 1020, w_alq, 1000, 190, '2027-03-02');
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo) values (a, emp, 'recibida', f1, '07');
  insert into public.conta_estimacion_llegada (documento_id, account_id, company_id, llegada_en, medida) values (f1, a, emp, '2027-03-02 10:00+01', 'al_guardar')
  on conflict (documento_id) do update set llegada_en = excluded.llegada_en, medida = excluded.medida;
  insert into public.treasury_account (id, account_id, company_id, name, kind, iban) values (b, a, emp, 'Banco de prueba envío', 'bank', 'ES0000000000000000000000');
  d := (public.conta_impuesto_retenciones_calcular(emp, 2027, '1T', '115')->>'declaracion')::uuid;
  update public.tax_return_check set accepted_at = now(), accepted_by = yo, accepted_reason = 'Prueba envío' where tax_return_id = d and result = 'warning';
  update public.tax_return set due_date_direct_debit = v_hoy where id = d;
  insert into public.tax_certificate (id, owner_account_id, subject_name, subject_tax_id_hash, issuer, serial, valid_from, valid_to, fingerprint_sha256, kind, storage, vault_secret_id)
  values (cert, a, 'CERTIFICADO INVENTADO', repeat('0', 64), 'AC DE PRUEBA', '1', now() - interval '1 day', now() + interval '1 year', repeat('a', 63) || '7', 'other', 'vault', gen_random_uuid());
  insert into public.tax_certificate_confirmation (id, certificate_id, owner_account_id, user_id, action, tax_return_id, company_id, expires_at)
  values (k, cert, a, yo, 'file', d, emp, now() + interval '5 minutes'), (k2, cert, a, yo, 'file', d, emp, now() + interval '5 minutes'), (k3, cert, a, yo, 'file', null, emp, now() + interval '5 minutes');

  -- 3 · Lo que no sale.
  perform pg_temp.dice(d, yo, k, 'Antes de presentar, alguien tiene que revisarla%', '3a');
  perform public.conta_impuesto_revisar(d);
  perform pg_temp.dice(d, gen_random_uuid(), k, 'No puedes presentar los impuestos de esta empresa.', '3b');
  perform pg_temp.dice(d, yo, k3, 'Esa confirmación no es para presentar esta declaración%', '3c');
  perform pg_temp.dice(d, yo, k, 'Desde Sumied, el 115 a ingresar se presenta domiciliado%', '3d');
  update public.tax_return set payment_mode = 'direct_debit', payment_treasury_account_id = b, due_date_direct_debit = v_hoy - 1 where id = d;
  perform pg_temp.dice(d, yo, k, 'Está domiciliado y ese plazo ya pasó (era hasta el %): quita la domiciliación.', '3e');
  update public.tax_return set due_date_direct_debit = v_hoy where id = d;
  if exists (select 1 from public.tax_return_event where tax_return_id = d and detail ? 'envio') then raise exception 'PRUEBA envío · 3f: lo que no sale no apunta un envío.'; end if;

  -- 1 · Sale, con sus datos.
  x := public.conta_impuesto_envio_preparar(d, yo, k);
  if x->>'modelo' <> '115' or x->>'tipo' <> 'U' or x->>'declaracion' <> d::text or x->>'cuenta' <> a::text or (x#>>'{casillas,05}')::numeric <> 190 then
    raise exception 'PRUEBA envío · 1: los datos del 115: %', x - 'nif'; end if;
  -- 2 · Otro a la vez, no; cuando el primero ya tiene respuesta, sí.
  perform pg_temp.dice(d, yo, k2, 'Esta declaración ya se está mandando a Hacienda%', '2a');
  perform public.conta_impuesto_hacienda_apunte(d, yo, 'present', 'error', array['E1'], 'Hacienda no lo ha aceptado (prueba).', '{}');
  perform public.conta_impuesto_envio_preparar(d, yo, k2);

  -- 4 · El diseño.
  perform public.conta_impuesto_envio_fichero(d, true, '[]', 'huella', 'DR115 de prueba');
  select title into v_titulo from public.tax_return_check where tax_return_id = d and check_key = 'file_layout' and result = 'ok';
  if v_titulo is null or v_titulo not like '%(DR115 de prueba)%' then raise exception 'PRUEBA envío · 4: %', v_titulo; end if;
  perform public.conta_impuesto_envio_fichero(d, false, '["Falta algo."]', null, 'DR115 de prueba');
  if not exists (select 1 from public.tax_return_check where tax_return_id = d and check_key = 'file_layout' and result = 'error' and title like '%Falta algo.') then raise exception 'PRUEBA envío · 4b: el fallo no queda apuntado.'; end if;
end $$;

-- 5 · Como usuario: no las puede llamar.
set local role authenticated;
do $$ declare v1 text; v2 text; begin
  begin perform public.conta_impuesto_envio_preparar(gen_random_uuid(), gen_random_uuid(), gen_random_uuid()); exception when others then v1 := sqlstate; end;
  begin perform public.conta_impuesto_envio_fichero(gen_random_uuid(), true, '[]', null, 'x'); exception when others then v2 := sqlstate; end;
  if v1 is distinct from '42501' or v2 is distinct from '42501' then raise exception 'PRUEBA envío · 5: un usuario no las llama, y contestan % y %.', v1, v2; end if;
end $$;
reset role;

-- 6 · La vuelta atrás.
\i supabase/vuelta-atras/20270101T1600_173p4y_envio_comun.down.sql
do $$ begin
  if to_regprocedure('public.conta_impuesto_envio_preparar(uuid,uuid,uuid)') is not null or to_regprocedure('public.conta_impuesto_envio_fichero(uuid,boolean,jsonb,text,text)') is not null then
    raise exception 'PRUEBA envío · 6: la vuelta atrás no las quita.'; end if;
  raise notice 'PRUEBA envío: comprobaciones en verde';
end $$;
rollback;

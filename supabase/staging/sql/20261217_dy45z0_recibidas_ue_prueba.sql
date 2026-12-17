-- supabase/staging/sql/20261217_dy45z0_recibidas_ue_prueba.sql
--
-- SOLO STAGING O LOCAL. Prueba del UE1 (20261217T2050_dy45z0_recibidas_ue). Todo en una transacción con ROLLBACK, en la
-- empresa A de las semillas de staging, con proveedores y facturas inventados (T11). Nombra lo nuevo:
-- public._conta_pais_ue_del_nif(text), public.tg_conta_proveedor_ue(), public.conta_proveedor_ue_puesto,
-- public._conta_recibida_ue(uuid), public.tg_conta_recibida_ue() y public.conta_recibida_ue.
-- Por sus CAMINOS:
--   1. El país de un NIF-IVA: FR, IE, EL → GR; un NIF español (con o sin ES delante) no es de la UE.
--   2. La ficha: un NIF-IVA alemán con país ES pasa a DE y «NIF-IVA europeo»; uno español o uno ya con su país, igual.
--   3. Un autónomo, una recibida de un proveedor de la UE con IVA español en el papel (como TeamViewer): intracomunitaria
--      de servicios, base = total, IVA al 21 % del total, su NIF de emisor y lo del papel guardado.
--   4. Sin IVA en el papel (como GoCardless): base = total y su 21 %.
--   5. No se toca: un proveedor español; una con tipo de operación ya puesto; una guardada en los libros; una traída.
--   6. Una sociedad: no se toca su recibida (la autoliquida su asiento, por la ficha).

-- sin usuario: nada de lo nuevo lo llama una persona: los dos disparadores y sus funciones corren con la clave de quien
-- escribe la ficha o la factura, y _conta_recibida_ue no tiene permiso para authenticated (se comprueba en el 0).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA UE1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_recibida_ue(uuid)') is null then raise exception 'PRUEBA UE1 · 0: falta la 2050 delante.'; end if;
  if has_function_privilege('authenticated', 'public._conta_recibida_ue(uuid)', 'execute') then raise exception 'PRUEBA UE1 · 0: una persona puede llamar a _conta_recibida_ue'; end if;
end $$;
set local statement_timeout = '120s';

do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_e uuid := (select id from public.company where account_id = v_acc order by created_at limit 1);
  v_de uuid; v_fr uuid; v_es uuid; v_ya uuid;
  f1 uuid; f2 uuid; f3 uuid; f4 uuid; f5 uuid; f6 uuid; f7 uuid;
  r public.supplier_invoice; x public.conta_recibida_ue; s public.supplier;
begin
  if v_e is null then raise exception 'PRUEBA UE1: falta la empresa A de las semillas.'; end if;

  -- 1 · El país de un NIF-IVA
  if public._conta_pais_ue_del_nif('FR00000000171') is distinct from 'FR' then raise exception 'UE1 · 1: FR'; end if;
  if public._conta_pais_ue_del_nif('ie 0000017 1x') is distinct from 'IE' then raise exception 'UE1 · 1: IE con espacios'; end if;
  if public._conta_pais_ue_del_nif('EL000000171') is distinct from 'GR' then raise exception 'UE1 · 1: Grecia'; end if;
  if public._conta_pais_ue_del_nif('B00000171') is not null then raise exception 'UE1 · 1: un NIF español no es de la UE'; end if;
  if public._conta_pais_ue_del_nif('ESB00000171') is not null then raise exception 'UE1 · 1: un NIF-IVA español no es de otro país'; end if;
  if public._conta_pais_ue_del_nif(null) is not null then raise exception 'UE1 · 1: sin NIF'; end if;

  -- 2 · La ficha
  insert into public.supplier (account_id, name, tax_id, country_code) values (v_acc, 'Software Inventado UE1 GmbH', 'DE000000171', 'ES') returning id into v_de;
  select * into s from public.supplier where id = v_de;
  if s.country_code <> 'DE' or s.tax_id_type is distinct from 'vat_eu' then raise exception 'UE1 · 2: la ficha alemana queda % / %', s.country_code, s.tax_id_type; end if;
  insert into public.supplier (account_id, name, tax_id, country_code) values (v_acc, 'Cobros Inventados UE1 SAS', 'FR00000000171', null) returning id into v_fr;
  if (select country_code from public.supplier where id = v_fr) <> 'FR' then raise exception 'UE1 · 2: sin país, FR'; end if;
  insert into public.supplier (account_id, name, tax_id, country_code, tax_id_type) values (v_acc, 'Luz Inventada UE1, S.L.', 'B00000171', 'ES', 'nif_es') returning id into v_es;
  if (select country_code || '/' || tax_id_type from public.supplier where id = v_es) <> 'ES/nif_es' then raise exception 'UE1 · 2: la española cambia'; end if;
  insert into public.supplier (account_id, name, tax_id, country_code, tax_id_type) values (v_acc, 'Portugal Inventado UE1', 'PT000000171', 'PT', 'foreign') returning id into v_ya;
  if (select tax_id_type from public.supplier where id = v_ya) <> 'foreign' then raise exception 'UE1 · 2: con su país ya puesto no se toca'; end if;
  update public.supplier set country_code = 'ES' where id = v_de;
  if (select country_code from public.supplier where id = v_de) <> 'DE' then raise exception 'UE1 · 2: al volver a ES, se corrige'; end if;

  -- 3 · Un autónomo; con IVA español en el papel
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (v_e, v_acc, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total)
  values (v_acc, v_e, v_de, 'ocr', 'en_revision', 'UE1-0001', '2026-11-18', 159.90, 33.58, 193.48) returning id into f1;
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount) values (v_acc, f1, 21, 159.90, 33.58);
  set constraints public.conta_recibida_ue immediate;
  set constraints public.conta_recibida_ue deferred;
  select * into r from public.supplier_invoice where id = f1;
  if r.vat_operation is distinct from 'intra_servicios' or r.tax_base_total <> 193.48 or r.tax_total <> 40.63 or r.grand_total <> 193.48 or r.issuer_tax_id is distinct from 'DE000000171' then
    raise exception 'UE1 · 3: queda % · % · % · % · %', r.vat_operation, r.tax_base_total, r.tax_total, r.grand_total, r.issuer_tax_id;
  end if;
  if (select count(*) from public.supplier_invoice_tax where supplier_invoice_id = f1) <> 1
     or not exists (select 1 from public.supplier_invoice_tax where supplier_invoice_id = f1 and vat_pct = 21 and base = 193.48 and vat_amount = 40.63) then
    raise exception 'UE1 · 3: su IVA por tipo no es uno al 21 %% de 193,48';
  end if;
  select * into x from public.conta_recibida_ue where invoice_id = f1;
  if x.invoice_id is null or x.base_antes <> 159.90 or x.cuota_antes <> 33.58 or x.pais <> 'DE' or jsonb_array_length(x.impuestos_antes) <> 1 or x.porque !~ '33,58' then
    raise exception 'UE1 · 3: lo del papel no queda guardado (%)', x;
  end if;

  -- 4 · Sin IVA en el papel
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total)
  values (v_acc, v_e, v_fr, 'ocr', 'en_revision', 'UE1-0002', '2026-11-07', 115.81, 0, 115.81) returning id into f2;
  perform public._conta_recibida_ue(f2);
  select * into r from public.supplier_invoice where id = f2;
  if r.vat_operation is distinct from 'intra_servicios' or r.tax_base_total <> 115.81 or r.tax_total <> 24.32 then raise exception 'UE1 · 4: queda % · % · %', r.vat_operation, r.tax_base_total, r.tax_total; end if;

  -- 5 · No se toca
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total)
  values (v_acc, v_e, v_es, 'ocr', 'en_revision', 'UE1-0003', '2026-11-20', 100.49, 21.10, 121.59) returning id into f3;
  if public._conta_recibida_ue(f3) is not null then raise exception 'UE1 · 5: un proveedor español'; end if;
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total, vat_operation)
  values (v_acc, v_e, v_de, 'ocr', 'en_revision', 'UE1-0004', '2026-11-21', 50, 0, 50, 'interior') returning id into f4;
  if public._conta_recibida_ue(f4) is not null then raise exception 'UE1 · 5: con tipo de operación ya puesto'; end if;
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total)
  values (v_acc, v_e, v_de, 'ocr', 'aprobada', 'UE1-0005', '2026-11-22', 60, 0, 60) returning id into f5;
  delete from public.conta_recibida_ue where invoice_id = f5;
  update public.supplier_invoice set vat_operation = null, tax_base_total = 60, tax_total = 0 where id = f5;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo) values (v_acc, v_e, 'recibida', f5, '01');
  if public._conta_recibida_ue(f5) is not null then raise exception 'UE1 · 5: guardada en los libros'; end if;
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total)
  values (v_acc, v_e, v_de, 'traida', 'aprobada', 'UE1-0006', '2026-11-23', 70, 14.70, 70) returning id into f6;
  if public._conta_recibida_ue(f6) is not null then raise exception 'UE1 · 5: traída de ERP10'; end if;

  -- 6 · Una sociedad
  update public.company_tax_profile set tax_regime = 'plan_general' where company_id = v_e;
  insert into public.supplier_invoice (account_id, company_id, supplier_id, source, status, invoice_number, invoice_date, tax_base_total, tax_total, grand_total)
  values (v_acc, v_e, v_fr, 'ocr', 'en_revision', 'UE1-0007', '2026-11-24', 80, 0, 80) returning id into f7;
  if public._conta_recibida_ue(f7) is not null or (select vat_operation from public.supplier_invoice where id = f7) is not null then
    raise exception 'UE1 · 6: la de una sociedad se toca';
  end if;

  raise notice 'PRUEBA UE1: todo en verde (falta la vuelta atrás).';
end $$;

-- 7 · La vuelta atrás, sobre estos datos: la recibida puesta vuelve a lo que decía el papel y los disparadores se van.
\i supabase/vuelta-atras/20261217T2050_dy45z0_recibidas_ue.down.sql
do $$
declare r public.supplier_invoice;
begin
  select * into r from public.supplier_invoice where invoice_number = 'UE1-0001' and account_id = 'c01a0000-0000-4000-8000-00000000000a';
  if r.vat_operation is not null or r.tax_base_total <> 159.90 or r.tax_total <> 33.58 or r.issuer_tax_id is not null then
    raise exception 'UE1 · 7: la vuelta atrás deja % · % · % · %', r.vat_operation, r.tax_base_total, r.tax_total, r.issuer_tax_id;
  end if;
  if not exists (select 1 from public.supplier_invoice_tax where supplier_invoice_id = r.id and vat_pct = 21 and base = 159.90 and vat_amount = 33.58) then
    raise exception 'UE1 · 7: su IVA por tipo no vuelve';
  end if;
  if to_regprocedure('public._conta_recibida_ue(uuid)') is not null or exists (select 1 from pg_trigger where tgname in ('conta_recibida_ue', 'conta_proveedor_ue')) then
    raise exception 'UE1 · 7: quedan funciones o disparadores';
  end if;
  raise notice 'PRUEBA UE1: todo en verde, también la vuelta atrás.';
end $$;
rollback;

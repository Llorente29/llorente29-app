-- supabase/staging/sql/20261219_anu1d_347_fichero_prueba.sql
--
-- SOLO STAGING. Prueba de ANU1d (20261219T1030_8ch9nu_anu1d_347_fichero). Todo en una transacción con ROLLBACK: staging no cambia.
-- Con la empresa de la gestoría de ejemplo y datos INVENTADOS (T11), un 347 del año 2032 en borrador con tres líneas
-- (un proveedor, un cliente con metálico y un arrendador cuyo todo es alquiler):
--   a · calculado y sin comprobaciones pendientes, la función da el declarante, el número de 13 cifras y un declarado por línea,
--       con el alquiler y el metálico marcados;
--   b · con un error en «Lo comprobado», no da datos; con un aviso sin mirar, tampoco; con el aviso dado por bueno, sí;
--   c · dos contratos con el mismo arrendador siguen siendo un declarado con la X;
--   d · un 303 no es un 347: «Ese 347 no está.».

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA ANU1d: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_impuesto_347_fichero(uuid,uuid)') is null then
    raise exception 'PRUEBA ANU1d · 0: falta la 20261219T1030 delante.';
  end if;
end $$;
set local statement_timeout = '120s';

do $$
declare v_acc constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_ob uuid; v_ob390 uuid; v_r uuid; v_user uuid := gen_random_uuid(); x jsonb; v_msg text;
begin
  select id into v_ob from public.tax_obligation where company_id = v_e and form_code = '347' and valid_to is null and active;
  if v_ob is null then
    select id into v_ob390 from public.tax_obligation where company_id = v_e and form_code = '390' and valid_to is null and active;
    if v_ob390 is null then raise exception 'PRUEBA ANU1d · 0: la empresa de ejemplo no presenta ni el 390 ni el 347.'; end if;
    insert into public.tax_obligation (account_id, company_id, form_code, cadence, active, origin, valid_from)
    select account_id, company_id, '347', 'annual', true, origin, valid_from from public.tax_obligation where id = v_ob390
    returning id into v_ob;
  end if;
  delete from public.tax_return where company_id = v_e and form_code = '347' and fiscal_year = 2032;
  insert into public.tax_return (account_id, company_id, obligation_id, form_code, fiscal_year, cadence, period, due_date, alert_on, status, result_kind, amount)
  values (v_acc, v_e, v_ob, '347', 2032, 'annual', '0A', '2033-02-28', '2033-02-28', 'draft', 'zero', 0)
  returning id into v_r;
  insert into public.tax_return_line (tax_return_id, account_id, company_id, boxes, frozen) values
    (v_r, v_acc, v_e, array['01','02'], '{"origen":"libros","nif_valido":true,"clave":"A","nif":"B00000000","nombre":"Proveedor de Prueba SL","provincia":"28","importe":4000.50,"t1":1000.50,"t2":1000,"t3":1000,"t4":1000,"arrendamientos":[],"metalico":null}'),
    (v_r, v_acc, v_e, array['01','02'], '{"origen":"libros","nif_valido":true,"clave":"B","nif":"B00000001","nombre":"Cliente de Prueba SL","provincia":"08","importe":9000,"t1":2000,"t2":2000,"t3":2500,"t4":2500,"arrendamientos":[],"metalico":6500}'),
    (v_r, v_acc, v_e, array['01','02'], '{"origen":"libros","nif_valido":true,"clave":"A","nif":"B00000002","nombre":"Arrendador de Prueba SL","provincia":"28","importe":12000,"t1":3000,"t2":3000,"t3":3000,"t4":3000,"arrendamientos":[{"contrato":"x","total":12000}],"metalico":null}');

  -- a
  x := public.conta_impuesto_347_fichero(v_r, v_user);
  if (x ->> 'ejercicio')::int <> 2032 or x ->> 'numero' <> '347' || '2032' || lpad((select sequence::text from public.tax_return where id = v_r), 6, '0')
     or jsonb_array_length(x -> 'declarados') <> 3 or length(x ->> 'numero') <> 13 then
    raise exception 'PRUEBA ANU1d · a: los datos del fichero no son los de la declaración: %', x;
  end if;
  if (select count(*) from jsonb_array_elements(x -> 'declarados') d where (d ->> 'arrendamiento')::boolean) <> 1
     or (select (d ->> 'metalico')::numeric from jsonb_array_elements(x -> 'declarados') d where d ->> 'nif' = 'B00000001') <> 6500 then
    raise exception 'PRUEBA ANU1d · a: el alquiler o el metálico no están marcados: %', x;
  end if;

  -- b
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (v_r, v_acc, v_e, 'payees_347_nif', 'error', 'prueba', '{}');
  begin
    perform public.conta_impuesto_347_fichero(v_r, v_user);
    raise exception 'PRUEBA ANU1d · b: con un error debía negarse.';
  exception when sqlstate '22023' then null;
  end;
  delete from public.tax_return_check where tax_return_id = v_r;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (v_r, v_acc, v_e, 'third_parties_347', 'warning', 'prueba', '{}');
  begin
    perform public.conta_impuesto_347_fichero(v_r, v_user);
    raise exception 'PRUEBA ANU1d · b: con un aviso sin mirar debía negarse.';
  exception when sqlstate '22023' then null;
  end;
  update public.tax_return_check set accepted_at = now(), accepted_by = v_user, accepted_by_name = 'prueba', accepted_reason = 'prueba' where tax_return_id = v_r;
  x := public.conta_impuesto_347_fichero(v_r, v_user);
  if jsonb_array_length(x -> 'declarados') <> 3 then raise exception 'PRUEBA ANU1d · b: con el aviso dado por bueno debía dar los datos.'; end if;

  -- c · dos contratos con el mismo arrendador: un solo declarado con la X, sin negarse
  update public.tax_return_line set frozen = jsonb_set(frozen, '{arrendamientos}', '[{"contrato":"x","total":12000},{"contrato":"y","total":12000}]')
   where tax_return_id = v_r and frozen ->> 'nif' = 'B00000002';
  x := public.conta_impuesto_347_fichero(v_r, v_user);
  if jsonb_array_length(x -> 'declarados') <> 3 or (select count(*) from jsonb_array_elements(x -> 'declarados') d where (d ->> 'arrendamiento')::boolean) <> 1 then
    raise exception 'PRUEBA ANU1d · c: dos contratos del mismo arrendador debían dar un declarado con la X: %', x;
  end if;

  -- d
  begin
    perform public.conta_impuesto_347_fichero(gen_random_uuid(), v_user);
    raise exception 'PRUEBA ANU1d · d: un id que no es un 347 debía negarse.';
  exception when sqlstate 'P0002' then null;
  end;
  raise notice 'PRUEBA ANU1d: en verde (a, b, c y d).';
end $$;
rollback;

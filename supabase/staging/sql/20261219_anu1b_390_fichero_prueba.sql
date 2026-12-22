-- supabase/staging/sql/20261219_anu1b_390_fichero_prueba.sql
--
-- SOLO STAGING. Prueba de ANU1b (20261219T0010_t7xxx5_anu1b_390_fichero). Todo en una transacción con ROLLBACK: staging no cambia.
-- Con la empresa de la gestoría de ejemplo y datos INVENTADOS (T11), un 390 del año 2032 en borrador con tres casillas:
--   a · calculado y sin comprobaciones pendientes, la función da el ejercicio, el NIF, la razón social y las casillas;
--   b · como autónomo, con «APELLIDOS, NOMBRE», parte los apellidos del nombre; sin coma, se niega y lo dice;
--   c · con un error en «Lo comprobado», no da datos; con un aviso sin mirar, tampoco; con el aviso dado por bueno, sí;
--   d · un 303 no es un 390: «Ese 390 no está.».

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA ANU1b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_impuesto_390_fichero(uuid,uuid)') is null then
    raise exception 'PRUEBA ANU1b · 0: falta la 20261219T0010 delante.';
  end if;
end $$;
set local statement_timeout = '120s';

do $$
declare v_acc constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v_e constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  v_ob uuid; v_r uuid; v_user uuid := gen_random_uuid(); x jsonb; v_msg text;
begin
  select id into v_ob from public.tax_obligation where company_id = v_e and form_code = '390' and valid_to is null and active;
  if v_ob is null then raise exception 'PRUEBA ANU1b · 0: la empresa de ejemplo no presenta el 390.'; end if;
  delete from public.tax_return where company_id = v_e and form_code = '390' and fiscal_year = 2032;
  insert into public.tax_return (account_id, company_id, obligation_id, form_code, fiscal_year, cadence, period, due_date, alert_on, status, result_kind, amount)
  select v_acc, v_e, v_ob, '390', 2032, o.cadence, '0A', '2033-01-30', '2033-01-30', 'draft', 'to_pay', 63
    from public.tax_obligation o where o.id = v_ob
  returning id into v_r;
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, source)
  values (v_r, v_acc, v_e, '05', 300, '{}'), (v_r, v_acc, v_e, '06', 63, '{}'), (v_r, v_acc, v_e, '86', 63, '{}');

  -- a
  x := public.conta_impuesto_390_fichero(v_r, v_user);
  if (x ->> 'ejercicio')::int <> 2032 or x ->> 'nif' is null or (x -> 'casillas' ->> '05')::numeric <> 300 or (x -> 'casillas' ->> '86')::numeric <> 63
     or jsonb_typeof(x -> 'actividades') <> 'array' then
    raise exception 'PRUEBA ANU1b · a: los datos del fichero no son los de la declaración: %', x;
  end if;

  -- b
  update public.company set entity_kind = 'self_employed', legal_name = 'PEREZ PRUEBA, ANA MARIA' where id = v_e;
  x := public.conta_impuesto_390_fichero(v_r, v_user);
  if x ->> 'nombre' <> 'PEREZ PRUEBA' or x ->> 'nombre_pila' <> 'ANA MARIA' then
    raise exception 'PRUEBA ANU1b · b: apellidos y nombre mal partidos: %', x;
  end if;
  update public.company set legal_name = 'Ana Perez Prueba' where id = v_e;
  begin
    perform public.conta_impuesto_390_fichero(v_r, v_user);
    raise exception 'PRUEBA ANU1b · b: sin coma debía negarse.';
  exception when sqlstate '22023' then
    get stacked diagnostics v_msg = message_text;
    if strpos(v_msg, 'APELLIDOS, NOMBRE') = 0 then raise exception 'PRUEBA ANU1b · b: no dice qué falta: %', v_msg; end if;
  end;
  update public.company set legal_name = 'PEREZ PRUEBA, ANA MARIA' where id = v_e;

  -- c
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (v_r, v_acc, v_e, 'unmapped_390', 'error', 'prueba', '{}');
  begin
    perform public.conta_impuesto_390_fichero(v_r, v_user);
    raise exception 'PRUEBA ANU1b · c: con un error debía negarse.';
  exception when sqlstate '22023' then null;
  end;
  delete from public.tax_return_check where tax_return_id = v_r;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (v_r, v_acc, v_e, 'cut_390', 'warning', 'prueba', '{}');
  begin
    perform public.conta_impuesto_390_fichero(v_r, v_user);
    raise exception 'PRUEBA ANU1b · c: con un aviso sin mirar debía negarse.';
  exception when sqlstate '22023' then null;
  end;
  update public.tax_return_check set accepted_at = now(), accepted_by = v_user, accepted_by_name = 'prueba', accepted_reason = 'prueba' where tax_return_id = v_r;
  x := public.conta_impuesto_390_fichero(v_r, v_user);
  if (x -> 'casillas' ->> '86')::numeric <> 63 then raise exception 'PRUEBA ANU1b · c: con el aviso dado por bueno debía dar los datos.'; end if;

  -- d
  begin
    perform public.conta_impuesto_390_fichero(gen_random_uuid(), v_user);
    raise exception 'PRUEBA ANU1b · d: un id que no es un 390 debía negarse.';
  exception when sqlstate 'P0002' then null;
  end;
  raise notice 'PRUEBA ANU1b: en verde (a, b, c y d).';
end $$;
rollback;

-- supabase/staging/sql/20261229_o8phjc_111_nominas_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261229T0200 y la 20261229T0210, con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- Por sus caminos (regla 10), como el administrador de A, en el 4T de 2026. Lo que ya hubiera se mide antes y se compara la diferencia.
--   1. Una nómina con su retención en la 4750 (1.000 y 200), el asiento que la pasa a la 4751 con el tipo «trabajo», y otra nómina que ya nace bien (500 y 50).
--   2. El diario: 1.500 de base y 250 retenidos, con las nóminas; a profesionales y a «sin modelo» no va nada.
--   3. El 111: la [02] sube 1.500 y la [03], 250; la [08] y la [09] no cambian.
--   4. El 190: la [02] sube 1.500 (no 2.500: el sueldo de la primera, una vez) y la [03], 250.
--      Y el de un autónomo en estimación con trabajadores, que sale de sus libros, conserva su base: un mes de 3.000 y 200 suma 3.000 y 200.
--   5. La 0210 son datos de QBO: en una base sin esa empresa no hace nada, dos veces.
--   6. La vuelta atrás deja las dos funciones byte a byte como estaban; y otra vez delante, dos veces.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then raise exception 'PRUEBA o8phjc: esta base tiene la empresa de QBO. No se toca nada.'; end if;
end $$;
set local statement_timeout = '180s';
create temp table prueba_o8 (k text primary key, v jsonb) on commit drop;
grant all on prueba_o8 to authenticated;
insert into prueba_o8 select 'huellas', jsonb_object_agg(proname, md5(pg_get_functiondef(oid))) from pg_proc
 where oid in ('public.conta_impuesto_retenciones_diario(uuid,integer,text)'::regprocedure, 'public.conta_impuesto_190_calcular(uuid,integer)'::regprocedure);
insert into prueba_o8 select 'ya_puesta', to_jsonb(exists (select 1 from public.funcion_respaldo where migracion = '20261229T0200'));

\i supabase/migrations/20261229T0200_o8phjc_111_nominas_en_su_casilla.sql
\i supabase/migrations/20261229T0200_o8phjc_111_nominas_en_su_casilla.sql

-- El 190 y la 4750 de A, si no los tenía.
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; emp constant uuid := '3b34403a-a7d6-4a48-a8d7-737e8cababdc';
begin
  insert into public.tax_obligation (account_id, company_id, form_code, cadence, active, origin, reason, why, valid_from)
  select a, emp, m.f, m.c, true, 'added', 'Prueba o8phjc', 'Prueba o8phjc: retenciones de las nóminas.', '2025-01-01' from (values ('190', 'annual'), ('111', 'quarterly')) m(f, c)
   where not exists (select 1 from public.tax_obligation where company_id = emp and form_code = m.f and valid_to is null and active);
  if not exists (select 1 from public.company_account where company_id = emp and code = '47500000') then
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
    select a, emp, ca.plan, '47500000', '4750', 'Hacienda Pública, acreedora por IVA', 'template', 'manual' from public.company_account ca where ca.company_id = emp and ca.code = '64000000';
  end if;
end $$;

select set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; emp constant uuid := '3b34403a-a7d6-4a48-a8d7-737e8cababdc'; loc constant uuid := 'c01a0000-0000-4000-8000-0000000000a2';
  v_y uuid; c640 uuid; c465 uuid; c4750 uuid; c4751 uuid; w uuid; e uuid; s0 jsonb; s jsonb; c0 jsonb; c jsonb; m0 jsonb; m jsonb;
begin
  if exists (select 1 from public.tax_return where company_id = emp and form_code in ('111', '190') and fiscal_year = 2026 and period in ('4T', '0A') and status not in ('pending', 'draft', 'reviewed')) then
    raise exception 'PRUEBA o8phjc · 0: el 111 del 4T o el 190 de A ya están presentados en staging. Revisa la prueba.';
  end if;
  select id into v_y from public.fiscal_year where company_id = emp and code = '2026';
  select id into c640 from public.company_account where company_id = emp and code = '64000000';
  select id into c465 from public.company_account where company_id = emp and code = '46500000';
  select id into c4750 from public.company_account where company_id = emp and code = '47500000';
  select id into c4751 from public.company_account where company_id = emp and code = '47510000';
  select id into w from public.withholding_rate where is_system and code = 'trabajo' and valid_to is null;
  if v_y is null or c640 is null or c465 is null or c4750 is null or c4751 is null or w is null then raise exception 'PRUEBA o8phjc · 0: faltan el ejercicio 2026, cuentas de A o el tipo «trabajo».'; end if;
  s0 := public.conta_impuesto_retenciones_diario(emp, 2026, '4T') -> 'sumas';
  m0 := public.conta_impuesto_retenciones_calcular(emp, 2026, '4T', '111') -> 'casillas';
  c0 := public.conta_impuesto_190_calcular(emp, 2026) -> 'casillas';

  -- 1 · La nómina con la retención en la 4750, el asiento que la pasa, y la que nace bien.
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type) values (a, emp, v_y, 4, '2026-11-30', 'Prueba o8phjc · nómina con la retención en la 4750', 'manual') returning id into e;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, location_id) values
    (a, emp, e, 1, c640, 1000, 0, loc), (a, emp, e, 2, c4750, 0, 200, loc), (a, emp, e, 3, c465, 0, 800, loc);
  perform public.journal_entry_validar(e);
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type) values (a, emp, v_y, 3, '2026-12-31', 'Prueba o8phjc · la retención, a su cuenta', 'manual') returning id into e;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, location_id, withholding_rate_id, withholding_base, withholding_model) values
    (a, emp, e, 1, c4750, 200, 0, loc, null, null, null), (a, emp, e, 2, c4751, 0, 200, loc, w, 1000, '111');
  perform public.journal_entry_validar(e);
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type) values (a, emp, v_y, 4, '2026-12-30', 'Prueba o8phjc · nómina que nace bien', 'manual') returning id into e;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, location_id, withholding_rate_id, withholding_base, withholding_model) values
    (a, emp, e, 1, c640, 500, 0, loc, null, null, null), (a, emp, e, 2, c4751, 0, 50, loc, w, 500, '111'), (a, emp, e, 3, c465, 0, 450, loc, null, null, null);
  perform public.journal_entry_validar(e);

  -- 2 · El diario.
  s := public.conta_impuesto_retenciones_diario(emp, 2026, '4T') -> 'sumas';
  if (s #>> '{111_nomina,base}')::numeric - (s0 #>> '{111_nomina,base}')::numeric <> 1500 or (s #>> '{111_nomina,retenido}')::numeric - (s0 #>> '{111_nomina,retenido}')::numeric <> 250 then
    raise exception 'PRUEBA o8phjc · 2: las nóminas no suman 1.500 de base y 250 retenidos (antes %, ahora %).', s0 -> '111_nomina', s -> '111_nomina';
  end if;
  if s -> '111_profesional' is distinct from s0 -> '111_profesional' or s -> 'sin_modelo' is distinct from s0 -> 'sin_modelo' or s -> '115' is distinct from s0 -> '115' then
    raise exception 'PRUEBA o8phjc · 2: han cambiado los profesionales, el 115 o los que no tienen modelo (%).', s;
  end if;
  -- 3 · El 111.
  m := public.conta_impuesto_retenciones_calcular(emp, 2026, '4T', '111') -> 'casillas';
  if coalesce((m ->> '02')::numeric, 0) - coalesce((m0 ->> '02')::numeric, 0) <> 1500 or coalesce((m ->> '03')::numeric, 0) - coalesce((m0 ->> '03')::numeric, 0) <> 250
     or (m ->> '08') is distinct from (m0 ->> '08') or (m ->> '09') is distinct from (m0 ->> '09') or (m ->> '30')::numeric - (m0 ->> '30')::numeric <> 250 then
    raise exception 'PRUEBA o8phjc · 3: el 111 no sube 1.500 en la [02] y 250 en la [03] y la [30] (antes %, ahora %).', m0, m;
  end if;
  -- 4 · El 190: el sueldo, una vez.
  c := public.conta_impuesto_190_calcular(emp, 2026) -> 'casillas';
  if (c ->> '02')::numeric - coalesce((c0 ->> '02')::numeric, 0) <> 1500 or (c ->> '03')::numeric - coalesce((c0 ->> '03')::numeric, 0) <> 250 then
    raise exception 'PRUEBA o8phjc · 4: el 190 no sube 1.500 en la [02] y 250 en la [03] (antes %, ahora %).', c0, c;
  end if;
  raise notice 'PRUEBA o8phjc · 1 a 4: OK';
end $$;
reset role;

-- 4b · Un autónomo en estimación con trabajadores (la gestoría de ejemplo): la base de sus libros cuenta, aunque sea de tipo «trabajo».
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; act constant uuid := 'a2e20000-0000-4000-8000-0000000008c4';
  c0 jsonb; c jsonb;
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada') on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, vat_regime, income_group, expense_group)
  values (act, a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA O8PHJC', not exists (select 1 from public.company_activity where company_id = emp and is_main), 'general', '01', '18');
  delete from public.tax_return where company_id = emp and form_code in ('111', '190');
  delete from public.tax_obligation where company_id = emp and form_code in ('111', '190');
  insert into public.tax_obligation (account_id, company_id, form_code, cadence, active, origin, why, reason, valid_from, payment_mode)
  select a, emp, f, case when f = '190' then 'annual' else 'quarterly' end, true, 'added', 'Prueba o8phjc', 'Prueba o8phjc', '2020-01-01', 'none' from unnest(array['111', '190']) f;
  delete from public.conta_estimacion_personal where company_id = emp and ejercicio = 2026;
  delete from public.conta_modelo_fraccionado where company_id = emp and ejercicio = 2026 and modelo = '130';
  c0 := public.conta_impuesto_190_calcular(emp, 2026) -> 'casillas';
  perform public.conta_estimacion_personal_guardar(emp, jsonb_build_object('actividad_id', act, 'ejercicio', 2026, 'mes', 11, 'trabajadores', 1, 'sueldo', 3000, 'base_irpf', 3000, 'cuota_irpf', 200, 'seguridad_social', 900));
  c := public.conta_impuesto_190_calcular(emp, 2026) -> 'casillas';
  if (c ->> '02')::numeric - coalesce((c0 ->> '02')::numeric, 0) <> 3000 or (c ->> '03')::numeric - coalesce((c0 ->> '03')::numeric, 0) <> 200 then
    raise exception 'PRUEBA o8phjc · 4b: el 190 de un autónomo con trabajadores no sube 3.000 y 200 (antes %, ahora %).', c0, c;
  end if;
  raise notice 'PRUEBA o8phjc · 4b: OK';
end $$;

-- 5 · Los datos de QBO: aquí, nada.
insert into prueba_o8 select 'asientos', to_jsonb(count(*)) from public.journal_entry;
\i supabase/migrations/20261229T0210_o8phjc_qbo_retencion_nominas.sql
\i supabase/migrations/20261229T0210_o8phjc_qbo_retencion_nominas.sql
do $$ begin
  if (select v from prueba_o8 where k = 'asientos') <> (select to_jsonb(count(*)) from public.journal_entry) then raise exception 'PRUEBA o8phjc · 5: sin la empresa de QBO ha tocado algo.'; end if;
end $$;

-- 6 · La vuelta atrás, byte a byte (si no estaba ya puesta al empezar), y otra vez delante.
\i supabase/vuelta-atras/20261229T0210_o8phjc_qbo_retencion_nominas.down.sql
\i supabase/vuelta-atras/20261229T0200_o8phjc_111_nominas_en_su_casilla.down.sql
do $$ begin
  if (select v from prueba_o8 where k = 'huellas') is distinct from (select jsonb_object_agg(proname, to_jsonb(md5(pg_get_functiondef(oid)))) from pg_proc
        where oid in ('public.conta_impuesto_retenciones_diario(uuid,integer,text)'::regprocedure, 'public.conta_impuesto_190_calcular(uuid,integer)'::regprocedure))
     and not (select v from prueba_o8 where k = 'ya_puesta')::boolean then
    raise exception 'PRUEBA o8phjc · 6: la vuelta atrás no deja las funciones como estaban.';
  end if;
end $$;
\i supabase/migrations/20261229T0200_o8phjc_111_nominas_en_su_casilla.sql
\i supabase/migrations/20261229T0200_o8phjc_111_nominas_en_su_casilla.sql
do $$ begin
  raise notice 'PRUEBA o8phjc · OK';
end $$;
rollback;

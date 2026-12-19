-- supabase/staging/sql/20261219_ret2b_tipo_retencion_prueba.sql
--
-- SOLO STAGING. Prueba del RET2b (20261219T1830, rama claude/project-thread-oo2l6k), que el ensayo pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK. Empresa de la gestoría de ejemplo, datos inventados (T11).
--   1. Una emitida de ERP10 con retención del 1 % (TipoRetencion 5, BaseRetencion 2300): se guardan tipo y base.
--   2. Otra al 15 % sin tipo (como la del fichero): tipo NULL, base guardada. Otra sin retención: ambos NULL.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA RET2b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from information_schema.columns where table_name = 'conta_estimacion_emitida' and column_name = 'retencion_tipo_erp10') then
    raise exception 'PRUEBA RET2b · 0: falta la 20261219T1830 delante.';
  end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  act constant uuid := 'a2e20000-0000-4000-8000-0000000000b1';
  v jsonb; t record;
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, vat_regime, income_group, expense_group, erp10_number)
  values (act, a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA RET2B',
          not exists (select 1 from public.company_activity where company_id = emp and is_main), 'general', '01', '18', 9);
  v := public.conta_estimacion_traer_erp10_ingresos(emp, jsonb_build_array(
    jsonb_build_object('ejercicio', 2027, 'actividad', 9, 'numero', 901, 'fecha', '2027-02-10', 'total', 2760, 'grupo', '01', 'factura', 'RET2B-1',
      'tramos', jsonb_build_array(jsonb_build_object('base', 2300, 'pct', 21, 'cuota', 483)),
      'retencion', jsonb_build_object('base', 2300, 'pct', 1, 'cuota', 23, 'tipo', 5)),
    jsonb_build_object('ejercicio', 2027, 'actividad', 9, 'numero', 902, 'fecha', '2027-02-11', 'total', 1060, 'grupo', '01', 'factura', 'RET2B-2',
      'tramos', jsonb_build_array(jsonb_build_object('base', 1000, 'pct', 21, 'cuota', 210)),
      'retencion', jsonb_build_object('base', 1000, 'pct', 15, 'cuota', 150)),
    jsonb_build_object('ejercicio', 2027, 'actividad', 9, 'numero', 903, 'fecha', '2027-02-12', 'total', 121, 'grupo', '01', 'factura', 'RET2B-3',
      'tramos', jsonb_build_array(jsonb_build_object('base', 100, 'pct', 21, 'cuota', 21)))
  ), '[]'::jsonb, jsonb_build_array(jsonb_build_object('numero', 9, 'actividad_id', act)), false, 'prueba RET2b');
  if (v#>>'{emitidas,nuevas}')::int <> 3 then raise exception 'PRUEBA RET2b · 1a: entran las tres: %', v; end if;
  select retencion_tipo_erp10 t, retencion_base b, retencion r into t from public.conta_estimacion_emitida where company_id = emp and numero = 901;
  if t.t is distinct from 5 or t.b <> 2300 or t.r <> 23 then raise exception 'PRUEBA RET2b · 1b: tipo 5, base 2300, cuota 23: %', t; end if;
  select retencion_tipo_erp10 t, retencion_base b into t from public.conta_estimacion_emitida where company_id = emp and numero = 902;
  if t.t is not null or t.b <> 1000 then raise exception 'PRUEBA RET2b · 2a: sin tipo y con base 1000: %', t; end if;
  select retencion_tipo_erp10 t, retencion_base b into t from public.conta_estimacion_emitida where company_id = emp and numero = 903;
  if t.t is not null or t.b is not null then raise exception 'PRUEBA RET2b · 2b: sin retención, ambos nulos: %', t; end if;
  raise notice 'PRUEBA RET2b · todo bien';
end $$;
rollback;

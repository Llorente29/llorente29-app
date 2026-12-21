-- supabase/staging/sql/20261221_6vn9yi_uev1_ventas_ue_59_prueba.sql
--
-- SOLO STAGING. Prueba del UEV1 (20261221T1130, rama claude/project-thread-6vn9yi), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK. Empresa de la gestoría de ejemplo, datos inventados (T11). Emitidas traídas de ERP10:
--   1. a un cliente de Alemania, TipoFactura 5, al 0 % y sin cuota: se guarda el 5 y va a la [59] (país DE), no a la [150];
--   2. al mismo, TipoFactura 5 pero al 21 % con cuota: como siempre, [07]/[09];
--   3. a un cliente de Alemania, TipoFactura 1, al 0 %: como siempre, [150]/[152];
--   4. sin TipoFactura (como las traídas antes): nulo y como siempre, [150]/[152];
--   5. un abono a la UE, TipoFactura 5, en negativo: a la [59] en negativo;
--   6. TipoFactura 5 a un NIF sin prefijo de otro país: como siempre, [150]/[152] (sin NIF-IVA no hay 349).
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA UEV1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), 'UEV1') = 0 then
    raise exception 'PRUEBA UEV1 · 0: falta la 20261221T1130 delante.';
  end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  act constant uuid := 'a2e20000-0000-4000-8000-0000000000c1';
  v jsonb; s text;
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, vat_regime, income_group, expense_group, erp10_number)
  values (act, a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA UEV1',
          not exists (select 1 from public.company_activity where company_id = emp and is_main), 'general', '01', '18', 9);
  v := public.conta_estimacion_traer_erp10_ingresos(emp, jsonb_build_array(
    jsonb_build_object('ejercicio', 2031, 'actividad', 9, 'numero', 901, 'fecha', '2031-02-10', 'total', 500, 'grupo', '01', 'factura', 'UEV1-1',
      'nif', 'DE000000001', 'tipo_factura', 5, 'tramos', jsonb_build_array(jsonb_build_object('base', 500, 'pct', 0, 'cuota', 0))),
    jsonb_build_object('ejercicio', 2031, 'actividad', 9, 'numero', 902, 'fecha', '2031-02-11', 'total', 121, 'grupo', '01', 'factura', 'UEV1-2',
      'nif', 'DE000000001', 'tipo_factura', 5, 'tramos', jsonb_build_array(jsonb_build_object('base', 100, 'pct', 21, 'cuota', 21))),
    jsonb_build_object('ejercicio', 2031, 'actividad', 9, 'numero', 903, 'fecha', '2031-02-12', 'total', 300, 'grupo', '01', 'factura', 'UEV1-3',
      'nif', 'DE000000001', 'tipo_factura', 1, 'tramos', jsonb_build_array(jsonb_build_object('base', 300, 'pct', 0, 'cuota', 0))),
    jsonb_build_object('ejercicio', 2031, 'actividad', 9, 'numero', 904, 'fecha', '2031-02-13', 'total', 200, 'grupo', '01', 'factura', 'UEV1-4',
      'nif', 'DE000000001', 'tramos', jsonb_build_array(jsonb_build_object('base', 200, 'pct', 0, 'cuota', 0))),
    jsonb_build_object('ejercicio', 2031, 'actividad', 9, 'numero', 905, 'fecha', '2031-02-14', 'total', -50, 'grupo', '01', 'factura', 'UEV1-5',
      'nif', 'DE000000001', 'tipo_factura', 5, 'tramos', jsonb_build_array(jsonb_build_object('base', -50, 'pct', 0, 'cuota', 0))),
    jsonb_build_object('ejercicio', 2031, 'actividad', 9, 'numero', 906, 'fecha', '2031-02-15', 'total', 70, 'grupo', '01', 'factura', 'UEV1-6',
      'nif', '00000001R', 'tipo_factura', 5, 'tramos', jsonb_build_array(jsonb_build_object('base', 70, 'pct', 0, 'cuota', 0)))
  ), '[]'::jsonb, jsonb_build_array(jsonb_build_object('numero', 9, 'actividad_id', act)), false, 'prueba UEV1');
  if (v#>>'{emitidas,nuevas}')::int <> 6 then raise exception 'PRUEBA UEV1 · 1a: entran las seis: %', v; end if;
  select string_agg(factura || ':' || coalesce(tipo_factura_erp10::text, '-'), ',' order by factura) into s
    from public.conta_estimacion_emitida where company_id = emp and ejercicio = 2031;
  if s is distinct from 'UEV1-1:5,UEV1-2:5,UEV1-3:1,UEV1-4:-,UEV1-5:5,UEV1-6:5' then raise exception 'PRUEBA UEV1 · 1b: el TipoFactura guardado: %', s; end if;

  select string_agg(ap.number || '|' || coalesce(ap.counterpart_country, '-') || '|' || coalesce(ap.qualification, '-') || '|'
                    || coalesce(ap.exempt_cause, '-') || '|' || array_to_string(cj.cajas, ','), ';' order by ap.number) into s
    from public.conta_impuesto_303_apuntes(emp, 2031, '1T') ap cross join lateral public.conta_impuesto_303_cajas(ap) cj
   where ap.source_type = 'conta_estimacion_emitida';
  if s is distinct from 'UEV1-1|DE|-|E5|59;UEV1-2|ES|S1|-|07,09;UEV1-3|ES|S1|-|150,152;UEV1-4|ES|S1|-|150,152;UEV1-5|DE|-|E5|59;UEV1-6|ES|S1|-|150,152' then
    raise exception 'PRUEBA UEV1 · 2: no es lo esperado: %', s;
  end if;
  raise notice 'PRUEBA UEV1 · todo bien';
end $$;
rollback;

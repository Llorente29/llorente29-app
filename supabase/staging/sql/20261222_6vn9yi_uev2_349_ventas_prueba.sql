-- supabase/staging/sql/20261222_6vn9yi_uev2_349_ventas_prueba.sql
--
-- SOLO STAGING. Prueba del UEV2 (20261222T1900, rama claude/project-thread-6vn9yi), que el ensayo pone delante en la misma sesión,
-- con la UEV1 (20261221T1130) ya aplicada. Todo en una transacción con ROLLBACK. Empresa de la gestoría de ejemplo, datos inventados
-- (T11). Emitidas traídas de ERP10 en el 1T 2027:
--   1. actividad profesional, a Alemania, TipoFactura 5, 500 € al 0 %: línea del 349, clave S;
--   2. un abono de 50 € al mismo cliente (TipoFactura 5): se compensa → operador DE, clave S, 450 €;
--   3. actividad empresarial de comercio (651.2), a Francia, TipoFactura 5, 300 €: clave E;
--   4. una venta en España al 21 %: fuera del 349;
--   5. actividad empresarial solo con el epígrafe del catálogo «1_6712» (restaurante), a Italia, 200 €: clave S (67 es servicio);
--   6. actividad empresarial solo con el epígrafe del catálogo «1_6532» (comercio), a Países Bajos, 100 €: clave E.
-- El cálculo: 4 operadores (DE S 450, FR E 300, IT S 200, NL E 100), las ventas cuadran con la [59] (1.050) y «eu_349_sales» en ok.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA UEV2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public._conta_349_lineas(uuid,integer,text)'::regprocedure), 'UEV2') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), 'UEV1') = 0 then
    raise exception 'PRUEBA UEV2 · 0: faltan la 20261221T1130 y la 20261222T1900 delante.';
  end if;
end $$;
set local statement_timeout = '120s';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  act_s constant uuid := 'a2e20000-0000-4000-8000-0000000000d1'; act_e constant uuid := 'a2e20000-0000-4000-8000-0000000000d2';
  act_r constant uuid := 'a2e20000-0000-4000-8000-0000000000d3'; act_c constant uuid := 'a2e20000-0000-4000-8000-0000000000d4';
  v jsonb; s text; v_ob uuid; v_ob390 uuid; r jsonb; ck record;
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada';
  delete from public.tax_return where company_id = emp and form_code = '349' and fiscal_year = 2027;
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, vat_regime, income_group, expense_group, erp10_number, erp10_epigrafe)
  values (act_s, a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA UEV2 SERVICIOS',
          not exists (select 1 from public.company_activity where company_id = emp and is_main), 'general', '01', '18', 9, '722'),
         (act_e, a, emp, 'business', '2025', 'ACTIVIDAD DE PRUEBA UEV2 COMERCIO', false, 'general', '01', '18', 8, '651.2');
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, vat_regime, income_group, expense_group, erp10_number, iae_code)
  values (act_r, a, emp, 'business', '2025', 'ACTIVIDAD DE PRUEBA UEV2 RESTAURANTE', false, 'general', '01', '18', 7, '1_6712'),
         (act_c, a, emp, 'business', '2025', 'ACTIVIDAD DE PRUEBA UEV2 COMERCIO CATALOGO', false, 'general', '01', '18', 6, '1_6532');
  v := public.conta_estimacion_traer_erp10_ingresos(emp, jsonb_build_array(
    jsonb_build_object('ejercicio', 2027, 'actividad', 9, 'numero', 801, 'fecha', '2027-02-10', 'total', 500, 'grupo', '01', 'factura', 'UEV2-1',
      'nif', 'DE000000001', 'cliente', 'CLIENTE INVENTADO DE', 'tipo_factura', 5, 'tramos', jsonb_build_array(jsonb_build_object('base', 500, 'pct', 0, 'cuota', 0))),
    jsonb_build_object('ejercicio', 2027, 'actividad', 9, 'numero', 802, 'fecha', '2027-02-20', 'total', -50, 'grupo', '01', 'factura', 'UEV2-2',
      'nif', 'DE000000001', 'cliente', 'CLIENTE INVENTADO DE', 'tipo_factura', 5, 'tramos', jsonb_build_array(jsonb_build_object('base', -50, 'pct', 0, 'cuota', 0))),
    jsonb_build_object('ejercicio', 2027, 'actividad', 8, 'numero', 803, 'fecha', '2027-03-01', 'total', 300, 'grupo', '01', 'factura', 'UEV2-3',
      'nif', 'FR00000000001', 'cliente', 'CLIENTE INVENTADO FR', 'tipo_factura', 5, 'tramos', jsonb_build_array(jsonb_build_object('base', 300, 'pct', 0, 'cuota', 0))),
    jsonb_build_object('ejercicio', 2027, 'actividad', 9, 'numero', 804, 'fecha', '2027-03-05', 'total', 121, 'grupo', '01', 'factura', 'UEV2-4',
      'nif', 'B00000000', 'tipo_factura', 1, 'tramos', jsonb_build_array(jsonb_build_object('base', 100, 'pct', 21, 'cuota', 21))),
    jsonb_build_object('ejercicio', 2027, 'actividad', 7, 'numero', 805, 'fecha', '2027-03-10', 'total', 200, 'grupo', '01', 'factura', 'UEV2-5',
      'nif', 'IT00000000001', 'cliente', 'CLIENTE INVENTADO IT', 'tipo_factura', 5, 'tramos', jsonb_build_array(jsonb_build_object('base', 200, 'pct', 0, 'cuota', 0))),
    jsonb_build_object('ejercicio', 2027, 'actividad', 6, 'numero', 806, 'fecha', '2027-03-12', 'total', 100, 'grupo', '01', 'factura', 'UEV2-6',
      'nif', 'NL000000001B01', 'cliente', 'CLIENTE INVENTADO NL', 'tipo_factura', 5, 'tramos', jsonb_build_array(jsonb_build_object('base', 100, 'pct', 0, 'cuota', 0)))
  ), '[]'::jsonb, jsonb_build_array(jsonb_build_object('numero', 9, 'actividad_id', act_s), jsonb_build_object('numero', 8, 'actividad_id', act_e),
                                    jsonb_build_object('numero', 7, 'actividad_id', act_r), jsonb_build_object('numero', 6, 'actividad_id', act_c)), false, 'prueba UEV2');
  if (v#>>'{emitidas,nuevas}')::int <> 6 then raise exception 'PRUEBA UEV2 · 1: entran las seis: %', v; end if;

  -- 2 · Las líneas: las tres ventas a la UE, con su clave por la actividad; la de España, no.
  select string_agg(l.numero_doc || '|' || coalesce(l.nif_ue, '-') || '|' || coalesce(l.clave, '-') || '|' || l.de_donde || '|' || l.base || '|' || l.sin_enlace, ';' order by l.numero_doc)
    into s from public._conta_349_lineas(emp, 2027, '1T') l where l.tipo_doc = 'conta_estimacion_emitida';
  if s is distinct from 'UEV2-1|DE000000001|S|actividad|500.00|false;UEV2-2|DE000000001|S|actividad|-50.00|true;UEV2-3|FR00000000001|E|actividad|300.00|false;UEV2-5|IT00000000001|S|actividad|200.00|false;UEV2-6|NL000000001B01|E|actividad|100.00|false' then
    raise exception 'PRUEBA UEV2 · 2: las líneas no son las esperadas: % (actividades: %)', s,
      (select string_agg(x.erp10_number || ':' || x.kind || ':' || coalesce(x.erp10_epigrafe, '-') || ':' || coalesce(x.iae_code, '-'), ', ') from public.company_activity x where x.id in (act_s, act_e, act_r, act_c));
  end if;

  -- 3 · El cálculo (con la obligación del 349 puesta a mano si la regla no la ve por las fechas).
  select id into v_ob from public.tax_obligation where company_id = emp and form_code = '349' and valid_to is null and active;
  if v_ob is null then
    select id into v_ob390 from public.tax_obligation where company_id = emp and form_code = '390' and valid_to is null and active;
    if v_ob390 is null then raise exception 'PRUEBA UEV2 · 0: la empresa de ejemplo no tiene el 390 del que copiar la obligación del 349.'; end if;
    insert into public.tax_obligation (account_id, company_id, form_code, cadence, active, origin, rule_key, valid_from, why)
    select account_id, company_id, '349', 'quarterly', true, origin, rule_key, valid_from, 'prueba UEV2' from public.tax_obligation where id = v_ob390
    returning id into v_ob;
  end if;
  update public.tax_obligation set cadence = 'quarterly' where id = v_ob;
  r := public.conta_impuesto_349_calcular(emp, 2027, '1T');
  select string_agg((l.frozen ->> 'pais') || '|' || (l.frozen ->> 'clave') || '|' || (l.frozen ->> 'base'), ';' order by l.frozen ->> 'pais')
    into s from public.tax_return_line l where l.tax_return_id = (r ->> 'declaracion')::uuid and l.frozen ->> 'tipo' = 'operador' and l.frozen ->> 'clave' in ('E', 'S');
  if s is distinct from 'DE|S|450.00;FR|E|300.00;IT|S|200.00;NL|E|100.00' then raise exception 'PRUEBA UEV2 · 3a: los operadores de ventas: % (%)', s, r; end if;
  select result, title, detail into ck from public.tax_return_check where tax_return_id = (r ->> 'declaracion')::uuid and check_key = 'eu_349_vs_303';
  if ck.result is distinct from 'ok' or (ck.detail ->> 'ventas')::numeric <> 1050 or (ck.detail ->> 'casilla_59')::numeric <> 1050 then
    raise exception 'PRUEBA UEV2 · 3b: las ventas contra la [59]: % · % · %', ck.result, ck.title, ck.detail;
  end if;
  select result, title into ck from public.tax_return_check where tax_return_id = (r ->> 'declaracion')::uuid and check_key = 'eu_349_sales';
  if ck.result is distinct from 'ok' then raise exception 'PRUEBA UEV2 · 3c: «eu_349_sales» sigue en error: %', ck.title; end if;
  raise notice 'PRUEBA UEV2 · todo bien';
end $$;
rollback;

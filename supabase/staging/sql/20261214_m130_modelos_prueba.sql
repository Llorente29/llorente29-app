-- supabase/staging/sql/20261214_m130_modelos_prueba.sql
--
-- SOLO STAGING. Prueba del M130 (20261214T1045_m130_modelos y 20261214T1046_m130_contador_comisiones), que el ensayo de
-- staging pone delante en la misma sesión. Todo en una transacción con ROLLBACK: staging no cambia.
-- Lo que añade la 1045: las tablas public.conta_modelo_fraccionado, public.conta_estimacion_amortizacion,
-- public.conta_estimacion_ejercicio y public.conta_despacho_modelos, la columna company_tax_profile.proponer_bloqueo y las
-- funciones public.conta_modelo_estado, public.conta_modelo_presentar, public.conta_modelo_deshacer_presentado,
-- public.conta_modelo_bloquear_hasta, public.conta_estimacion_amortizacion_poner, public.conta_estimacion_ajustes_130,
-- public.conta_despacho_modelos_poner y public.conta_modelo_traer_erp10. Lo que cambia la 1046:
-- public.conta_banco_est_contador (cuenta también las comisiones de GoCardless por aprobar).
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como su usuario. Todo inventado (T11). Por sus caminos
-- (regla 10 adaptada, como pide el encargo):
--   1. Un trimestre con ingresos, gastos, retenciones y amortización: la amortización y el rendimiento anterior se guardan
--      desde la ficha; el contador del banco cuenta el cargo por aprobar y la comisión de GoCardless por aprobar (y no la
--      apartada); lo de otro periodo, no.
--   2. Revisar: unas casillas que no cuadran no se guardan; las que cuadran, sí. Volver a borrador y revisar otra vez.
--   3. Presentar: sin revisar, no; con otras casillas que las revisadas, no; con un justificante o un CSV mal, no; bien,
--      presentado, con la propuesta de bloquear (la del despacho; luego la de la empresa). Revisar lo presentado, no.
--   4. Un gasto que llega después de presentar: entra en los libros después de la hora del presentado (lo que el 130 usa
--      para contarlo desde el primer día del trimestre siguiente).
--   5. Bloquear hasta el último mes del trimestre: cierra en orden los meses abiertos; otra vez, ninguno.
--   6. Lo traído de ERP10: entra como presentado de origen erp10; no pisa lo presentado en Sumied; lo que no cuadra o no
--      está presentado no entra.
--   7. Deshacer el presentado: no si uno posterior está presentado; sí el último, que vuelve a revisado y guarda lo que era.
--   8. Sin ser de la cuenta, no escribe.
--   9. Las vueltas atrás (los ficheros de verdad), con datos dentro.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA M130: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_modelo_fraccionado') is null or to_regprocedure('public.conta_modelo_presentar(uuid,text,integer,integer,jsonb,date,text,text,text,text)') is null then
    raise exception 'PRUEBA M130 · 0: falta la 20261214T1045 delante.';
  end if;
  if position('comisiones' in pg_get_functiondef('public.conta_banco_est_contador(uuid,date,date)'::regprocedure)) = 0 then
    raise exception 'PRUEBA M130 · 0: falta la 20261214T1046 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 0 · La empresa de la gestoría de ejemplo en directa simplificada, su actividad, el ejercicio 2026 abierto entero, un
--     extracto con un cargo por aprobar, un cargo sin gasto y dos abonos de GoCardless con su comisión (una por aprobar,
--     otra apartada), en el 4T de 2031 (inventados).
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  tes constant uuid := 'c0e20000-0000-4000-8000-0000000000b0'; ext constant uuid := 'a1300000-0000-4000-8000-0000000000e1';
begin
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada')
  on conflict (company_id) do update set tax_regime = 'directa_simplificada', proponer_bloqueo = null;
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, vat_regime, income_group, expense_group)
  values ('a1300000-0000-4000-8000-0000000000a1', a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA M130',
          not exists (select 1 from public.company_activity where company_id = emp and is_main), 'general', '01', '18');
  delete from public.fiscal_period_lock where company_id = emp and month >= '2026-01-01' and month < '2027-01-01';
  if not exists (select 1 from public.fiscal_year where company_id = emp and starts_on <= '2026-01-01' and ends_on >= '2026-12-31') then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (a, emp, '2026', '2026-01-01', '2026-12-31');
  end if;
  delete from public.conta_despacho_modelos where account_id = a;
  -- El catálogo de grupos (la 0745 lo siembra; una base local sin sus filas, lo que hace falta aquí).
  insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial, casilla_130) values ('gastos', '18', 'OTROS SERVICIOS EXTERIORES', 'Otros servicios exteriores', '02')
  on conflict (tipo, codigo) do nothing;
  insert into public.bank_statement (id, account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (ext, a, emp, tes, 'fichero', 'excel', '2031-10-01', '2031-12-31', 5, 5, 0, 'sin_saldo', 'PRUEBA M130: sin saldos');
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, bank_concept, clean_concept, fingerprint, soft_fingerprint)
  select ('a1300000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, a, emp, tes, ext, f::date, f::date, imp, c, c, 'm130-' || n, 'm130s-' || n
    from (values (1, '2031-10-05', -48.70, 'PAGO TARJ RESTAURANTE EJEMPLO'), (2, '2031-10-06', -20.00, 'RECIBO DE EJEMPLO'),
                 (3, '2031-11-18', 166.88, 'TRANSFER INMEDIATA · GOCARDLESS SAS'), (4, '2031-11-19', 157.89, 'TRANSFER INMEDIATA · GOCARDLESS SAS'),
                 (5, '2032-01-10', 99.00, 'TRANSFER INMEDIATA · GOCARDLESS SAS')) v(n, f, imp, c);
  insert into public.conta_banco_revision (account_id, company_id, movement_id, estado, fuente, porque, propuesta)
  values (a, emp, 'a1300000-0000-4000-8000-000000000101', 'por_aprobar', 'sumied', 'PRUEBA M130: leído de su ticket',
          '{"grupo":"11","concepto":"Comida de ejemplo","destino":"otro"}'::jsonb);
  insert into public.conta_banco_comision (account_id, company_id, movement_id, gc_payout_id, fecha, importe, estado, grupo, concepto, porque)
  values (a, emp, 'a1300000-0000-4000-8000-000000000103', 'PO-M130-1', '2031-11-18', 2.72, 'por_aprobar', '21', 'Comisión GoCardless', 'PRUEBA M130'),
         (a, emp, 'a1300000-0000-4000-8000-000000000105', 'PO-M130-3', '2032-01-10', 9.99, 'por_aprobar', '21', 'Comisión GoCardless', 'PRUEBA M130: de otro trimestre');
  -- La otra, apartada (no es un gasto): no cuenta. (En una base con la 1940 del BAN2, «en la factura» tampoco: el contador
  -- solo cuenta por_aprobar.)
  insert into public.conta_banco_comision (account_id, company_id, movement_id, gc_payout_id, fecha, importe, estado, grupo, concepto, porque)
  values (a, emp, 'a1300000-0000-4000-8000-000000000104', 'PO-M130-2', '2031-11-19', 2.61, 'apartado', '21', 'Comisión GoCardless', 'PRUEBA M130');
end $$;
set constraints all immediate;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 1 · Lo de la ficha (amortización, rendimiento anterior) y el contador del banco con la comisión
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb;
begin
  r := public.conta_estimacion_amortizacion_poner(emp, 'a1300000-0000-4000-8000-0000000000a1', 2026, 337.74);
  if position('337,74' in r ->> 'texto') = 0 or (select importe from public.conta_estimacion_amortizacion where actividad_id = 'a1300000-0000-4000-8000-0000000000a1' and ejercicio = 2026) <> 337.74 then
    raise exception 'PRUEBA M130 · 1: la amortización no se guarda: %', r; end if;
  begin perform public.conta_estimacion_amortizacion_poner(emp, 'a1300000-0000-4000-8000-0000000000a1', 2026, -5); raise exception 'PRUEBA M130 · 1: guarda una amortización negativa';
  exception when sqlstate '22023' then null; end;
  r := public.conta_estimacion_ajustes_130(emp, 2026, 8000, null);
  if position('lo que diga el despacho' in r ->> 'texto') = 0 or (select rendimiento_anterior from public.conta_estimacion_ejercicio where company_id = emp and ejercicio = 2026) <> 8000 then
    raise exception 'PRUEBA M130 · 1: los ajustes del 130 no se guardan: %', r; end if;
  r := public.conta_banco_est_contador(emp, '2031-10-01', '2031-12-31');
  if (r #>> '{por_aprobar,n}')::int <> 2 or (r #>> '{por_aprobar,importe}')::numeric <> 51.42 or (r #>> '{por_aprobar,comisiones}')::int <> 1
     or (r #>> '{cargos_sin_gasto,n}')::int <> 1 or (r #>> '{abonos_sin_ingreso,n}')::int <> 2 then
    raise exception 'PRUEBA M130 · 1: el contador no cuenta la comisión por aprobar (ni deja fuera la de la factura y la de otro periodo): %', r; end if;
end $$;

-- 2 · Revisar
create temporary table m130_c (t int primary key, c jsonb) on commit drop;
grant all on m130_c to authenticated;
insert into m130_c values
  (1, '{"01":10000,"02":4000,"03":6000,"04":1200,"05":0,"06":900,"07":300,"08":0,"09":0,"10":0,"11":0,"12":300,"13":100,"14":200,"15":0,"16":0,"17":200,"18":0,"19":200}'),
  (2, '{"01":22923.12,"02":7303.37,"03":15619.75,"04":3123.95,"05":300,"06":2721.06,"07":102.89,"08":0,"09":0,"10":0,"11":0,"12":102.89,"13":100,"14":2.89,"15":0,"16":0,"17":2.89,"18":0,"19":2.89}'),
  (3, '{"01":30000,"02":8000,"03":22000,"04":4400,"05":402.89,"06":3800,"07":197.11,"08":0,"09":0,"10":0,"11":0,"12":197.11,"13":100,"14":97.11,"15":0,"16":0,"17":97.11,"18":0,"19":97.11}');
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; mal jsonb;
begin
  mal := (select c from m130_c where t = 1) || '{"07": 999}';
  begin perform public.conta_modelo_estado(emp, '130', 2026, 1, 'revisado', mal); raise exception 'PRUEBA M130 · 2: guarda un 07 que no es 04 − 05 − 06';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_modelo_estado(emp, '130', 2026, 1, 'revisado', (select c from m130_c where t = 1) - '19'); raise exception 'PRUEBA M130 · 2: guarda sin la casilla 19';
  exception when sqlstate '22023' then null; end;
  r := public.conta_modelo_estado(emp, '130', 2026, 1, 'revisado', (select c from m130_c where t = 1));
  if r ->> 'estado' <> 'revisado' or position('200,00 €' in r ->> 'texto') = 0 then raise exception 'PRUEBA M130 · 2: %', r; end if;
  r := public.conta_modelo_estado(emp, '130', 2026, 1, 'borrador');
  if (select casillas from public.conta_modelo_fraccionado where company_id = emp and trimestre = 1) is not null then raise exception 'PRUEBA M130 · 2: volver a borrador deja las casillas revisadas'; end if;
  perform public.conta_modelo_estado(emp, '130', 2026, 1, 'revisado', (select c from m130_c where t = 1));
end $$;

-- 3 · Presentar
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; c1 jsonb := (select c from m130_c where t = 1);
begin
  begin perform public.conta_modelo_presentar(emp, '130', 2026, 2, (select c from m130_c where t = 2), '2026-07-14', '1300000000022', 'EJEMPLOCSV000002', 'U', 'ES9199990000000000000000');
    raise exception 'PRUEBA M130 · 3: presenta uno sin revisar';
  exception when sqlstate '23514' then null; end;
  begin perform public.conta_modelo_presentar(emp, '130', 2026, 1, c1 || '{"01": 10001, "03": 6001}', '2026-04-15', '1300000000011', 'EJEMPLOCSV000001', 'U', null);
    raise exception 'PRUEBA M130 · 3: presenta casillas distintas de las revisadas';
  exception when sqlstate '22023' or sqlstate '23514' then null; end;
  begin perform public.conta_modelo_presentar(emp, '130', 2026, 1, c1, '2026-04-15', '13000', 'EJEMPLOCSV000001', 'U', null); raise exception 'PRUEBA M130 · 3: un justificante de 5 cifras';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_modelo_presentar(emp, '130', 2026, 1, c1, '2026-03-20', '1300000000011', 'EJEMPLOCSV000001', 'U', null); raise exception 'PRUEBA M130 · 3: presentado antes de acabar el trimestre';
  exception when sqlstate '22023' then null; end;
  r := public.conta_modelo_presentar(emp, '130', 2026, 1, c1, '2026-04-15', '1300000000011', 'ejemplocsv000001', 'U', 'ES91 9999 0000 0000 0000 0000');
  if r ->> 'estado' <> 'presentado' or (r ->> 'proponer_bloqueo')::boolean is not true or r ->> 'bloquear_hasta' <> '2026-03-01' or position('1300000000011' in r ->> 'texto') = 0 then
    raise exception 'PRUEBA M130 · 3: %', r; end if;
  if (select csv || ' ' || iban from public.conta_modelo_fraccionado where company_id = emp and trimestre = 1) <> 'EJEMPLOCSV000001 ES9199990000000000000000' then raise exception 'PRUEBA M130 · 3: el CSV o el IBAN no se guardan limpios'; end if;
  begin perform public.conta_modelo_estado(emp, '130', 2026, 1, 'borrador'); raise exception 'PRUEBA M130 · 3: vuelve a borrador uno presentado';
  exception when sqlstate '23514' then null; end;
  -- El despacho dice que no; la empresa, que sí.
  r := public.conta_despacho_modelos_poner('c0e20000-0000-4000-8000-0000000000e0', false);
  perform public.conta_modelo_estado(emp, '130', 2026, 2, 'revisado', (select c from m130_c where t = 2));
  r := public.conta_modelo_presentar(emp, '130', 2026, 2, (select c from m130_c where t = 2), '2026-07-14', '1300000000022', 'EJEMPLOCSV000002', 'U', null);
  if (r ->> 'proponer_bloqueo')::boolean is not false then raise exception 'PRUEBA M130 · 3: no hereda el «no» del despacho: %', r; end if;
  perform public.conta_estimacion_ajustes_130(emp, 2026, 8000, true);
  perform public.conta_modelo_estado(emp, '130', 2026, 3, 'revisado', (select c from m130_c where t = 3));
  r := public.conta_modelo_presentar(emp, '130', 2026, 3, (select c from m130_c where t = 3), '2026-10-16', '1300000000033', 'EJEMPLOCSV000003', 'I', null);
  if (r ->> 'proponer_bloqueo')::boolean is not true or r ->> 'bloquear_hasta' <> '2026-09-01' then raise exception 'PRUEBA M130 · 3: la empresa no manda sobre el despacho: %', r; end if;
end $$;

-- 4 · Un gasto que llega después de presentar el 3T: entra en los libros después de la hora del presentado
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; v_pres timestamptz;
begin
  select presentado_en into v_pres from public.conta_modelo_fraccionado where company_id = emp and modelo = '130' and ejercicio = 2026 and trimestre = 3;
  r := public.conta_otro_guardar_entero(emp, 'gasto', null, '2026-09-20', 'a1300000-0000-4000-8000-0000000000a1',
    '[{"grupo":"18","concepto":"Papelería de ejemplo","importe":"66.50"}]'::jsonb, 'PAPELERIA DE EJEMPLO', 'B00000130', null, null, null, null, null);
  if (select creado_en from public.conta_otro_movimiento where id = (r ->> 'id')::uuid) < v_pres then
    raise exception 'PRUEBA M130 · 4: el gasto que llega después no lleva una hora posterior a la del presentado';
  end if;
end $$;

-- 5 · Bloquear hasta septiembre (lo que se propone al presentar el 3T)
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb;
begin
  r := public.conta_modelo_bloquear_hasta(emp, '2026-09-01');
  if (r ->> 'meses')::int <> 9 or (select count(*) from public.fiscal_period_lock where company_id = emp and reopened_at is null and month between '2026-01-01' and '2026-09-01') <> 9 then
    raise exception 'PRUEBA M130 · 5: no bloquea de enero a septiembre: %', r; end if;
  r := public.conta_modelo_bloquear_hasta(emp, '2026-09-01');
  if (r ->> 'meses')::int <> 0 or position('Ya estaba bloqueado' in r ->> 'texto') = 0 then raise exception 'PRUEBA M130 · 5: otra vez, %', r; end if;
end $$;

-- 6 · Lo traído de ERP10
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb;
begin
  r := public.conta_modelo_traer_erp10(emp, jsonb_build_array(
    jsonb_build_object('ejercicio', 2026, 'trimestre', 1, 'casillas', (select c from m130_c where t = 1), 'presentado_el', '2026-04-10', 'justificante', '1300000000099', 'csv', 'ERP10CSV00000001'),
    jsonb_build_object('ejercicio', 2025, 'trimestre', 4, 'casillas', (select c from m130_c where t = 1), 'presentado_el', '2026-01-20', 'justificante', '1300000000044', 'csv', 'ERP10CSV00000004'),
    jsonb_build_object('ejercicio', 2025, 'trimestre', 3, 'casillas', (select c from m130_c where t = 1), 'presentado_el', null),
    jsonb_build_object('ejercicio', 2025, 'trimestre', 2, 'casillas', (select c from m130_c where t = 1) || '{"07": 1}', 'presentado_el', '2025-07-10')), 'ERP10 de ejemplo');
  if (r ->> 'traidos')::int <> 1 or (r ->> 'ya')::int <> 1 or (r ->> 'sin_presentar')::int <> 1 or (r ->> 'mal')::int <> 1 then raise exception 'PRUEBA M130 · 6: %', r; end if;
  if (select justificante from public.conta_modelo_fraccionado where company_id = emp and ejercicio = 2026 and trimestre = 1) <> '1300000000011' then raise exception 'PRUEBA M130 · 6: lo de ERP10 pisa lo presentado en Sumied'; end if;
  if (select origen || estado from public.conta_modelo_fraccionado where company_id = emp and ejercicio = 2025 and trimestre = 4) <> 'erp10presentado' then raise exception 'PRUEBA M130 · 6: el de ERP10 no entra como presentado'; end if;
end $$;

-- 7 · Deshacer el presentado
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb;
begin
  begin perform public.conta_modelo_deshacer_presentado(emp, '130', 2026, 2); raise exception 'PRUEBA M130 · 7: deshace el 2T con el 3T presentado';
  exception when sqlstate '23514' then null; end;
  r := public.conta_modelo_deshacer_presentado(emp, '130', 2026, 3);
  if r ->> 'estado' <> 'revisado' or position('1300000000033' in r ->> 'texto') = 0 then raise exception 'PRUEBA M130 · 7: %', r; end if;
  if (select antes ->> 'justificante' from public.conta_modelo_fraccionado where company_id = emp and ejercicio = 2026 and trimestre = 3) <> '1300000000033'
     or (select casillas from public.conta_modelo_fraccionado where company_id = emp and ejercicio = 2026 and trimestre = 3) is null then raise exception 'PRUEBA M130 · 7: no guarda lo que era o pierde las casillas'; end if;
  r := public.conta_modelo_deshacer_presentado(emp, '130', 2025, 4);
  if r ->> 'estado' <> 'borrador' then raise exception 'PRUEBA M130 · 7: el de ERP10 deshecho no vuelve a borrador: %', r; end if;
end $$;

-- 8 · Sin ser de la cuenta, no escribe
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000dead","role":"authenticated"}', true);
do $$ begin
  begin perform public.conta_modelo_estado('c0e20000-0000-4000-8000-0000000000e3', '130', 2026, 4, 'borrador'); raise exception 'PRUEBA M130 · 8: escribe sin ser de la cuenta';
  exception when sqlstate 'P0002' or sqlstate '42501' then null; end;
  begin perform public.conta_despacho_modelos_poner('c0e20000-0000-4000-8000-0000000000e0', true); raise exception 'PRUEBA M130 · 8: cambia el despacho sin ser de la cuenta';
  exception when sqlstate '42501' then null; end;
  if (select count(*) from public.conta_modelo_fraccionado) <> 0 then raise exception 'PRUEBA M130 · 8: otro ve los 130 de la cuenta'; end if;
end $$;
reset role;

-- 9 · Las vueltas atrás (los ficheros de verdad), con datos dentro: primero la de la 1046, luego la de la 1045.
\i supabase/vuelta-atras/20261214T1046_m130_contador_comisiones.down.sql
\i supabase/vuelta-atras/20261214T1045_m130_modelos.down.sql
do $$ begin
  if to_regclass('public.conta_modelo_fraccionado') is not null or to_regclass('public.conta_despacho_modelos') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'company_tax_profile' and column_name = 'proponer_bloqueo') then
    raise exception 'PRUEBA M130 · 9: la vuelta atrás deja algo';
  end if;
  if position('comisiones' in pg_get_functiondef('public.conta_banco_est_contador(uuid,date,date)'::regprocedure)) > 0 then raise exception 'PRUEBA M130 · 9: el contador sigue con las comisiones'; end if;
end $$;

rollback;

-- supabase/staging/sql/20261223_m303s_iva_simplificado_prueba.sql
--
-- SOLO STAGING. Prueba del M303S (20261223T1400_80cy1u_m303s_iva_simplificado), que el ensayo de staging pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. En la gestoría de ejemplo del núcleo, con una empresa nueva. Todo inventado (T11).
-- El 2026 de un transportista (722) en módulos y en el I.V.A. simplificado (conta_estimacion_modulos y conta_estimacion_modulos_guardar,
-- conta_impuesto_303_calcular, conta_impuesto_303_regularizacion, conta_impuesto_303_desde_libro, conta_impuesto_303_fichero,
-- conta_impuesto_303_contabilizar, conta_impuesto_casillas_poner, conta_impuesto_reglas, conta_impuesto_349_calcular y tax_return_check). Las cuentas, a mano:
--   a 1 de enero: 1 asalariado + el titular y 10 t: 2 × 4.149,99 + 10 × 388,55 = 12.185,48; al 5 %, 609,27 cada trimestre;
--   1T: compras 1.000 + 210; furgoneta 2.000 + 420; bienes de la U.E. 500 (105); inversión del sujeto pasivo 100 (21):
--       609,27 + 105 + 21 = 735,27; − 420 = 315,27;
--   4T: 1,5 asalariados de media: 2,5 × 4.149,99 + 3.885,50 = 14.260,48; soportadas 210 + 105 + 21 = 336 y el 1 %, 142,60;
--       14.260,48 − 478,60 = 13.781,88; mínima, 1.426,05; ingresado, 3 × 609,27 = 1.827,81: 11.954,07.
--   a. sin régimen, sin datos-base o sin su módulo, no hay resultado y se dice; b. el 1T; c. lo escrito a mano; d. el 4T;
--   e. dos actividades, temporada, alta a mitad de trimestre y cuota mínima; f. lo que no se sabe hacer, se dice;
--   i. presentado fuera, cambio de régimen, sin facturas, tras la baja; y el 349, contra los libros;
--   g. el estimado, el fichero, los modelos y contabilizar; h. las funciones de dentro no se llaman desde fuera.

-- sin usuario: se prueba con la identidad de la administradora de la semilla por el claim (request.jwt.claims); los permisos se miran en el bloque h.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA M303S: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_303_simplificado(uuid,integer,text,jsonb)') is null
     or strpos(pg_get_functiondef('public.conta_impuesto_303_calcular(uuid,integer,text)'::regprocedure), 'M303S') = 0 then
    raise exception 'PRUEBA M303S · 0: falta la 20261223T1400 delante.';
  end if;
end $$;
set local statement_timeout = '120s';
-- Staging no tiene hoy la función de los valores del despacho (E5b2, en producción desde el 08/12): solo si falta, y solo en esta transacción,
-- una con la misma forma y los valores de la empresa.
do $$ begin
  if to_regprocedure('public.conta_parametros_efectivos(uuid)') is null then
    execute $f$create function public.conta_parametros_efectivos(p_company uuid)
      returns table (despacho boolean, vat_cash_basis boolean, vat_cash_basis_origen text, sii boolean, sii_origen text, vat_prorata boolean, vat_prorata_pct numeric, vat_prorata_origen text,
                     despacho_vat_cash_basis boolean, despacho_sii boolean, despacho_vat_prorata boolean, despacho_vat_prorata_pct numeric)
      language sql stable set search_path = public as $q$
        select false, coalesce(tp.vat_cash_basis, false), 'empresa', coalesce(tp.sii, false), 'empresa', coalesce(tp.vat_prorata, false), tp.vat_prorata_pct, 'empresa',
               null::boolean, null::boolean, null::boolean, null::numeric
          from public.company c left join public.company_tax_profile tp on tp.company_id = c.id where c.id = p_company $q$ $f$;
  end if;
end $$;

create function pg_temp.espera(p_que text, p_hay text, p_esperado text) returns void language plpgsql as $$
begin
  if p_hay is distinct from p_esperado then raise exception 'PRUEBA M303S · %: sale «%» y se esperaba «%».', p_que, p_hay, p_esperado; end if;
end $$;
-- Tipo 5, de la U.E.; tipo 7, inversión del sujeto pasivo: el total es la base, y la cuota la pone quien compra.
create function pg_temp.r(p_n int, p_fecha text, p_fac text, p_base numeric, p_cuota numeric, p_tipo int) returns jsonb language sql as $$
  select jsonb_build_object('ejercicio', 2026, 'actividad', 9, 'numero', p_n, 'fecha', p_fecha, 'proveedor', 'PROVEEDOR DE PRUEBA M303S', 'nif', case p_tipo when 5 then 'DE000000431' else 'B00000431' end, 'factura', p_fac,
    'grupo', '01', 'tramos', jsonb_build_array(jsonb_build_object('base', p_base, 'pct', case when p_cuota = 0 then 0 else 21 end, 'cuota', p_cuota)), 'recargo', 0, 'retencion', null,
    'total', p_base + case when p_tipo in (5, 7) then 0 else p_cuota end, 'pagada', null, 'importe_pagado', null, 'tipo_factura', p_tipo, 'recargo_eq', false, 'gasto', null, 'prorrata', false, 'criterio_caja', false)
$$;
-- Las casillas guardadas que no son cero, y el resultado de las comprobaciones.
create function pg_temp.casillas(p_p text, p_cuales text[]) returns text language sql as $$
  select coalesce(string_agg(b.box || '=' || b.value::numeric(12,2), ' ' order by b.box::int), '') from public.tax_return t join public.tax_return_box b on b.tax_return_id = t.id
   where t.company_id = 'c0e2b1b1-0000-4000-8000-0000000003e5' and t.form_code = '303' and t.fiscal_year = 2026 and t.period = p_p and t.sequence = 1 and b.box = any (p_cuales) and b.value <> 0
$$;
create function pg_temp.dice(p_p text, p_clave text default 'simplified') returns text language sql as $$
  select k.result || ': ' || k.title from public.tax_return t join public.tax_return_check k on k.tax_return_id = t.id
   where t.company_id = 'c0e2b1b1-0000-4000-8000-0000000003e5' and t.form_code = '303' and t.fiscal_year = 2026 and t.period = p_p and t.sequence = 1 and k.check_key = p_clave
$$;
create function pg_temp.datos(p_act uuid, p_mom text, p_asa numeric, p_uni jsonb, p_mas jsonb default '{}') returns void language sql as $$
  select public.conta_estimacion_modulos_guardar('c0e2b1b1-0000-4000-8000-0000000003e5', jsonb_build_object('actividad_id', p_act, 'ejercicio', 2026, 'momento', p_mom, 'unidades', p_uni,
    'vehiculos', 1, 'asalariados', p_asa) || p_mas)
$$;
-- «Traer de ERP10» hoy solo admite estimación directa: se trae con ella y se vuelve a módulos. El 303 lee lo mismo de los libros.
create function pg_temp.trae(p_recs jsonb, p_num int, p_act uuid, p_nuevas int) returns void language plpgsql as $$
declare x jsonb;
begin
  update public.company_tax_profile set tax_regime = 'directa_simplificada' where company_id = 'c0e2b1b1-0000-4000-8000-0000000003e5';
  x := public.conta_estimacion_traer_erp10('c0e2b1b1-0000-4000-8000-0000000003e5', p_recs, '[]'::jsonb, jsonb_build_array(jsonb_build_object('numero', p_num, 'actividad_id', p_act)), false, 'Prueba M303S');
  update public.company_tax_profile set tax_regime = 'objetiva' where company_id = 'c0e2b1b1-0000-4000-8000-0000000003e5';
  if (x->'recibidas'->>'nuevas')::int <> p_nuevas then raise exception 'PRUEBA M303S · no han entrado %: %', p_nuevas, x; end if;
end $$;
-- Calcula con la [110] a 0 (sin saber lo que quedó por compensar no hay casillas).
create function pg_temp.calcula(p_p text) returns void language plpgsql as $$
begin
  perform public.conta_impuesto_casillas_poner((public.conta_impuesto_303_calcular('c0e2b1b1-0000-4000-8000-0000000003e5', 2026, p_p)->>'declaracion')::uuid, '{"110": 0}', 'Prueba M303S');
end $$;
create function pg_temp.falla(p_que text, p_sql text, p_como text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm !~ p_como then raise exception 'PRUEBA M303S · %: falla con «%» y se esperaba «%».', p_que, sqlerrm, p_como; end if;
    return;
  end;
  raise exception 'PRUEBA M303S · %: tenía que fallar.', p_que;
end $$;

do $$
declare
  a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2b1b1-0000-4000-8000-0000000003e5';
  a1 constant uuid := 'c0e2b1b1-0000-4000-8000-0000000003a1'; a2 constant uuid := 'c0e2b1b1-0000-4000-8000-0000000003a2';
  sus constant text[] := array['47','48','49','50','51','52','53','54','55','56','57','58','64','66','71','27','28','29','45','46'];
  x jsonb; y jsonb; v text; v_ret uuid; q int;
begin
  insert into public.company (id, account_id, legal_name, tax_id, entity_kind) values (emp, a, 'EMPRESA DE PRUEBA M303S', '00000000T', 'self_employed');
  insert into public.company_tax_profile (company_id, account_id, tax_regime, vat_scheme_code) values (emp, a, 'objetiva', null)
  on conflict (company_id) do update set tax_regime = 'objetiva', vat_scheme_code = null, vat_prorata = false, vat_prorata_pct = null;
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, income_group, expense_group, iae_code, erp10_epigrafe)
  values (a1, a, emp, 'business', 'TRANSPORTE DE PRUEBA', true, 9, '2024-01-01', '01', '01', '1_722', '722A');
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  perform pg_temp.trae(jsonb_build_array(pg_temp.r(9501, '2026-02-01', 'M3-A', 1000, 210, 1), pg_temp.r(9502, '2026-02-02', 'M3-FURGO', 2000, 420, 1),
         pg_temp.r(9503, '2026-02-03', 'M3-UE', 500, 105, 5), pg_temp.r(9504, '2026-02-04', 'M3-ISP', 100, 21, 7)), 9, a1, 4);
  insert into public.conta_estimacion_bien (account_id, company_id, codigo, descripcion, fecha_compra, fecha_funcionamiento, factura_compra, precio, porcentaje)
  values (a, emp, 9501, 'FURGONETA DE PRUEBA', '2026-02-02', '2026-02-02', 'M3-FURGO', 2000, 10);

  perform public.conta_impuesto_obligaciones_calcular(emp);

  -- ── a · Sin lo que hace falta, no hay resultado, y se dice ──
  y := public.conta_impuesto_303_calcular(emp, 2026, '1T');
  if pg_temp.dice('1T', 'book_vs_303') !~ '^error: .*ponle el régimen simplificado' then raise exception 'PRUEBA M303S · a: módulos con I.V.A. general: %', y; end if;
  update public.company_tax_profile set vat_scheme_code = 'simplificado' where company_id = emp;
  y := public.conta_impuesto_303_calcular(emp, 2026, '1T'); v_ret := (y->>'declaracion')::uuid;
  if (y->>'sabido')::boolean or pg_temp.dice('1T') !~ '^error: .*Faltan los datos-base a 1 de enero de 2026' then raise exception 'PRUEBA M303S · a: sin datos-base: % / %', y, pg_temp.dice('1T'); end if;
  perform pg_temp.datos(a1, 'inicio', 1, '{"no_asalariado": 1}');
  perform public.conta_impuesto_303_calcular(emp, 2026, '1T');
  if pg_temp.dice('1T') !~ '^error: .*falta «Carga de vehículos»: ponlo, aunque sea 0' then raise exception 'PRUEBA M303S · a: sin la carga: %', pg_temp.dice('1T'); end if;
  perform pg_temp.espera('a · sin resultado, sin [71]', pg_temp.casillas('1T', array['71']), '');
  raise notice 'M303S · a · lo que falta, se dice ✓';

  -- ── b · El 1T ──
  perform pg_temp.datos(a1, 'inicio', 1, '{"no_asalariado": 1, "carga": 10}');
  perform public.conta_impuesto_casillas_poner(v_ret, '{"110": 0}', 'Prueba M303S');
  y := public.conta_impuesto_303_calcular(emp, 2026, '1T');
  perform pg_temp.espera('b · el 1T', pg_temp.casillas('1T', sus), '47=609.27 51=105.00 53=21.00 54=735.27 55=420.00 57=420.00 58=315.27 64=315.27 66=315.27 71=315.27');
  if not (y->>'sabido')::boolean or (y->>'importe')::numeric <> 315.27 or y->>'resultado' <> 'to_pay' then raise exception 'PRUEBA M303S · b: %', y; end if;
  if exists (select 1 from public.tax_return_check where tax_return_id = v_ret and result = 'error') then
    raise exception 'PRUEBA M303S · b: no se puede presentar: %', (select string_agg(check_key || ' ' || title, ' / ') from public.tax_return_check where tax_return_id = v_ret and result = 'error'); end if;
  perform pg_temp.espera('b · lo que dice', pg_temp.dice('1T'), 'ok: Régimen simplificado. TRANSPORTE DE PRUEBA: cuota del año 12.185,48 €, al 5 % = 609,27 €.');
  if exists (select 1 from public.tax_return_check where tax_return_id = v_ret and check_key = 'ledger_477_472') then raise exception 'PRUEBA M303S · b: compara con el 477.'; end if;
  select string_agg(array_to_string(boxes, ','), ';' order by array_to_string(boxes, ',')) into v from public.tax_return_line where tax_return_id = v_ret;
  perform pg_temp.espera('b · las casillas de cada factura', v, ';51;53;55');
  raise notice 'M303S · b · el 1T, al céntimo ✓';

  -- ── c · A mano ──
  perform public.conta_impuesto_casillas_poner(v_ret, '{"47": 600}', 'Prueba M303S');
  perform pg_temp.espera('c · la [47] a mano manda', pg_temp.casillas('1T', array['47', '54', '58', '71']), '47=600.00 54=726.00 58=306.00 71=306.00');
  perform public.conta_impuesto_casillas_poner(v_ret, '{"47": null}', 'Prueba M303S');
  perform pg_temp.espera('c · y se quita', pg_temp.casillas('1T', array['47', '58']), '47=609.27 58=315.27');
  raise notice 'M303S · c · a mano ✓';

  -- ── d · El 4T ──
  perform pg_temp.datos(a1, 'anual', 1.5, '{"no_asalariado": 1, "carga": 10}');
  y := public.conta_impuesto_303_calcular(emp, 2026, '4T');
  if (y->>'sabido')::boolean or pg_temp.dice('4T') !~ '^error: .*ingresaste a cuenta en 1T, 2T, 3T' then raise exception 'PRUEBA M303S · d: sin los 303 de antes: %', pg_temp.dice('4T'); end if;
  for q in 1 .. 3 loop
    v_ret := (public.conta_impuesto_303_calcular(emp, 2026, q || 'T')->>'declaracion')::uuid;
    if q > 1 then perform public.conta_impuesto_casillas_poner(v_ret, '{"110": 0}', 'Prueba M303S'); end if;
    update public.tax_return set status = 'filed', filed_at = now(), filed_via = 'outside', aeat_csv = 'M303SPRUEBA' || q where id = v_ret;
  end loop;
  v_ret := (public.conta_impuesto_303_calcular(emp, 2026, '4T')->>'declaracion')::uuid;
  perform public.conta_impuesto_casillas_poner(v_ret, '{"110": 0}', 'Prueba M303S');
  perform pg_temp.espera('d · el 4T', pg_temp.casillas('4T', sus), '48=13781.88 49=1827.81 50=11954.07 54=11954.07 58=11954.07 64=11954.07 66=11954.07 71=11954.07');
  perform pg_temp.espera('d · lo que dice', pg_temp.dice('4T'), 'warning: Régimen simplificado. TRANSPORTE DE PRUEBA: cuota del año 14.260,48 €, menos 478,60 € de I.V.A. de tus compras (con el 1 % de difícil justificación) = 13.781,88 €; mínimo, 1.426,05 €: queda 13.781,88 €. No hay ninguna venta del año en los libros: la página 04 diría que no has tenido operaciones. Trae tus facturas emitidas y vuelve a calcular.');
  update public.conta_estimacion_bien set fecha_baja = '2026-11-01', motivo_baja = 'venta', importe_venta = 1000 where company_id = emp and codigo = 9501;
  y := public.conta_impuesto_303_calcular(emp, 2026, '4T');
  if (y->>'sabido')::boolean or pg_temp.dice('4T') !~ 'Vendiste «FURGONETA DE PRUEBA».*\[52\]' then raise exception 'PRUEBA M303S · d: el bien vendido: %', pg_temp.dice('4T'); end if;
  perform public.conta_impuesto_casillas_poner(v_ret, '{"52": 210}', 'Prueba M303S');
  perform pg_temp.espera('d · con el bien vendido', pg_temp.casillas('4T', array['50', '52', '54', '58', '71', '99', '88']), '50=11954.07 52=210.00 54=12164.07 58=12164.07 71=12164.07 88=-1000.00 99=1000.00');
  perform public.conta_impuesto_casillas_poner(v_ret, '{"52": null}', 'Prueba M303S');
  update public.conta_estimacion_bien set fecha_baja = null, motivo_baja = null, importe_venta = null where company_id = emp and codigo = 9501;
  perform public.conta_impuesto_303_calcular(emp, 2026, '4T');
  raise notice 'M303S · d · el 4T, al céntimo ✓';

  -- ── g · El estimado, el fichero, los modelos y contabilizar ──
  x := public.conta_impuesto_303_desde_libro(emp, 2026, '1T');
  perform pg_temp.espera('g · el estimado', (x->>'27')::numeric(12,2) || '|' || (x->>'45')::numeric(12,2) || '|' || (x->>'46')::numeric(12,2), '735.27|420.00|315.27');
  perform public.conta_impuesto_aviso_aceptar((select id from public.tax_return_check where tax_return_id = v_ret and check_key = 'simplified'), 'Prueba M303S: sin ventas a propósito.');
  x := public.conta_impuesto_303_fichero(v_ret);
  if x->'simplificado'->'actividades'->0->>'epigrafe' is distinct from '722' or (x->'simplificado'->'actividades'->0->>'M')::numeric is distinct from 13781.88
     or x->'simplificado'->>'presenta_347' is null then raise exception 'PRUEBA M303S · g: el fichero: %', x->'simplificado'; end if;
  if (select k.active from public.conta_impuesto_reglas(emp) k where k.form_code = '390') or not (select k.active from public.conta_impuesto_reglas(emp) k where k.form_code = '303') then
    raise exception 'PRUEBA M303S · g: el 303 sí y el 390 no: %', (select jsonb_agg(k) from public.conta_impuesto_reglas(emp) k where k.form_code in ('303', '390')); end if;
  select id into v_ret from public.tax_return where company_id = emp and form_code = '303' and fiscal_year = 2026 and period = '1T';
  x := public.conta_impuesto_303_contabilizar(v_ret);
  if x->>'mensaje' !~ 'no lleva asientos' or (select status || coalesce(liquidation_entry_id::text, '') from public.tax_return where id = v_ret) <> 'booked' then raise exception 'PRUEBA M303S · g: contabilizar: %', x; end if;
  -- El 349 del 1T: 500 de la U.E., lo mismo que los libros.
  insert into public.tax_obligation (account_id, company_id, form_code, cadence, active, origin, why, reason) values (a, emp, '349', 'quarterly', true, 'added', 'Prueba M303S', 'Prueba M303S') on conflict do nothing;
  update public.tax_obligation set active = true, origin = 'added', reason = 'Prueba M303S' where company_id = emp and form_code = '349' and valid_to is null;
  x := public.conta_impuesto_349_calcular(emp, 2026, '1T');
  select k.result || ': ' || k.title into v from public.tax_return t join public.tax_return_check k on k.tax_return_id = t.id where t.company_id = emp and t.form_code = '349' and t.period = '1T' and k.check_key = 'eu_349_vs_303';
  -- Con UEV2.2 delante, la frase sigue con las ventas.
  perform pg_temp.espera('g · el 349', left(v, 82), 'ok: Suma 500,00 €, lo mismo que la [10] del 303 del 1T (en módulos, de los libros)');
  -- Una factura que llega tarde a un trimestre presentado: se avisa, no se mete sola.
  perform pg_temp.trae(jsonb_build_array(pg_temp.r(9505, '2026-02-20', 'M3-TARDE', 100, 21, 7)), 9, a1, 1);
  perform public.conta_impuesto_303_calcular(emp, 2026, '4T');
  if pg_temp.dice('4T') !~ '^warning: .*En 1T, ya presentado' then raise exception 'PRUEBA M303S · g: la que llega tarde: %', pg_temp.dice('4T'); end if;
  raise notice 'M303S · g · estimado, fichero, modelos y contabilizar ✓';

  -- ── e · Dos actividades; otros epígrafes; temporada; alta a mitad; mínima ──
  delete from public.tax_return where company_id = emp;
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, income_group, expense_group, iae_code)
  values (a2, a, emp, 'business', 'TALLER DE PRUEBA', false, 10, '2026-05-16', '01', '01', '1_699');
  perform pg_temp.calcula('1T');
  perform pg_temp.espera('e · en el 1T, solo la que ya estaba', pg_temp.casillas('1T', array['47']), '47=609.27');
  -- 7.671,69 + 50 × 46,31 = 9.987,19; al 10 %, 998,72; del 16/05 al 30/06, 46 de 91 días: 504,85. Con las 609,27: 1.114,12.
  perform pg_temp.datos(a2, 'inicio', 0, '{"no_asalariado": 1, "superficie": 50}');
  perform pg_temp.calcula('2T');
  perform pg_temp.espera('e · 2T, a mitad', pg_temp.casillas('2T', array['47']), '47=1114.12');
  -- Temporada: 100 días el año anterior, del 01/06 al 31/08 de este: 9.987,19 / 100 × 30 × 10 % × 1,35 = 404,48.
  perform pg_temp.datos(a2, 'inicio', 0, '{"no_asalariado": 1, "superficie": 50}', '{"temporada_dias": 100, "temporada_desde": "2026-06-01", "temporada_hasta": "2026-08-31"}');
  perform pg_temp.calcula('2T');
  perform pg_temp.espera('e · 2T, de temporada', pg_temp.casillas('2T', array['47']), '47=1013.75');
  -- 4T: el taller, con 8.400 de I.V.A. de sus compras, a la mínima: 9.987,19 × 32 % × 1,35 (92 días de temporada) = 4.314,47.
  insert into public.company_activity (id, account_id, company_id, kind, description, erp10_number, started_on) values ('c0e2b1b1-0000-4000-8000-0000000003a3', a, emp, 'business', 'DE PASO', 11, '2027-01-01');
  perform pg_temp.trae(jsonb_build_array(pg_temp.r(9506, '2026-10-20', 'M3-TALLER', 40000, 8400, 1) || '{"actividad": 10}'), 10, a2, 1);
  perform pg_temp.datos(a2, 'anual', 0, '{"no_asalariado": 1, "superficie": 50}');
  v_ret := (public.conta_impuesto_303_calcular(emp, 2026, '4T')->>'declaracion')::uuid;
  if pg_temp.dice('4T') !~ '^error: .*la temporada está en los de 1 de enero o en los definitivos, pero no en los dos' then raise exception 'PRUEBA M303S · e: temporada en uno solo: %', pg_temp.dice('4T'); end if;
  perform pg_temp.datos(a2, 'anual', 0, '{"no_asalariado": 1, "superficie": 50}', '{"temporada_dias": 100, "temporada_desde": "2026-06-01", "temporada_hasta": "2026-08-31"}');
  perform public.conta_impuesto_casillas_poner(v_ret, '{"49": 0, "110": 0}', 'Prueba M303S');
  -- El transporte, con la tardía: 14.260,48 − (357 + 142,60) = 13.760,88. El taller: (9.987,19 − 8.400 − 99,87) × 1,35 = 2.007,88, menos que 4.314,47.
  perform pg_temp.espera('e · 4T de las dos', pg_temp.casillas('4T', array['48', '49', '50', '58']), '48=18075.35 50=18075.35 58=18075.35');
  if pg_temp.dice('4T') !~ '^warning: .*no haya viajes, hoteles ni restaurantes' then raise exception 'PRUEBA M303S · e: no avisa del taller: %', pg_temp.dice('4T'); end if;
  if pg_temp.dice('4T') !~ '«TALLER DE PRUEBA» no ha estado abierta todo 2026' or pg_temp.dice('4T') !~ 'No hay ninguna venta del año' then raise exception 'PRUEBA M303S · e: los avisos del 4T: %', pg_temp.dice('4T'); end if;
  raise notice 'M303S · e · dos actividades, temporada, alta a mitad y mínima ✓';

  -- ── i · Los bordes que encontró la revisión ──
  -- Presentado fuera sin datos-base: con la [58] y la [71] del justificante basta en el 4T; del 1T al 3T, también la [47].
  delete from public.conta_estimacion_modulos where company_id = emp and actividad_id = a2;
  v_ret := (public.conta_impuesto_303_calcular(emp, 2026, '3T')->>'declaracion')::uuid;
  perform public.conta_impuesto_casillas_poner(v_ret, '{"58": 726, "110": 0, "78": 0, "87": 0, "71": 726}', 'Prueba M303S');
  if pg_temp.dice('3T') !~ '^error: .*Escribe también la casilla \[47\]' then raise exception 'PRUEBA M303S · i: sin la [47]: %', pg_temp.dice('3T'); end if;
  perform pg_temp.falla('i · fuera sin la [47]', format('select public.conta_impuesto_fuera(%L, %L, ''M303SPRUEBA00001'', false, null, null, null)', v_ret, 'c0e20000-0000-4000-8000-0000000000e1'), 'simplified');
  perform public.conta_impuesto_casillas_poner(v_ret, '{"47": 600}', 'Prueba M303S');
  perform pg_temp.espera('i · solo lo del justificante', pg_temp.casillas('3T', sus), '47=600.00 58=726.00 64=726.00 66=726.00 71=726.00');
  if pg_temp.dice('3T') !~ '^warning: .*La \[47\] la escribió una persona' then raise exception 'PRUEBA M303S · i: el justificante: %', pg_temp.dice('3T'); end if;
  perform public.conta_impuesto_fuera(v_ret, 'c0e20000-0000-4000-8000-0000000000e1', 'M303SPRUEBA00001', false, null, null, null);
  -- El 4T suma esa [47]: los que faltan son el 1T y el 2T.
  perform public.conta_impuesto_casillas_poner((public.conta_impuesto_303_calcular(emp, 2026, '4T')->>'declaracion')::uuid, '{"49": null}', 'Prueba M303S');
  if pg_temp.dice('4T') !~ 'ingresaste a cuenta en 1T, 2T:' then raise exception 'PRUEBA M303S · i: los que faltan: %', pg_temp.dice('4T'); end if;
  -- Las casillas del general no se escriben aquí.
  perform pg_temp.falla('i · la [27]', format('select public.conta_impuesto_casillas_poner((select id from public.tax_return where company_id = %L and form_code = ''303'' and fiscal_year = 2026 and period = ''4T''), ''{"27": 1}'', ''Prueba'')', emp), 'es del régimen general');
  -- El año de otro régimen se para.
  update public.tax_return_box set value = case box when '27' then 600 else 0 end where tax_return_id = v_ret and box in ('27', '47');
  perform pg_temp.calcula('2T');
  if pg_temp.dice('2T', 'book_vs_303') !~ '^error: .*ya presentados son del régimen general' then raise exception 'PRUEBA M303S · i: el año fue del general: %', pg_temp.dice('2T', 'book_vs_303'); end if;
  if not (select k.active from public.conta_impuesto_reglas(emp) k where k.form_code = '390') then raise exception 'PRUEBA M303S · i: el 390 de un año del general, quitado.'; end if;
  delete from public.tax_return where id = v_ret;
  -- Sin facturas y con la cuota compensada con lo de antes: sale 0, pero no es «sin actividad».
  v_ret := (public.conta_impuesto_303_calcular(emp, 2026, '3T')->>'declaracion')::uuid;
  perform pg_temp.datos(a2, 'inicio', 0, '{"no_asalariado": 1, "superficie": 50}');
  perform public.conta_impuesto_casillas_poner(v_ret, '{"110": 9000}', 'Prueba M303S');
  if (select result_kind from public.tax_return where id = v_ret) is distinct from 'zero' then raise exception 'PRUEBA M303S · i: con cuota no es sin actividad: %', (select result_kind from public.tax_return where id = v_ret); end if;
  -- Cerradas todas antes del trimestre: sin cuota, y no se pide nada.
  update public.company_activity set ended_on = '2026-06-20' where company_id = emp and id in (a1, a2);
  perform pg_temp.calcula('3T');
  if pg_temp.dice('3T') !~ '^ok: .*Ninguna actividad estaba abierta' then raise exception 'PRUEBA M303S · i: tras la baja: %', pg_temp.dice('3T'); end if;
  update public.company_activity set ended_on = null where company_id = emp and id in (a1, a2);
  raise notice 'M303S · i · presentado fuera, cambio de régimen, sin facturas y tras la baja ✓';

  -- ── f · Lo que no se sabe hacer, se dice ──
  update public.company_activity set vat_regime = 'general' where id = a2;
  perform public.conta_impuesto_303_calcular(emp, 2026, '2T');
  if pg_temp.dice('2T') !~ '^error: .*no va en el simplificado' then raise exception 'PRUEBA M303S · f: dos regímenes: %', pg_temp.dice('2T'); end if;
  update public.company_activity set vat_regime = null, iae_code = '1_665' where id = a2;
  perform public.conta_impuesto_303_calcular(emp, 2026, '2T');
  if pg_temp.dice('2T') !~ '^error: .*No tengo la tabla del simplificado de 2026 para el epígrafe 665' then raise exception 'PRUEBA M303S · f: sin tabla: %', pg_temp.dice('2T'); end if;
  y := public.conta_impuesto_303_calcular(emp, 2027, '1T');
  if (y->>'sabido')::boolean then raise exception 'PRUEBA M303S · f: 2027 sin su Orden: %', y; end if;
  perform pg_temp.falla('f · el estimado sin tabla', format('select public.conta_impuesto_303_desde_libro(%L, 2026, ''2T'')', emp), 'Falta algo para calcular el simplificado');
  update public.company_tax_profile set vat_prorata = true, vat_prorata_pct = 50 where company_id = emp;
  y := public.conta_impuesto_303_calcular(emp, 2026, '1T');
  if pg_temp.dice('1T', 'book_vs_303') !~ '^error: .*simplificado y aplica prorrata' then raise exception 'PRUEBA M303S · f: con prorrata: %', y; end if;
  update public.company_tax_profile set vat_prorata = false, vat_prorata_pct = null, tax_regime = 'directa_simplificada' where company_id = emp;
  y := public.conta_impuesto_303_calcular(emp, 2026, '1T');
  if pg_temp.dice('1T', 'book_vs_303') !~ '^error: .*va con la estimación objetiva' then raise exception 'PRUEBA M303S · f: simplificado sin módulos: %', y; end if;
  -- Fuera del simplificado, sus casillas no se escriben.
  select id into v_ret from public.tax_return where company_id = emp and form_code = '303' and fiscal_year = 2026 and period = '1T';
  perform pg_temp.falla('f · la [47] fuera', format('select public.conta_impuesto_casillas_poner(%L, ''{"47": 1}'', ''Prueba'')', v_ret), 'La casilla \[47\] no se escribe aquí');
  update public.company_tax_profile set vat_scheme_code = 'general' where company_id = emp;
  perform pg_temp.calcula('1T');
  if pg_temp.dice('1T', 'book_vs_303') !~ '^error: .*fue en módulos' then raise exception 'PRUEBA M303S · f: el año fue de módulos: %', pg_temp.dice('1T', 'book_vs_303'); end if;
  delete from public.conta_estimacion_modulos where company_id = emp;
  perform pg_temp.calcula('1T');
  if pg_temp.dice('1T', 'book_vs_303') !~ '^ok: ' then raise exception 'PRUEBA M303S · f: el general, sin nada de módulos: %', pg_temp.dice('1T', 'book_vs_303'); end if;
  perform pg_temp.espera('f · en el general, las de siempre', pg_temp.casillas('1T', array['47', '58', '27', '45', '28', '29']), '27=147.00 28=1200.00 29=252.00 45=777.00');
  raise notice 'M303S · f · lo que no se sabe, se dice; el general, igual ✓';
end $$;

-- ── h · Desde fuera ──
do $$
declare f text;
begin
  foreach f in array array['public._conta_modulos_iva(int)', 'public._conta_303_simplificada(uuid)', 'public._conta_303_simplificado_libro(uuid,int,text)', 'public._conta_303_simplificado(uuid,int,text,jsonb)'] loop
    if has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute') then raise exception 'PRUEBA M303S · h: % se llama desde fuera.', f; end if;
  end loop;
  raise notice 'M303S · h · las de dentro, solo dentro ✓';
end $$;
rollback;

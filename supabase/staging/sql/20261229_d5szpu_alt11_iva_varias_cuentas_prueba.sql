-- supabase/staging/sql/20261229_d5szpu_alt11_iva_varias_cuentas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261229T2000 (las facturas con cada tipo de I.V.A. en su cuenta que el alta dejó fuera del libro) y de su vuelta atrás, con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. Se crea una sociedad INVENTADA (T11) con sus asientos como los dejó el alta. Lo que toca:
-- public.journal_entry, public.journal_line, public.vat_book_entry, public.supplier_invoice, public.customer_invoice, public.conta_erp10_cuadre_diferencia y public.conta_alta_sociedad.
-- Los caminos:
--   1. Sin sociedades así no hace nada.
--   2. Con una venta que ERP10 no ha dicho por tipos, para sin tocar nada.
--   3. Con ella: compras y ventas al libro (también un abono, una con su parte exenta ya en el libro, dos cuotas iguales de tipos distintos y los tipos que ya no están vigentes, 2 y 7,5 %), los saldos
--      iguales y la cadena entera; lo que ya estaba, igual. Pasarla dos veces no cambia nada.
--      De las retenciones, solo se pone la del alquiler que tiene otro igual en la 621: ni un importe distinto, ni unos intereses, ni una sin otra igual. También en una sociedad que solo tiene eso.
--      Con un 303 o un 115 ya presentado, o con facturas nuevas tras aplicarla, para.
--   4. La vuelta atrás para si alguien ha cambiado una de esas retenciones; si no, lo deja todo como estaba.
--
-- sin usuario: es una corrección de datos; no cambia ninguna función ni permiso.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA alt11: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
-- Producción tiene la autoliquidada (1400) y la emitida sin I.V.A. (SOC4); staging, no: sin ellas la parte exenta de una venta no va al libro. Se van con el ROLLBACK.
select to_regprocedure('public._conta_traer_operacion(uuid,text)') is not null as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261229T1000_7methj_vex3_operacion_de_la_emitida.down.sql
\endif
\i supabase/migrations/20261223T1400_xnb8jd_traer_autoliquidadas.sql
\i supabase/migrations/20261226T1300_d5szpu_soc4_emitida_sin_iva_al_libro.sql

-- 1 · Sin ellas. ---------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261229T2000_d5szpu_alt11_iva_varias_cuentas.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_d5szpu_iva_cuentas) then raise exception 'PRUEBA alt11 · 1: ha tocado algo sin esas facturas.'; end if;
  raise notice 'PRUEBA alt11 · 1: sin esas facturas no hace nada. OK';
end $$;

-- La sociedad, como la dejó el alta: los apuntes de I.V.A. sin tipo. --------------------------------------------------------------
create function pg_temp.ap(p_cuenta text, p_debe int, p_haber int, p_concepto text default 'x', p_iva text default null) returns jsonb language sql as $f$
  select jsonb_build_object('concepto', p_concepto, 'cuenta', p_cuenta, 'nombre', 'INVENTADA', 'debe', p_debe, 'haber', p_haber) || case when p_iva is null then '{}'::jsonb else jsonb_build_object('iva', p_iva::jsonb) end $f$;
create function pg_temp.asiento(p_serie text, p_doc text, p_fecha text, p_apuntes jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('clave', p_serie || '.' || p_doc, 'serie', p_serie, 'documento', p_doc, 'fecha', p_fecha, 'concepto', 'Inventado d5szpu ' || p_doc, 'apuntesLeidos', jsonb_array_length(p_apuntes), 'apuntes', p_apuntes) $f$;
create function pg_temp.factura(p_libro text, p_doc text, p_fecha text, p_nif text, p_tramos jsonb, p_base int, p_cuota int, p_total int) returns jsonb language sql as $f$
  select jsonb_build_object('libro', p_libro, 'numero', 'D5-' || p_doc, 'serie', 'D5', 'numeroSolo', p_doc, 'fecha', p_fecha, 'nif', p_nif, 'nombre', 'INVENTADO', 'tramos', p_tramos, 'base', p_base, 'cuota', p_cuota, 'total', p_total,
    'retencion', null, 'asiento', case p_libro when 'recibidas' then '2.' else '1.' end || p_doc || '|' || p_fecha, 'pendiente', 0) $f$;
create function pg_temp.sociedad(p_c uuid, p_nif text, p_asientos jsonb, p_facturas jsonb) returns uuid language plpgsql as $f$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; r jsonb;
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, setup_step, setup_completed_at) values (p_c, a, 'Prueba d5szpu inventada ' || p_nif, p_nif, 'nif_es', 'company', 'hecho', now());
  insert into public.company_tax_profile (account_id, company_id, tax_territory, chart_kind, account_digits, tax_forms) values (a, p_c, 'peninsula_baleares', 'pymes', 8, array['303']);
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (a, p_c, '2026', '2026-01-01', '2026-12-31');
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  r := public.conta_traer_cargar(p_c, '2026', jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[8]'::jsonb, 'asientos', p_asientos, 'facturas', p_facturas,
    'cuentas', (select jsonb_agg(distinct jsonb_build_object('codigo', y->>'cuenta', 'nombre', 'INVENTADA')) from jsonb_array_elements(p_asientos) x, jsonb_array_elements(x->'apuntes') y),
    'terceros', jsonb_build_array(jsonb_build_object('clase', 'cliente', 'codigo', '43000001', 'nombre', 'CLIENTE INVENTADO D5', 'nombreComercial', '', 'nif', 'A00000000'),
                                  jsonb_build_object('clase', 'proveedor', 'codigo', '40000001', 'nombre', 'PROVEEDOR INVENTADO D5', 'nombreComercial', '', 'nif', 'B00000000'),
                                  jsonb_build_object('clase', 'cliente', 'codigo', '43000002', 'nombre', 'OTRO INVENTADO D5', 'nombreComercial', '', 'nif', 'B00000000')),
    'aprendido', '[]'::jsonb, 'pendientesNoExactos', '[]'::jsonb, 'raros', '[]'::jsonb,
    'sumas', (select jsonb_agg(z) from (select y->>'cuenta' as cuenta, 'INVENTADA' as nombre, sum((y->>'debe')::int) as debe, sum((y->>'haber')::int) as haber from jsonb_array_elements(p_asientos) x, jsonb_array_elements(x->'apuntes') y group by 1) z), 'inmovilizado', null, 'frases', '[]'::jsonb), 'Prueba d5szpu');
  while coalesce((r->>'acabado')::boolean, true) is false loop r := public.conta_traer_seguir((r->>'carga')::uuid); end loop;
  update public.import_run set detail = detail || '{"sumas_de": "lectura_completa"}' where id = (r->>'carga')::uuid;   -- como el alta (conta_alta_sociedad_traer)
  perform public.conta_traer_dar_por_bueno((r->>'carga')::uuid, 'Prueba d5szpu');
  return (r->>'carga')::uuid;
end $f$;
create function pg_temp.t(variadic p int[]) returns jsonb language sql as $f$   -- tipo, base, cuota…
  select jsonb_agg(jsonb_build_object('tipo', p[k], 'base', p[k + 1], 'cuota', p[k + 2]) order by k) from generate_series(1, array_length(p, 1), 3) k $f$;
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; u constant uuid := 'c0e20000-0000-4000-8000-0000000000e1'; c constant uuid := 'c0e20000-0000-4000-8000-0000000000e5';
begin
  perform pg_temp.sociedad(c, 'B00000000', jsonb_build_array(
    -- De enero a septiembre, también.
    pg_temp.asiento('2', '1', '2026-09-15', jsonb_build_array(pg_temp.ap('60000000', 3000, 0), pg_temp.ap('47200075', 150, 0), pg_temp.ap('47200002', 20, 0), pg_temp.ap('40000001', 0, 3170))),
    -- Una compra de un solo tipo, que ya está en el libro.
    pg_temp.asiento('2', '2', '2026-10-02', jsonb_build_array(pg_temp.ap('60000000', 1000, 0), pg_temp.ap('47200021', 210, 0, 'x', '{"tipo":21,"base":1000,"libro":"received"}'), pg_temp.ap('40000001', 0, 1210))),
    pg_temp.asiento('2', '3', '2026-10-05', jsonb_build_array(pg_temp.ap('60000000', 3000, 0), pg_temp.ap('47200021', 420, 0), pg_temp.ap('47200010', 100, 0), pg_temp.ap('40000001', 0, 3520))),
    -- Su abono, en el haber.
    pg_temp.asiento('2', '4', '2026-10-06', jsonb_build_array(pg_temp.ap('60000000', 0, 3000), pg_temp.ap('47200021', 0, 420), pg_temp.ap('47200010', 0, 100), pg_temp.ap('40000001', 3520, 0))),
    -- La misma cuota al 4 y al 10: lo dice la cuenta.
    pg_temp.asiento('2', '5', '2026-10-07', jsonb_build_array(pg_temp.ap('60000000', 175, 0), pg_temp.ap('47200010', 5, 0), pg_temp.ap('47200004', 5, 0), pg_temp.ap('40000001', 0, 185))),
    -- Con un tipo que Sumied no tiene (el 5 %): fuera del libro, y el resto sigue.
    pg_temp.asiento('2', '6', '2026-10-07', jsonb_build_array(pg_temp.ap('60000000', 5489, 0), pg_temp.ap('47200021', 1041, 0), pg_temp.ap('47200005', 27, 0), pg_temp.ap('40000001', 0, 6557))),
    pg_temp.asiento('1', '7', '2026-10-31', jsonb_build_array(pg_temp.ap('70000000', 0, 20909), pg_temp.ap('47700021', 0, 3515), pg_temp.ap('47700004', 0, 167), pg_temp.ap('43000001', 24591, 0))),
    -- Una venta que ya tiene en el libro su parte sin I.V.A., pero no sus dos cuotas.
    pg_temp.asiento('1', '8', '2026-11-02', jsonb_build_array(pg_temp.ap('70000000', 0, 3000), pg_temp.ap('70000000', 0, 500, 'x', '{"tipo":0,"base":500,"libro":"issued","exento":true}'), pg_temp.ap('47700021', 0, 420), pg_temp.ap('47700004', 0, 40), pg_temp.ap('43000001', 3960, 0))),
    -- Una venta que el cuadre da como «distinta», con el 10 % en dos apuntes y ERP10 sumándolo.
    pg_temp.asiento('1', '14', '2026-11-03', jsonb_build_array(pg_temp.ap('70000000', 0, 55505), pg_temp.ap('47700010', 0, 368), pg_temp.ap('47700010', 0, 2249), pg_temp.ap('47700021', 0, 6161), pg_temp.ap('43000001', 64283, 0))),
    -- Alquileres: con su retención en la factura, sin ella (es la que se pone) y con un importe que no es el 19 % (no se toca). Unos intereses y otra compra al 19 % sin ninguna igual: no se tocan.
    pg_temp.asiento('2', '9', '2026-10-08', jsonb_build_array(pg_temp.ap('62100000', 165000, 0), pg_temp.ap('47200021', 34650, 0, 'x', '{"tipo":21,"base":165000,"libro":"received"}'), pg_temp.ap('47510019', 0, 31350) || '{"retencion":{"tipo":19,"base":165000}}'::jsonb, pg_temp.ap('40000001', 0, 168300))),
    pg_temp.asiento('2', '10', '2026-11-08', jsonb_build_array(pg_temp.ap('62100000', 165000, 0), pg_temp.ap('47200021', 34650, 0, 'x', '{"tipo":21,"base":165000,"libro":"received"}'), pg_temp.ap('47510019', 0, 31350), pg_temp.ap('40000001', 0, 168300))),
    pg_temp.asiento('2', '11', '2026-12-08', jsonb_build_array(pg_temp.ap('62100000', 165000, 0), pg_temp.ap('47200021', 34650, 0, 'x', '{"tipo":21,"base":165000,"libro":"received"}'), pg_temp.ap('47510019', 0, 31300), pg_temp.ap('40000001', 0, 168350))),
    pg_temp.asiento('2', '12', '2026-12-09', jsonb_build_array(pg_temp.ap('66200000', 165000, 0), pg_temp.ap('47200021', 34650, 0, 'x', '{"tipo":21,"base":165000,"libro":"received"}'), pg_temp.ap('47510019', 0, 31350), pg_temp.ap('40000001', 0, 168300))),
    pg_temp.asiento('2', '13', '2026-12-10', jsonb_build_array(pg_temp.ap('60000000', 100000, 0), pg_temp.ap('47200021', 21000, 0, 'x', '{"tipo":21,"base":100000,"libro":"received"}'), pg_temp.ap('47510019', 0, 19000), pg_temp.ap('40000001', 0, 102000)))),
    jsonb_build_array(pg_temp.factura('recibidas', '1', '2026-09-15', 'B00000000', '[{"tipo":7.5,"base":2000,"cuota":150},{"tipo":2,"base":1000,"cuota":20}]'::jsonb, 3000, 170, 3170), pg_temp.factura('recibidas', '2', '2026-10-02', 'B00000000', pg_temp.t(21, 1000, 210), 1000, 210, 1210),
      pg_temp.factura('recibidas', '3', '2026-10-05', 'B00000000', pg_temp.t(21, 2000, 420, 10, 1000, 100), 3000, 520, 3520), pg_temp.factura('recibidas', '4', '2026-10-06', 'B00000000', pg_temp.t(21, -2000, -420, 10, -1000, -100), -3000, -520, -3520),
      pg_temp.factura('recibidas', '5', '2026-10-07', 'B00000000', pg_temp.t(4, 125, 5, 10, 50, 5), 175, 10, 185), pg_temp.factura('recibidas', '6', '2026-10-07', 'B00000000', pg_temp.t(5, 530, 27, 21, 4959, 1041), 5489, 1068, 6557), pg_temp.factura('expedidas', '7', '2026-10-31', 'A00000000', pg_temp.t(21, 16738, 3515, 4, 4171, 167), 20909, 3682, 24591),
      pg_temp.factura('expedidas', '8', '2026-11-02', 'A00000000', pg_temp.t(21, 2000, 420, 4, 1000, 40, 0, 500, 0), 3500, 460, 3960),
      pg_temp.factura('expedidas', '14', '2026-11-03', 'A00000000', pg_temp.t(21, 29339, 6161, 10, 26166, 2617), 55505, 8778, 64283),
      pg_temp.factura('recibidas', '9', '2026-10-08', 'B00000000', pg_temp.t(21, 165000, 34650), 165000, 34650, 168300) || '{"retencion":{"tipo":19,"importe":31350}}'::jsonb,
      pg_temp.factura('recibidas', '10', '2026-11-08', 'B00000000', pg_temp.t(21, 165000, 34650), 165000, 34650, 168300), pg_temp.factura('recibidas', '11', '2026-12-08', 'B00000000', pg_temp.t(21, 165000, 34650), 165000, 34650, 168350),
      pg_temp.factura('recibidas', '12', '2026-12-09', 'B00000000', pg_temp.t(21, 165000, 34650), 165000, 34650, 168300), pg_temp.factura('recibidas', '13', '2026-12-10', 'B00000000', pg_temp.t(21, 100000, 21000), 100000, 21000, 102000)));
  -- Otra sociedad, solo con alquileres: el segundo, apuntado en compras y sin su retención.
  perform pg_temp.sociedad('c0e20000-0000-4000-8000-0000000000e6', 'A00000000', jsonb_build_array(
    pg_temp.asiento('2', '1', '2026-10-08', jsonb_build_array(pg_temp.ap('62100000', 45000, 0), pg_temp.ap('47200021', 9450, 0, 'x', '{"tipo":21,"base":45000,"libro":"received"}'), pg_temp.ap('47510019', 0, 8550) || '{"retencion":{"tipo":19,"base":45000}}'::jsonb, pg_temp.ap('40000001', 0, 45900))),
    pg_temp.asiento('2', '2', '2026-11-08', jsonb_build_array(pg_temp.ap('60000000', 45000, 0), pg_temp.ap('47200021', 9450, 0, 'x', '{"tipo":21,"base":45000,"libro":"received"}'), pg_temp.ap('47510019', 0, 8550), pg_temp.ap('40000001', 0, 45900))),
    pg_temp.asiento('2', '3', '2026-11-09', jsonb_build_array(pg_temp.ap('60000000', 1000, 0), pg_temp.ap('47200021', 210, 0, 'x', '{"tipo":21,"base":1000,"libro":"received"}'), pg_temp.ap('40000001', 0, 1210)))),
    jsonb_build_array(pg_temp.factura('recibidas', '1', '2026-10-08', 'B00000000', pg_temp.t(21, 45000, 9450), 45000, 9450, 45900) || '{"retencion":{"tipo":19,"importe":8550}}'::jsonb,
      pg_temp.factura('recibidas', '2', '2026-11-08', 'B00000000', pg_temp.t(21, 45000, 9450), 45000, 9450, 45900), pg_temp.factura('recibidas', '3', '2026-11-09', 'B00000000', pg_temp.t(21, 1000, 210), 1000, 210, 1210)));
  insert into public.conta_alta_sociedad (account_id, codigo, orden, estado, inicio, ejercicios, company_id, ok_por, ok_por_nombre, ok_texto)
  values (a, '9911', 1, 'dentro', '2026-10-01', array['2026'], c, u, 'Prueba', 'Prueba'), (a, '9912', 2, 'dentro', '2026-10-01', array['2026'], 'c0e20000-0000-4000-8000-0000000000e6', u, 'Prueba', 'Prueba');
end $$;

create function pg_temp.foto() returns text language sql as $f$
  select md5(concat_ws('#',
    (select string_agg(md5((to_jsonb(l))::text), '' order by l.id) from public.journal_line l where l.company_id in ('c0e20000-0000-4000-8000-0000000000e5', 'c0e20000-0000-4000-8000-0000000000e6')),
    (select string_agg(md5((to_jsonb(j) - 'updated_at')::text), '' order by j.id) from public.journal_entry j where j.company_id in ('c0e20000-0000-4000-8000-0000000000e5', 'c0e20000-0000-4000-8000-0000000000e6')),
    (select string_agg(md5((to_jsonb(v))::text), '' order by v.id) from public.vat_book_entry v where v.company_id in ('c0e20000-0000-4000-8000-0000000000e5', 'c0e20000-0000-4000-8000-0000000000e6')),
    (select string_agg(md5((to_jsonb(i) - 'updated_at')::text), '' order by i.id) from public.supplier_invoice i where i.company_id in ('c0e20000-0000-4000-8000-0000000000e5', 'c0e20000-0000-4000-8000-0000000000e6')))) $f$;
create temp table _a11f on commit drop as select pg_temp.foto() antes, null::text despues;

-- 2 · La venta, sin que ERP10 haya dicho sus tipos: para. -----------------------------------------------------------------------------
savepoint sin_tramos;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261229T2000_d5szpu_alt11_iva_varias_cuentas.sql
\set ON_ERROR_STOP 1
rollback to savepoint sin_tramos;
do $$ begin
  if (select antes from _a11f) <> pg_temp.foto() or exists (select 1 from public.conta_respaldo_d5szpu_iva_cuentas) then raise exception 'PRUEBA alt11 · 2: con una venta sin tramos ha tocado algo.'; end if;
  raise notice 'PRUEBA alt11 · 2: con una venta sin sus tipos, no toca nada. OK';
end $$;
insert into public.conta_erp10_cuadre_diferencia (account_id, company_id, clave, nivel, libro, ejercicio, trimestre, numero, campo, valor_erp10, diferencia, gravedad, vista_desde, vista_ultima, detalle)
values ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e5', 'emitida|sociedad|2026|D57|sin_libro', 1, 'emitida', 2026, 4, 7, 'sin_libro', '24591', -24591, 2, now(), now(),
        'En ERP10: 167,38 € al 21 % (35,15 €) · 41,71 € al 4 % (1,67 €)'),
       ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e5', 'emitida|sociedad|2026|D58|sin_libro', 1, 'emitida', 2026, 4, 8, 'sin_libro', '3960', -3960, 2, now(), now(),
        'En ERP10: 20,00 € al 21 % (4,20 €) · 10,00 € al 4 % (0,40 €) · 5,00 € al 0 % (0,00 €)'),
       ('c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e5', 'emitida|sociedad|2026|D514|distinta', 1, 'emitida', 2026, 4, 14, 'distinta',
        'base al 21 %: 293,39 € · IVA al 21 %: 61,61 € · base al 10 %: 261,66 € · IVA al 10 %: 26,17 €', -8778, 2, now(), now(), null);

-- 2b · Con el 303 o el 115 de ese trimestre ya presentado: para. ----------------------------------------------------------------------
create function pg_temp.presentar(p_c uuid, p_modelo text) returns void language sql as $f$
  insert into public.tax_return (account_id, company_id, form_code, fiscal_year, cadence, period, due_date, status, result_kind, amount, filed_at, filed_via, aeat_csv)
  values ('c0e20000-0000-4000-8000-0000000000e0', p_c, p_modelo, 2026, 'quarterly', '4T', '2027-01-20', 'filed', 'zero', 0, '2027-01-15 10:00+01', 'outside', 'PRUEBAALT11') $f$;
savepoint presentado;
select pg_temp.presentar('c0e20000-0000-4000-8000-0000000000e5', '303');
savepoint presentado_303;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261229T2000_d5szpu_alt11_iva_varias_cuentas.sql
\set ON_ERROR_STOP 1
rollback to savepoint presentado_303;
do $$ begin
  if (select antes from _a11f) <> pg_temp.foto() or exists (select 1 from public.conta_respaldo_d5szpu_iva_cuentas) then raise exception 'PRUEBA alt11 · 2b: con el 303 presentado ha tocado algo.'; end if;
end $$;
rollback to savepoint presentado;
select pg_temp.presentar('c0e20000-0000-4000-8000-0000000000e6', '115');
savepoint presentado_115;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261229T2000_d5szpu_alt11_iva_varias_cuentas.sql
\set ON_ERROR_STOP 1
rollback to savepoint presentado_115;
do $$ begin
  if (select antes from _a11f) <> pg_temp.foto() or exists (select 1 from public.conta_respaldo_d5szpu_iva_cuentas) then raise exception 'PRUEBA alt11 · 2b: con el 115 presentado ha tocado algo.'; end if;
  raise notice 'PRUEBA alt11 · 2b: con un periodo presentado, no toca nada. OK';
end $$;
rollback to savepoint presentado;

-- 2d · Un tipo que ERP10 da con cuota y el asiento no tiene: para. -------------------------------------------------------------------------
savepoint tipo_de_mas;
update public.conta_erp10_cuadre_diferencia set valor_erp10 = valor_erp10 || ' · base al 4 %: 50,00 € · IVA al 4 %: 2,00 €' where clave = 'emitida|sociedad|2026|D514|distinta' and account_id = 'c0e20000-0000-4000-8000-0000000000e0';
savepoint tipo_de_mas_ya;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261229T2000_d5szpu_alt11_iva_varias_cuentas.sql
\set ON_ERROR_STOP 1
rollback to savepoint tipo_de_mas_ya;
do $$ begin
  if (select valor_erp10 not like '%IVA al 4 %: 2,00 €' from public.conta_erp10_cuadre_diferencia where clave = 'emitida|sociedad|2026|D514|distinta' and account_id = 'c0e20000-0000-4000-8000-0000000000e0') is distinct from false
     or (select antes from _a11f) <> pg_temp.foto() or exists (select 1 from public.conta_respaldo_d5szpu_iva_cuentas) then raise exception 'PRUEBA alt11 · 2d: con un tipo sin su apunte ha tocado algo.'; end if;
  raise notice 'PRUEBA alt11 · 2d: con un tipo sin su apunte, para. OK';
end $$;
rollback to savepoint tipo_de_mas;

-- 2c · Aplicada y, después, otra sociedad con facturas así: para (con dos pasadas no se podría volver atrás). ------------------------------
savepoint otra;
update public.conta_alta_sociedad set estado = 'fallo' where codigo = '9912' and account_id = 'c0e20000-0000-4000-8000-0000000000e0';
\i supabase/migrations/20261229T2000_d5szpu_alt11_iva_varias_cuentas.sql
update public.conta_alta_sociedad set estado = 'dentro' where codigo = '9912' and account_id = 'c0e20000-0000-4000-8000-0000000000e0';
create temp table _a11g on commit drop as select pg_temp.foto() f;
savepoint otra_ya;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261229T2000_d5szpu_alt11_iva_varias_cuentas.sql
\set ON_ERROR_STOP 1
rollback to savepoint otra_ya;
do $$ begin
  if (select antes from _a11f) = pg_temp.foto() or (select f from _a11g) <> pg_temp.foto() or (select count(*) from public.supplier_invoice where company_id = 'c0e20000-0000-4000-8000-0000000000e6' and withholding_amount is not null) <> 1 then
    raise exception 'PRUEBA alt11 · 2c: la segunda pasada, con facturas nuevas, ha tocado algo.'; end if;
  raise notice 'PRUEBA alt11 · 2c: aplicada y con facturas nuevas, para. OK';
end $$;
rollback to savepoint otra;

-- 3 · Dos veces. ------------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261229T2000_d5szpu_alt11_iva_varias_cuentas.sql
update _a11f set despues = pg_temp.foto();
\i supabase/migrations/20261229T2000_d5szpu_alt11_iva_varias_cuentas.sql
do $$ declare v text; begin
  if (select despues = antes or despues <> pg_temp.foto() from _a11f) then raise exception 'PRUEBA alt11 · 3: no cambia nada, o la segunda vez vuelve a cambiar.'; end if;
  select string_agg(x.t, ' ' order by x.t) into v from (select j.external_series || '/' || j.external_number || ':' || string_agg(b.book || ' ' || trim_scale(b.tax_rate) || '=' || b.tax_base || '/' || b.tax_amount, ',' order by b.tax_rate desc nulls last) t
    from public.journal_entry j join public.vat_book_entry b on b.entry_id = j.id where j.company_id = 'c0e20000-0000-4000-8000-0000000000e5' and j.external_number::integer < 9 group by j.external_series, j.external_number) x;
  raise notice 'PRUEBA alt11 · 3: %', v;
  if v is distinct from '1/7:issued 21=167.38/35.15,issued 4=41.71/1.67 1/8:issued 21=20.00/4.20,issued 4=10.00/0.40,issued 0=5.00/0.00 2/1:received 7.5=20.00/1.50,received 2=10.00/0.20 2/2:received 21=10.00/2.10 2/3:received 21=20.00/4.20,received 10=10.00/1.00 2/4:received 21=-20.00/-4.20,received 10=-10.00/-1.00 2/5:received 10=0.50/0.05,received 4=1.25/0.05' then
    raise exception 'PRUEBA alt11 · 3: el libro no queda bien.'; end if;
  if (select count(*) from public.journal_line l join public.journal_entry j on j.id = l.entry_id where j.company_id = 'c0e20000-0000-4000-8000-0000000000e5' and j.external_series = '2' and j.external_number = '6'
       and l.vat_book is null and l.tax_rate_id is null) <> 4 then raise exception 'PRUEBA alt11 · 3: la compra con un tipo que Sumied no tiene no se queda como estaba.'; end if;
  -- La «distinta»: el 10 % que ERP10 suma, repartido entre sus dos apuntes, y la base entera.
  select string_agg(trim_scale(v2.tax_rate) || '=' || v2.tax_base || '/' || v2.tax_amount, ' ' order by v2.tax_amount desc) into v
    from public.vat_book_entry v2 join public.journal_entry j on j.id = v2.entry_id where j.company_id = 'c0e20000-0000-4000-8000-0000000000e5' and j.external_number = '14' and v2.book = 'issued';
  raise notice 'PRUEBA alt11 · 3: distinta %', v;
  if v is distinct from '21=293.39/61.61 10=224.87/22.49 10=36.79/3.68' then raise exception 'PRUEBA alt11 · 3: la venta que ERP10 da sumada por tipo no queda bien.'; end if;
  select string_agg(concat_ws('/', j.external_number, i.withholding_amount, i.withholding_base, l.withholding_base, w.rate, l.withholding_model = w.filed_in, i.withholding_rate_id = l.withholding_rate_id), ' ' order by j.external_number::integer) into v
    from public.journal_entry j join public.supplier_invoice i on i.journal_entry_id = j.id join public.journal_line l on l.entry_id = j.id join public.company_account y on y.id = l.company_account_id and y.code = '47510019' left join public.withholding_rate w on w.id = l.withholding_rate_id
   where j.company_id = 'c0e20000-0000-4000-8000-0000000000e5';
  raise notice 'PRUEBA alt11 · 3: retenciones %', v;
  if v is distinct from '9/313.50/1650.00/1650.00/19.00/t/t 10/313.50/1650.00/1650.00/19.00/t/t 11 12 13' then raise exception 'PRUEBA alt11 · 3: la retención no queda bien.'; end if;
  if (select count(*) from public.supplier_invoice where company_id = 'c0e20000-0000-4000-8000-0000000000e6' and withholding_amount = 85.50 and withholding_base = 450) <> 2
     or public._conta_cadena_rota('c0e20000-0000-4000-8000-0000000000e6') <> 0 then raise exception 'PRUEBA alt11 · 3: la sociedad que solo tiene alquileres no queda bien.'; end if;
  if exists (select 1 from public.vat_book_entry where company_id = 'c0e20000-0000-4000-8000-0000000000e5' and book = 'received' and deductible_amount is distinct from tax_amount) then raise exception 'PRUEBA alt11 · 3: una compra no deduce su cuota.'; end if;
  if exists (select 1 from pg_trigger where tgname in ('trg_journal_line_inalterable', 'trg_journal_entry_inalterable') and tgenabled <> 'O') then raise exception 'PRUEBA alt11 · 3: un candado se ha quedado abierto.'; end if;
  raise notice 'PRUEBA alt11 · 3: compras y ventas, en el libro. OK';
end $$;

-- 4 · La vuelta atrás. Con una retención cambiada después, para; sin eso, con los candados puestos otra vez al final. ------------------------
savepoint cambiada;
update public.supplier_invoice set withholding_base = 400, withholding_amount = 76 where company_id = 'c0e20000-0000-4000-8000-0000000000e6' and journal_entry_id = (select id from public.journal_entry where company_id = 'c0e20000-0000-4000-8000-0000000000e6' and external_number = '2');
savepoint cambiada_ya;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261229T2000_d5szpu_alt11_iva_varias_cuentas.down.sql
\set ON_ERROR_STOP 1
rollback to savepoint cambiada_ya;
do $$ begin
  if to_regclass('public.conta_respaldo_d5szpu_iva_cuentas') is null then raise exception 'PRUEBA alt11 · 4: ha vuelto atrás con una retención cambiada.'; end if;
  raise notice 'PRUEBA alt11 · 4: con una retención cambiada después, la vuelta atrás para. OK';
end $$;
rollback to savepoint cambiada;
\i supabase/vuelta-atras/20261229T2000_d5szpu_alt11_iva_varias_cuentas.down.sql
do $$ begin
  if (select antes from _a11f) <> pg_temp.foto() or to_regclass('public.conta_respaldo_d5szpu_iva_cuentas') is not null then raise exception 'PRUEBA alt11 · 4: la vuelta atrás no lo deja como estaba.'; end if;
  if exists (select 1 from pg_trigger where tgname in ('trg_journal_line_inalterable', 'trg_journal_entry_inalterable') and tgenabled <> 'O') then raise exception 'PRUEBA alt11 · 4: un candado se ha quedado abierto.'; end if;
  raise notice 'PRUEBA alt11 · 4: la vuelta atrás lo deja todo como estaba. OK';
end $$;

rollback;

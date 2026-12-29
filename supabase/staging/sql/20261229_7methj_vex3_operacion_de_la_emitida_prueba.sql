-- supabase/staging/sql/20261229_7methj_vex3_operacion_de_la_emitida_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261229T1000 (la venta sin I.V.A. traída de ERP10 va al libro con su operación) y de su vuelta atrás, con \i dentro de la transacción y ROLLBACK:
-- staging no cambia. Todo INVENTADO (T11). Los caminos:
--   1. El alta (cargar, seguir y dar por bueno): una de inversión del sujeto pasivo, a la [122]; una intracomunitaria, a la [59]; una sin operación, exenta y sin casilla, como antes;
--      y una con I.V.A. al 21 % y una parte sin él.
--   2. Lo nuevo de cada día, por el mismo camino.
--   3. Una operación que no se conoce no entra, y nadie de fuera puede llamar a la función.
--   4. La vuelta atrás deja las cuatro funciones como estaban.
--
-- sin usuario: _conta_traer_operacion solo la llaman las funciones de la traída (revocada a authenticated: se comprueba en el 3).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA VEX3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create function pg_temp.huellas() returns text language sql as $f$
  select string_agg(md5(pg_get_functiondef(p.oid)), ',' order by p.proname) from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('_conta_traer_seguir', 'conta_traer_dar_por_bueno', '_conta_traer_lo_nuevo', 'conta_vat_book_desde_asiento') $f$;
-- Desde cómo estaba antes, si esta base ya la tiene.
do $$ begin if exists (select 1 from public.funcion_respaldo where migracion = '20261229T1000') then
  perform public._restaurar_funcion(firma, migracion) from (select firma, migracion from public.funcion_respaldo where migracion = '20261229T1000') x; end if; end $$;
create temp table _vex_h on commit drop as select pg_temp.huellas() h;

\i supabase/migrations/20261229T1000_7methj_vex3_operacion_de_la_emitida.sql
\i supabase/migrations/20261229T1000_7methj_vex3_operacion_de_la_emitida.sql

create function pg_temp.ap(p_cuenta text, p_debe int, p_haber int, p_iva text default null) returns jsonb language sql as $f$
  select jsonb_build_object('concepto', 'x', 'cuenta', p_cuenta, 'nombre', 'INVENTADA', 'debe', p_debe, 'haber', p_haber) || case when p_iva is null then '{}'::jsonb else jsonb_build_object('iva', p_iva::jsonb) end $f$;
create function pg_temp.asiento(p_doc text, p_fecha text, p_apuntes jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('clave', '1.' || p_doc, 'serie', '1', 'documento', p_doc, 'fecha', p_fecha, 'concepto', 'Inventado VEX3 ' || p_doc, 'apuntesLeidos', jsonb_array_length(p_apuntes), 'apuntes', p_apuntes) $f$;
create function pg_temp.exenta(p_doc text, p_fecha text, p_base int) returns jsonb language sql as $f$
  select pg_temp.asiento(p_doc, p_fecha, jsonb_build_array(pg_temp.ap('70000000', 0, p_base, jsonb_build_object('tipo', 0, 'base', p_base, 'libro', 'issued', 'exento', true)::text), pg_temp.ap('43000001', p_base, 0))) $f$;
create function pg_temp.factura(p_doc text, p_fecha text, p_base int, p_cuota int, p_op text) returns jsonb language sql as $f$
  select jsonb_build_object('libro', 'expedidas', 'numero', 'VX-' || p_doc, 'serie', 'VX', 'numeroSolo', p_doc, 'fecha', p_fecha, 'nif', 'A00000000', 'nombre', 'INVENTADO', 'tramos', '[]'::jsonb,
    'base', p_base, 'cuota', p_cuota, 'total', p_base + p_cuota, 'retencion', null, 'asiento', '1.' || p_doc || '|' || p_fecha, 'pendiente', 0) || case when p_op is null then '{}'::jsonb else jsonb_build_object('operacionIva', p_op) end $f$;
create function pg_temp.datos(p_asientos jsonb, p_facturas jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[8]'::jsonb, 'asientos', p_asientos, 'facturas', p_facturas,
    'cuentas', (select jsonb_agg(distinct jsonb_build_object('codigo', y->>'cuenta', 'nombre', 'INVENTADA')) from jsonb_array_elements(p_asientos) x, jsonb_array_elements(x->'apuntes') y),
    'terceros', jsonb_build_array(jsonb_build_object('clase', 'cliente', 'codigo', '43000001', 'nombre', 'CLIENTE INVENTADO VX', 'nombreComercial', '', 'nif', 'A00000000')),
    'aprendido', '[]'::jsonb, 'pendientesNoExactos', '[]'::jsonb, 'raros', '[]'::jsonb,
    'sumas', (select jsonb_agg(z) from (select y->>'cuenta' as cuenta, 'INVENTADA' as nombre, sum((y->>'debe')::int) as debe, sum((y->>'haber')::int) as haber from jsonb_array_elements(p_asientos) x, jsonb_array_elements(x->'apuntes') y group by 1) z),
    'inmovilizado', null, 'frases', '[]'::jsonb) $f$;
create function pg_temp.libro() returns text language sql as $f$
  select string_agg(concat_ws(':', v.number, v.tax_base, coalesce(v.qualification, v.exempt_cause), nullif(array_to_string((select k.cajas from public.conta_impuesto_303_cajas(v) k), '+'), '')), ' ' order by v.issue_date, j.external_number::int, v.tax_rate)
    from (select b.*, b as fila from public.vat_book_entry b) x join lateral (select (x.fila).*) v on true join public.journal_entry j on j.id = v.entry_id where v.company_id = '7e7a0000-0000-4000-8000-0000000000c1' $f$;

-- 1 · El alta. ------------------------------------------------------------------------------------------------------------------
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; c constant uuid := '7e7a0000-0000-4000-8000-0000000000c1'; r jsonb; v text;
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, setup_step, setup_completed_at) values (c, a, 'Prueba VEX3 inventada', 'B00000000', 'nif_es', 'company', 'hecho', now());
  insert into public.company_tax_profile (account_id, company_id, tax_territory, chart_kind, account_digits, tax_forms) values (a, c, 'peninsula_baleares', 'pymes', 8, array['303']);
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (a, c, '2026', '2026-01-01', '2026-12-31');
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  r := public.conta_traer_cargar(c, '2026', pg_temp.datos(jsonb_build_array(
      pg_temp.exenta('1', '2026-10-01', 10000), pg_temp.exenta('2', '2026-10-02', 20000), pg_temp.exenta('3', '2026-10-03', 30000),
      pg_temp.asiento('4', '2026-10-04', jsonb_build_array(pg_temp.ap('70000000', 0, 1000), pg_temp.ap('70000000', 0, 5000, '{"tipo":0,"base":5000,"libro":"issued","exento":true}'),
        pg_temp.ap('47700021', 0, 210, '{"tipo":21,"base":1000,"libro":"issued"}'), pg_temp.ap('43000001', 6210, 0)))),
    jsonb_build_array(pg_temp.factura('1', '2026-10-01', 10000, 0, 'S2'), pg_temp.factura('2', '2026-10-02', 20000, 0, 'E5'), pg_temp.factura('3', '2026-10-03', 30000, 0, null), pg_temp.factura('4', '2026-10-04', 6000, 210, 'S2'))), 'Prueba VEX3');
  while coalesce((r->>'acabado')::boolean, true) is false loop r := public.conta_traer_seguir((r->>'carga')::uuid); end loop;
  update public.import_run set detail = detail || '{"sumas_de": "lectura_completa"}' where id = (r->>'carga')::uuid;
  perform public.conta_traer_dar_por_bueno((r->>'carga')::uuid, 'Prueba VEX3');
  v := pg_temp.libro();
  if v is distinct from '1:100.00:S2:122 2:200.00:E5:59 3:300.00:E1 4:50.00:S2:122 4:10.00:S1:07+09' then raise exception 'PRUEBA VEX3 · 1: el libro no queda bien: %', v; end if;
  if (select string_agg(i.number_text || '=' || coalesce(o.calificacion, o.exenta) || '/' || o.clave_regimen, ' ' order by i.number_text) from public.verifactu_operacion o join public.customer_invoice i on i.id = o.invoice_id where o.company_id = c)
     is distinct from 'VX-1=S2/01 VX-2=E5/01 VX-4=S2/01' then raise exception 'PRUEBA VEX3 · 1: las operaciones no quedan guardadas.'; end if;
  raise notice 'PRUEBA VEX3 · 1 · el alta: %. OK', v;

  -- 2 · Lo nuevo. ----------------------------------------------------------------------------------------------------------------
  insert into public.bank_settings (company_id, account_id, cutover_date) values (c, a, '2026-10-05') on conflict (company_id) do update set cutover_date = excluded.cutover_date;
  perform public._conta_traer_lo_nuevo(c, '2026-10-05', '2026-10-07', pg_temp.datos(jsonb_build_array(pg_temp.exenta('5', '2026-10-05', 40000), pg_temp.exenta('6', '2026-10-06', 50000), pg_temp.exenta('7', '2026-10-07', 60000)),
    jsonb_build_array(pg_temp.factura('5', '2026-10-05', 40000, 0, 'S2'), pg_temp.factura('6', '2026-10-06', 50000, 0, 'E5'), pg_temp.factura('7', '2026-10-07', 60000, 0, null))), 'Prueba VEX3', false);
  v := pg_temp.libro();
  if v not like '% 5:400.00:S2:122 6:500.00:E5:59 7:600.00:E1' then raise exception 'PRUEBA VEX3 · 2: el libro no queda bien: %', v; end if;
  if public._conta_cadena_rota(c) <> 0 then raise exception 'PRUEBA VEX3 · 2: la cadena no cuadra.'; end if;
  raise notice 'PRUEBA VEX3 · 2 · lo nuevo de cada día, igual. OK';

  -- 3 · Lo que no se conoce, y quién puede. ---------------------------------------------------------------------------------------
  begin
    perform public._conta_traer_operacion((select id from public.customer_invoice where company_id = c and number_text = 'VX-3'), 'E2');
    raise exception 'PRUEBA VEX3 · 3: ha guardado una operación que no se conoce.';
  exception when check_violation then null; end;
  if has_function_privilege('authenticated', 'public._conta_traer_operacion(uuid,text)', 'execute') or has_function_privilege('anon', 'public._conta_traer_operacion(uuid,text)', 'execute') then
    raise exception 'PRUEBA VEX3 · 3: la puede llamar cualquiera.'; end if;
  raise notice 'PRUEBA VEX3 · 3 · ni operaciones desconocidas ni gente de fuera. OK';
end $$;

-- 4 · La vuelta atrás. --------------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261229T1000_7methj_vex3_operacion_de_la_emitida.down.sql
do $$ begin
  if (select h from _vex_h) is distinct from pg_temp.huellas() or to_regprocedure('public._conta_traer_operacion(uuid,text)') is not null then raise exception 'PRUEBA VEX3 · 4: no quedan como estaban.'; end if;
  raise notice 'PRUEBA VEX3 · 4 · la vuelta atrás las deja como estaban. OK';
end $$;
rollback;

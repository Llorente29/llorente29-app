-- supabase/staging/sql/20261229_7methj_vex3_operacion_de_la_emitida_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261229T1000 (la venta sin I.V.A. traída de ERP10 va al libro con su operación) y de su vuelta atrás, con \i dentro de la transacción y ROLLBACK:
-- staging no cambia. Todo INVENTADO (T11). Los caminos:
--   1. El alta (cargar, seguir y dar por bueno): una de inversión del sujeto pasivo, a la [122]; una intracomunitaria, a la [59]; una sin operación, exenta y sin casilla, como antes;
--      y una con I.V.A. al 21 % y una parte sin él.
--   2. Lo nuevo de cada día, por el mismo camino.
--   3. Si el asiento entra y su factura no (dejada fuera, sin número o repetida), su venta no se queda en el libro como exenta: fuera, y el cuadre la enseña. Una sin operación, como antes.
--   4. El cuadre recibe la operación de cada emitida, y una cambiada en ERP10 se queda con la nueva.
--   5. Una operación que no se conoce no entra, y nadie de fuera puede llamar a la función.
--   6. La vuelta atrás deja las seis funciones como estaban.
--
-- sin usuario: _conta_traer_operacion solo la llaman las funciones de la traída (revocada a authenticated: se comprueba en el 5).

\set ON_ERROR_STOP 1
begin;
-- Producción tiene la autoliquidada (1400) y la emitida sin I.V.A. (SOC4); staging, no: sin ellas la venta sin I.V.A. no va al libro. Donde ya están no hacen nada, y se van con el ROLLBACK.
-- El taller de staging pasa antes la 1000: se quita, para ponerla encima de esas dos, como en producción.
select to_regprocedure('public._conta_traer_operacion(uuid,text)') is not null as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261229T1000_7methj_vex3_operacion_de_la_emitida.down.sql
\endif
\i supabase/migrations/20261223T1400_xnb8jd_traer_autoliquidadas.sql
\i supabase/migrations/20261226T1300_d5szpu_soc4_emitida_sin_iva_al_libro.sql
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA VEX3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create function pg_temp.huellas() returns text language sql as $f$
  select string_agg(md5(pg_get_functiondef(p.oid)), ',' order by p.proname) from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('_conta_traer_seguir', 'conta_traer_dar_por_bueno', '_conta_traer_lo_nuevo', 'conta_vat_book_desde_asiento', 'conta_erp10_cambio_igualar', 'conta_erp10_cuadre_sociedad_emitidas') $f$;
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
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; c constant uuid := '7e7a0000-0000-4000-8000-0000000000c1'; c2 constant uuid := '7e7a0000-0000-4000-8000-0000000000c2'; r jsonb; v text;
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

  -- 3 · El asiento sin su factura. --------------------------------------------------------------------------------------------------
  perform public._conta_traer_lo_nuevo(c, '2026-10-08', '2026-10-09', pg_temp.datos(jsonb_build_array(pg_temp.exenta('8', '2026-10-08', 70000), pg_temp.exenta('9', '2026-10-09', 80000)),
    jsonb_build_array(pg_temp.factura('8', '2026-10-08', 70000, 0, 'S2') || '{"numeroSolo": "5"}', pg_temp.factura('9', '2026-10-09', 80000, 0, null) || '{"numeroSolo": "5"}')), 'Prueba VEX3', false);
  v := pg_temp.libro();
  if v like '% 8:700.00:%' or v not like '% 9:800.00:E1' then raise exception 'PRUEBA VEX3 · 3: lo nuevo repetido no queda bien: %', v; end if;
  if (select count(*) from public.journal_entry where company_id = c and external_number in ('8', '9') and status = 'validado') <> 2 then raise exception 'PRUEBA VEX3 · 3: sus asientos no han entrado.'; end if;
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, setup_step, setup_completed_at) values (c2, a, 'Prueba VEX3 inventada 2', 'A00000000', 'nif_es', 'company', 'hecho', now());
  insert into public.company_tax_profile (account_id, company_id, tax_territory, chart_kind, account_digits, tax_forms) values (a, c2, 'peninsula_baleares', 'pymes', 8, array['303']);
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (a, c2, '2026', '2026-01-01', '2026-12-31');
  r := public.conta_traer_cargar(c2, '2026', pg_temp.datos(jsonb_build_array(pg_temp.exenta('1', '2026-10-01', 10000), pg_temp.exenta('2', '2026-10-02', 20000), pg_temp.exenta('3', '2026-10-03', 30000)),
    jsonb_build_array(pg_temp.factura('1', '2026-10-01', 10000, 0, 'S2'), pg_temp.factura('2', '2026-10-02', 20000, 0, 'S2'), pg_temp.factura('3', '2026-10-03', 30000, 0, 'S2') || '{"numeroSolo": "0"}')), 'Prueba VEX3');
  while coalesce((r->>'acabado')::boolean, true) is false loop r := public.conta_traer_seguir((r->>'carga')::uuid); end loop;
  update public.import_run set detail = detail || '{"sumas_de": "lectura_completa"}' where id = (r->>'carga')::uuid;
  perform public.conta_traer_dejar_fuera((r->>'carga')::uuid, array[(select (y->>'id')::uuid from public.import_run i, jsonb_array_elements(i.detail->'emitidas') y where i.id = (r->>'carga')::uuid and y->>'numero' = '2')], true);
  perform public.conta_traer_dar_por_bueno((r->>'carga')::uuid, 'Prueba VEX3');
  select string_agg(b.tax_base || ':' || coalesce(b.qualification, b.exempt_cause), ' ') into v from public.vat_book_entry b where b.company_id = c2;
  if v is distinct from '100.00:S2' or (select count(*) from public.journal_entry where company_id = c2 and status = 'validado') <> 3 then raise exception 'PRUEBA VEX3 · 3: el alta no queda bien: %', v; end if;
  if public._conta_cadena_rota(c) <> 0 or public._conta_cadena_rota(c2) <> 0 then raise exception 'PRUEBA VEX3 · 3: la cadena no cuadra.'; end if;
  raise notice 'PRUEBA VEX3 · 3 · un asiento sin su factura no va al libro en otra casilla. OK';

  -- 4 · El cuadre. ------------------------------------------------------------------------------------------------------------------
  select string_agg((x->>'documento') || '=' || (x->>'operacion'), ' ' order by (x->>'documento')::int) into v
    from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_emitidas(c, '2026-10-01', '2026-10-31')) x where x->>'facturaId' is not null;
  if v is distinct from '1=S2 2=E5 3=E1 4=S2 5=S2 6=E5 7=E1' then raise exception 'PRUEBA VEX3 · 4: el cuadre no recibe la operación: %', v; end if;
  raise notice 'PRUEBA VEX3 · 4 · el cuadre: %. OK', v;
  -- Una cambiada en ERP10: la 6 pasa de la U.E. a inversión, y la 7, de corriente a la U.E. La lista de sociedades con la traída encendida, solo aquí, es la de la prueba.
  create or replace function public._conta_erp10_cambios_vivas() returns setof public.conta_erp10_traida_sola language sql stable security definer set search_path to 'public' as
    $f$ select (jsonb_populate_record(null::public.conta_erp10_traida_sola, '{"company_id": "7e7a0000-0000-4000-8000-0000000000c1"}')).* $f$;
  insert into public.conta_erp10_cambio (company_id, account_id, clave, tipo, fecha, numero, huella, se_puede, primero_en)
    select c, a, '2026|1|' || n, 'cambiado', ('2026-10-0' || n)::date, '1/' || n, 'prueba', true, now() - interval '1 hour' from unnest(array['6', '7']) n;
  if public.conta_erp10_cambio_igualar(c, '2026|1|6', pg_temp.datos(jsonb_build_array(pg_temp.exenta('6', '2026-10-06', 51000)), jsonb_build_array(pg_temp.factura('6', '2026-10-06', 51000, 0, 'S2'))))->>'estado' is distinct from 'igualado'
     or public.conta_erp10_cambio_igualar(c, '2026|1|7', pg_temp.datos(jsonb_build_array(pg_temp.exenta('7', '2026-10-07', 61000)), jsonb_build_array(pg_temp.factura('7', '2026-10-07', 61000, 0, 'E5'))))->>'estado' is distinct from 'igualado' then
    raise exception 'PRUEBA VEX3 · 4: no se han igualado.'; end if;
  v := pg_temp.libro();
  if v not like '% 6:510.00:S2:122%' or v not like '% 7:610.00:E5:59%' then raise exception 'PRUEBA VEX3 · 4: igualadas, pero con otra operación: %', v; end if;
  if (select string_agg(coalesce(o.calificacion, o.exenta), ' ' order by i.issue_date) from public.customer_invoice i join public.verifactu_operacion o on o.invoice_id = i.id where i.company_id = c and i.issue_date in ('2026-10-06', '2026-10-07')) is distinct from 'S2 E5' then
    raise exception 'PRUEBA VEX3 · 4: la factura que se queda no lleva la operación nueva.'; end if;
  raise notice 'PRUEBA VEX3 · 4 · una cambiada en ERP10 se queda con su operación nueva. OK';

  -- 5 · Lo que no se conoce, y quién puede. ---------------------------------------------------------------------------------------
  begin
    perform public._conta_traer_operacion((select id from public.customer_invoice where company_id = c and number_text = 'VX-3'), 'E2');
    raise exception 'PRUEBA VEX3 · 5: ha guardado una operación que no se conoce.';
  exception when check_violation then null; end;
  if has_function_privilege('authenticated', 'public._conta_traer_operacion(uuid,text)', 'execute') or has_function_privilege('anon', 'public._conta_traer_operacion(uuid,text)', 'execute')
     or has_function_privilege('authenticated', 'public._conta_traer_sin_operacion(uuid,text)', 'execute') then
    raise exception 'PRUEBA VEX3 · 5: la puede llamar cualquiera.'; end if;
  raise notice 'PRUEBA VEX3 · 5 · ni operaciones desconocidas ni gente de fuera. OK';
end $$;

-- 6 · La vuelta atrás. --------------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261229T1000_7methj_vex3_operacion_de_la_emitida.down.sql
do $$ begin
  if (select h from _vex_h) is distinct from pg_temp.huellas() or to_regprocedure('public._conta_traer_operacion(uuid,text)') is not null or to_regprocedure('public._conta_traer_sin_operacion(uuid,text)') is not null then raise exception 'PRUEBA VEX3 · 6: no quedan como estaban.'; end if;
  raise notice 'PRUEBA VEX3 · 6 · la vuelta atrás las deja como estaban. OK';
end $$;
rollback;

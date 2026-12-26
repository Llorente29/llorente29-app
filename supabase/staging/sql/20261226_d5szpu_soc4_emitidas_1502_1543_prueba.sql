-- supabase/staging/sql/20261226_d5szpu_soc4_emitidas_1502_1543_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T1310 (las emitidas de la 1502 y la 1543 que el alta dejó a medias) y de su vuelta atrás, con \i dentro de la transacción y ROLLBACK:
-- staging no cambia. Son datos de producción: aquí se crean esas dos sociedades, INVENTADAS (T11), con sus asientos de venta como los dejó el alta. Lo que toca:
-- public.journal_entry, public.journal_line, public.vat_book_entry, public.customer_invoice, public.import_run y public.conta_alta_sociedad.
-- Los caminos:
--   1. Sin esas sociedades no hace nada.
--   2. Con ellas: las cuatro facturas, las doce al libro, dos líneas partidas, los saldos iguales y la cadena entera. Pasarla dos veces no cambia nada.
--   3. La vuelta atrás lo deja todo como estaba.
--
-- sin usuario: es una corrección de datos; no cambia ninguna función ni permiso.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA d5szpu: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 1 · Sin ellas. ---------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261226T1310_d5szpu_soc4_emitidas_1502_1543.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_d5szpu_emitidas) then raise exception 'PRUEBA d5szpu · 1: ha tocado algo sin esas sociedades.'; end if;
  raise notice 'PRUEBA d5szpu · 1: sin esas sociedades no hace nada. OK';
end $$;

-- Las dos sociedades, como las dejó el alta. ------------------------------------------------------------------------------------
create function pg_temp.ap(p_cuenta text, p_debe int, p_haber int, p_concepto text default 'x', p_iva text default null) returns jsonb language sql as $f$
  select jsonb_build_object('concepto', p_concepto, 'cuenta', p_cuenta, 'nombre', 'INVENTADA', 'debe', p_debe, 'haber', p_haber) || case when p_iva is null then '{}'::jsonb else jsonb_build_object('iva', p_iva::jsonb) end $f$;
create function pg_temp.asiento(p_serie text, p_doc text, p_fecha text, p_apuntes jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('clave', p_serie || '.' || p_doc, 'serie', p_serie, 'documento', p_doc, 'fecha', p_fecha, 'concepto', 'Inventado d5szpu ' || p_doc, 'apuntesLeidos', jsonb_array_length(p_apuntes), 'apuntes', p_apuntes) $f$;
create function pg_temp.factura(p_doc text, p_fecha text, p_nif text, p_base int, p_cuota int, p_total int) returns jsonb language sql as $f$
  select jsonb_build_object('libro', 'expedidas', 'numero', 'D5-' || p_doc, 'serie', 'D5', 'numeroSolo', p_doc, 'fecha', p_fecha, 'nif', p_nif, 'nombre', 'INVENTADO', 'tramos', '[]'::jsonb, 'base', p_base, 'cuota', p_cuota, 'total', p_total,
    'retencion', null, 'asiento', '1.' || p_doc || '|' || p_fecha, 'pendiente', 0) $f$;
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
                                  jsonb_build_object('clase', 'cliente', 'codigo', '43000002', 'nombre', 'OTRO INVENTADO D5', 'nombreComercial', '', 'nif', 'B00000000')),
    'aprendido', '[]'::jsonb, 'pendientesNoExactos', '[]'::jsonb, 'raros', '[]'::jsonb,
    'sumas', (select jsonb_agg(z) from (select y->>'cuenta' as cuenta, 'INVENTADA' as nombre, sum((y->>'debe')::int) as debe, sum((y->>'haber')::int) as haber from jsonb_array_elements(p_asientos) x, jsonb_array_elements(x->'apuntes') y group by 1) z), 'inmovilizado', null, 'frases', '[]'::jsonb), 'Prueba d5szpu');
  while coalesce((r->>'acabado')::boolean, true) is false loop r := public.conta_traer_seguir((r->>'carga')::uuid); end loop;
  update public.import_run set detail = detail || '{"sumas_de": "lectura_completa"}' where id = (r->>'carga')::uuid;   -- como el alta (conta_alta_sociedad_traer)
  perform public.conta_traer_dar_por_bueno((r->>'carga')::uuid, 'Prueba d5szpu');
  return (r->>'carga')::uuid;
end $f$;
create function pg_temp.toda(p_doc text, p_fecha text, p_cli text, p_base int, p_sup int, p_num text) returns jsonb language sql as $f$
  select pg_temp.asiento('1', p_doc, p_fecha, jsonb_build_array(pg_temp.ap('70500000', 0, p_base, p_num || '-VENTA'))
    || case when p_sup > 0 then jsonb_build_array(pg_temp.ap('55500001', 0, p_sup)) else '[]'::jsonb end || jsonb_build_array(pg_temp.ap(p_cli, p_base + p_sup, 0, p_num || '-VENTA'))) $f$;
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; u constant uuid := 'c0e20000-0000-4000-8000-0000000000e1'; v_carga uuid; k text := '{"tipo":0,"base":1,"libro":"issued"}';
begin
  v_carga := pg_temp.sociedad('8119e801-23b1-4962-aaf6-a802824024db', 'B00000000', jsonb_build_array(
    pg_temp.asiento('1', '1', '2026-09-30', jsonb_build_array(pg_temp.ap('70500000', 0, 499497), pg_temp.ap('47700021', 0, 1425, 'x', '{"tipo":21,"base":6786,"libro":"issued"}'), pg_temp.ap('47700021', 0, 0, 'x', k), pg_temp.ap('47700021', 0, 0, 'x', k),
      pg_temp.ap('47700021', 0, 0, 'x', k), pg_temp.ap('43000001', 500922, 0))),
    pg_temp.toda('2', '2026-10-01', '43000002', 2928, 0, '092026534236240A001'), pg_temp.toda('3', '2026-10-31', '43000001', 437565, 0, 'D5-3'), pg_temp.toda('4', '2026-10-31', '43000002', 4292, 0, '102026534236240A002'),
    pg_temp.toda('5', '2026-10-31', '43000002', 5550, 0, '102026534283940A001'),
    pg_temp.asiento('1', '6', '2026-11-30', jsonb_build_array(pg_temp.ap('70500000', 0, 475474), pg_temp.ap('47700021', 0, 420, 'x', '{"tipo":21,"base":2000,"libro":"issued"}'), pg_temp.ap('47700021', 0, 0, 'x', k), pg_temp.ap('47700021', 0, 0, 'x', k),
      pg_temp.ap('47700021', 0, 0, 'x', k), pg_temp.ap('47700021', 0, 0, 'x', k), pg_temp.ap('43000001', 475894, 0))),
    pg_temp.toda('7', '2026-11-30', '43000002', 2527, 0, '112026534236240A003'),
    pg_temp.asiento('3', '1', '2026-12-01', jsonb_build_array(pg_temp.ap('57200000', 2928, 0), pg_temp.ap('43000002', 0, 2928)))),
    jsonb_build_array(pg_temp.factura('1', '2026-09-30', 'A00000000', 499497, 1425, 500922), pg_temp.factura('3', '2026-10-31', 'A00000000', 437565, 0, 437565), pg_temp.factura('6', '2026-11-30', 'A00000000', 475474, 420, 475894)));
  perform pg_temp.sociedad('bea880fe-a39a-4368-be37-d5ef6b0ee43e', 'A00000000', jsonb_build_array(
    pg_temp.toda('3', '2026-10-05', '43000001', 55000, 0, 'D5-3'), pg_temp.toda('4', '2026-10-09', '43000001', 20000, 1094, 'D5-4'), pg_temp.toda('5', '2026-10-09', '43000001', 10000, 1094, 'D5-5'),
    pg_temp.toda('6', '2026-10-05', '43000001', 55000, 1096, 'D5-6'), pg_temp.toda('7', '2026-10-05', '43000001', 60000, 1094, 'D5-7')),
    jsonb_build_array(pg_temp.factura('3', '2026-10-05', 'A00000000', 55000, 0, 55000), pg_temp.factura('4', '2026-10-09', 'A00000000', 20000, 0, 21094), pg_temp.factura('5', '2026-10-09', 'A00000000', 10000, 0, 11094),
      pg_temp.factura('6', '2026-10-05', 'A00000000', 55000, 0, 56096), pg_temp.factura('7', '2026-10-05', 'A00000000', 60000, 0, 61094)));
  -- La carga con el id de la de verdad, y sus cuatro avisos.
  insert into public.import_run select (jsonb_populate_record(i, jsonb_build_object('id', 'dfd982e8-6c91-4d2f-bee7-8c9b9e939a54', 'detail', i.detail || '{"mirar": [1, 2, 3, 4]}', 'counts', i.counts || '{"facturas_emitidas": 2, "mirar": 4}'))).* from public.import_run i where i.id = v_carga;
  insert into public.conta_alta_sociedad (account_id, codigo, orden, estado, inicio, ejercicios, company_id, ok_por, ok_por_nombre, ok_texto, comprobacion)
  values (a, '1502', 1, 'dentro', '2026-10-01', array['2026'], '8119e801-23b1-4962-aaf6-a802824024db', u, 'Prueba', 'Prueba', '{"dentro": {"facturas": 20, "facturas_erp10": 24, "facturas_fuera": [{"n": 4, "motivo": "Es emitida y su número está repetido en ERP10."}]}}');
end $$;
set local session_replication_role = replica;
update public.customer_invoice set import_run_id = 'dfd982e8-6c91-4d2f-bee7-8c9b9e939a54' where company_id = '8119e801-23b1-4962-aaf6-a802824024db';
set local session_replication_role = origin;

create function pg_temp.foto() returns text language sql as $f$
  select md5(concat_ws('#',
    (select string_agg(md5((to_jsonb(l))::text), '' order by l.id) from public.journal_line l where l.company_id in ('8119e801-23b1-4962-aaf6-a802824024db', 'bea880fe-a39a-4368-be37-d5ef6b0ee43e')),
    (select string_agg(md5((to_jsonb(j) - 'updated_at')::text), '' order by j.id) from public.journal_entry j where j.company_id in ('8119e801-23b1-4962-aaf6-a802824024db', 'bea880fe-a39a-4368-be37-d5ef6b0ee43e')),
    (select string_agg(md5((to_jsonb(v))::text), '' order by v.id) from public.vat_book_entry v where v.company_id in ('8119e801-23b1-4962-aaf6-a802824024db', 'bea880fe-a39a-4368-be37-d5ef6b0ee43e')),
    (select string_agg(md5((to_jsonb(i) - 'updated_at')::text), '' order by i.id) from public.customer_invoice i where i.company_id in ('8119e801-23b1-4962-aaf6-a802824024db', 'bea880fe-a39a-4368-be37-d5ef6b0ee43e')),
    (select (counts->>'facturas_emitidas') || (detail->'mirar')::text from public.import_run where id = 'dfd982e8-6c91-4d2f-bee7-8c9b9e939a54'),
    (select comprobacion::text from public.conta_alta_sociedad where codigo = '1502' and company_id = '8119e801-23b1-4962-aaf6-a802824024db'))) $f$;
create temp table _d5f on commit drop as select pg_temp.foto() antes, null::text despues;

-- 2 · Dos veces. ------------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261226T1310_d5szpu_soc4_emitidas_1502_1543.sql
update _d5f set despues = pg_temp.foto();
\i supabase/migrations/20261226T1310_d5szpu_soc4_emitidas_1502_1543.sql
do $$ declare v text; begin
  if (select despues = antes or despues <> pg_temp.foto() from _d5f) then raise exception 'PRUEBA d5szpu · 2: no cambia nada, o la segunda vez vuelve a cambiar.'; end if;
  select string_agg(x.t, ' ' order by x.t) into v from (select j.external_number || ':' || string_agg(a.code || '=' || l.credit || '/' || coalesce(l.tax_base::text, '-'), ',' order by l.position) t
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
   where j.company_id = '8119e801-23b1-4962-aaf6-a802824024db' and j.external_series = '1' and j.external_number in ('1', '2', '6') group by j.external_number) x;
  if v is distinct from '1:70500000=67.86/-,47700021=14.25/67.86,70500000=4927.11/4927.11,43000001=0.00/- 2:70500000=29.28/29.28,43000002=0.00/- 6:70500000=20.00/-,47700021=4.20/20.00,70500000=4734.74/4734.74,43000001=0.00/-' then
    raise exception 'PRUEBA d5szpu · 2: los apuntes no quedan bien: %', v; end if;
  if exists (select 1 from pg_trigger where tgname in ('trg_journal_line_inalterable', 'trg_journal_entry_inalterable', 'trg_customer_invoice_inalterable') and tgenabled <> 'O') then raise exception 'PRUEBA d5szpu · 2: un candado se ha quedado abierto.'; end if;
  raise notice 'PRUEBA d5szpu · 2: %. OK', v;
end $$;

-- 3 · La vuelta atrás, con los candados puestos otra vez al final. -----------------------------------------------------------------------
\i supabase/vuelta-atras/20261226T1310_d5szpu_soc4_emitidas_1502_1543.down.sql
do $$ begin
  if (select antes from _d5f) <> pg_temp.foto() or to_regclass('public.conta_respaldo_d5szpu_emitidas') is not null then raise exception 'PRUEBA d5szpu · 3: la vuelta atrás no lo deja como estaba.'; end if;
  if exists (select 1 from pg_trigger where tgname in ('trg_journal_line_inalterable', 'trg_journal_entry_inalterable', 'trg_customer_invoice_inalterable') and tgenabled <> 'O') then raise exception 'PRUEBA d5szpu · 3: un candado se ha quedado abierto.'; end if;
  raise notice 'PRUEBA d5szpu · 3: la vuelta atrás lo deja todo como estaba. OK';
end $$;

rollback;

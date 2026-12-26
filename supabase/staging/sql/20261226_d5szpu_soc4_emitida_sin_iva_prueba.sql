-- supabase/staging/sql/20261226_d5szpu_soc4_emitida_sin_iva_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T1300 (una emitida sin I.V.A. traída de ERP10 va al libro de emitidas) y de su vuelta atrás, con \i dentro de la transacción y
-- ROLLBACK: staging no cambia. Datos INVENTADOS (T11), en la empresa del núcleo (semilla K02). Lo que cambia: public._conta_traer_tipo_iva.
-- Los caminos:
--   1. Se aplica dos veces y la segunda no cambia nada. El tipo: exento solo para una emitida que lo dice; una recibida o una emitida al 21 %, como antes.
--   2. Lo nuevo (la traída de cada noche): una sin I.V.A., otra con una parte al 21 % y otra sin él, y un abono. Las tres al libro, con su base y sin cuota; el 303 no
--      cambia más que por la parte al 21 %.
--   3. La vuelta atrás la deja como estaba.
--
-- sin usuario: _conta_traer_lo_nuevo la llama el servicio.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA d5szpu: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

-- 0 · Como en producción: staging puede no tener la 20261223T1400, que es la que la creó (allí solo pasó su prueba).
\i supabase/migrations/20261223T1400_xnb8jd_traer_autoliquidadas.sql

-- 1 · Dos veces, y el tipo. ------------------------------------------------------------------------------------------------------
create temp table _d5 on commit drop as
  select coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261226T1300_d5szpu_soc4_emitida_sin_iva_al_libro' and r.firma = 'public._conta_traer_tipo_iva(jsonb,jsonb,jsonb)'),
                  md5(pg_get_functiondef('public._conta_traer_tipo_iva(jsonb,jsonb,jsonb)'::regprocedure))) as antes, null::text as despues;
\i supabase/migrations/20261226T1300_d5szpu_soc4_emitida_sin_iva_al_libro.sql
update _d5 set despues = md5(pg_get_functiondef('public._conta_traer_tipo_iva(jsonb,jsonb,jsonb)'::regprocedure));
\i supabase/migrations/20261226T1300_d5szpu_soc4_emitida_sin_iva_al_libro.sql
create function pg_temp.tipo(p_iva text) returns text language sql as $f$
  select coalesce((select code from public.tax_rate where id = public._conta_traer_tipo_iva('{"apuntes":[]}', p_iva::jsonb, '{}')), 'sin tipo') $f$;
do $$ declare v text; begin
  if exists (select 1 from _d5 where despues = antes or despues <> md5(pg_get_functiondef('public._conta_traer_tipo_iva(jsonb,jsonb,jsonb)'::regprocedure))) then
    raise exception 'PRUEBA d5szpu · 1: no cambia, o la segunda vez vuelve a cambiar.';
  end if;
  v := concat_ws(' ', pg_temp.tipo('{"tipo":0,"base":100,"libro":"issued","exento":true}'), pg_temp.tipo('{"tipo":0,"base":100,"libro":"issued"}'), pg_temp.tipo('{"tipo":0,"base":100,"libro":"received","exento":true}'),
                      pg_temp.tipo('{"tipo":21,"base":100,"libro":"issued"}'), pg_temp.tipo('{"tipo":21,"base":100,"libro":"received"}'));
  if v <> 'exento sin tipo sin tipo iva_general iva_general' then raise exception 'PRUEBA d5szpu · 1: los tipos no son los suyos: %', v; end if;
  raise notice 'PRUEBA d5szpu · 1: se aplica dos veces y la segunda no cambia nada; los tipos: %. OK', v;
end $$;

-- 2 · Lo nuevo, como lo manda el programa (céntimos). ------------------------------------------------------------------------------
create function pg_temp.ap(p_cuenta text, p_debe int, p_haber int, p_iva text default null) returns jsonb language sql as $f$
  select jsonb_build_object('concepto', 'x', 'cuenta', p_cuenta, 'nombre', 'INVENTADA', 'debe', p_debe, 'haber', p_haber) || case when p_iva is null then '{}'::jsonb else jsonb_build_object('iva', p_iva::jsonb) end $f$;
create function pg_temp.venta(p_doc text, p_fecha text, p_base int, p_cuota int, p_apuntes jsonb) returns jsonb language sql as $f$
  select jsonb_build_object('a', jsonb_build_object('clave', '1.' || p_doc, 'serie', '1', 'documento', p_doc, 'fecha', p_fecha, 'concepto', 'Inventado d5szpu ' || p_doc, 'apuntesLeidos', jsonb_array_length(p_apuntes), 'apuntes', p_apuntes),
    'f', jsonb_build_object('libro', 'expedidas', 'numero', 'D5-' || p_doc, 'serie', 'D5', 'numeroSolo', p_doc, 'fecha', p_fecha, 'nif', 'A00000000', 'nombre', 'INVENTADO', 'tramos', '[]'::jsonb,
      'base', p_base, 'cuota', p_cuota, 'total', p_base + p_cuota, 'retencion', null, 'asiento', '1.' || p_doc || '|' || p_fecha, 'pendiente', 0)) $f$;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; r jsonb; v text; v_antes jsonb; v_despues jsonb; x jsonb;
begin
  delete from public.conta_erp10_libro_ingresos where company_id = emp;
  update public.bank_settings set cutover_date = null where company_id = emp;
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  perform public.conta_fijar_corte(emp, date '2026-10-31', 'erp10');
  v_antes := public.conta_impuesto_303_desde_libro(emp, 2026, '4T')->'casillas';
  select jsonb_agg(y) into x from (values
    (pg_temp.venta('9201', '2026-11-03', 10000, 0, jsonb_build_array(pg_temp.ap('43000921', 10000, 0), pg_temp.ap('70500000', 0, 10000, '{"tipo":0,"base":10000,"libro":"issued","exento":true}')))),
    (pg_temp.venta('9202', '2026-11-04', 11000, 420, jsonb_build_array(pg_temp.ap('43000921', 11420, 0), pg_temp.ap('70500000', 0, 2000), pg_temp.ap('70500000', 0, 9000, '{"tipo":0,"base":9000,"libro":"issued","exento":true}'),
      pg_temp.ap('47700000', 0, 420, '{"tipo":21,"base":2000,"libro":"issued"}')))),
    (pg_temp.venta('9203', '2026-11-05', -5000, 0, jsonb_build_array(pg_temp.ap('43000921', 0, 5000), pg_temp.ap('70500000', 5000, 0, '{"tipo":0,"base":-5000,"libro":"issued","exento":true}'))))) z(y);
  r := public._conta_traer_lo_nuevo(emp, '2026-11-01', '2026-11-30', jsonb_build_object('version', 1, 'programa', 'erp10', 'ficheros', '[]'::jsonb, 'largos', '[8]'::jsonb,
    'asientos', (select jsonb_agg(y->'a') from jsonb_array_elements(x) y), 'facturas', (select jsonb_agg(y->'f') from jsonb_array_elements(x) y),
    'cuentas', jsonb_build_array(jsonb_build_object('codigo', '43000921', 'nombre', 'CLIENTE INVENTADO D5'), jsonb_build_object('codigo', '70500000', 'nombre', 'Servicios'), jsonb_build_object('codigo', '47700000', 'nombre', 'IVA')),
    'terceros', jsonb_build_array(jsonb_build_object('clase', 'cliente', 'codigo', '43000921', 'nombre', 'CLIENTE INVENTADO D5', 'nombreComercial', '', 'nif', 'A00000000')),
    'aprendido', '[]'::jsonb, 'pendientesNoExactos', '[]'::jsonb, 'raros', '[]'::jsonb, 'sumas', '[]'::jsonb, 'inmovilizado', null, 'frases', '[]'::jsonb), 'Prueba d5szpu', true);
  select string_agg(concat_ws(':', j.external_number, v.exempt_cause, v.qualification, v.tax_rate, v.tax_base, v.tax_amount), ' ' order by j.external_number, v.tax_rate) into v
    from public.journal_entry j join public.vat_book_entry v on v.entry_id = j.id and v.book = 'issued' where j.company_id = emp and j.external_number in ('9201', '9202', '9203');
  if (r->>'asientos')::int <> 3 or (r->>'sin_tipo')::int <> 0 or v is distinct from '9201:E1:0.00:100.00:0.00 9202:E1:0.00:90.00:0.00 9202:S1:21.00:20.00:4.20 9203:E1:0.00:-50.00:0.00' then
    raise exception 'PRUEBA d5szpu · 2: no entran bien: % · %', v, r; end if;
  if (select count(*) from public.customer_invoice i join public.journal_entry j on j.id = i.entry_id where i.company_id = emp and j.external_number in ('9201', '9202', '9203')) <> 3 then raise exception 'PRUEBA d5szpu · 2: no están las tres facturas.'; end if;
  if public._conta_cadena_rota(emp) <> 0 then raise exception 'PRUEBA d5szpu · 2: la cadena de huellas no cuadra.'; end if;
  v_despues := public.conta_impuesto_303_desde_libro(emp, 2026, '4T')->'casillas';
  -- Todas las casillas que cambian.
  select string_agg(k || ':' || (coalesce((v_despues->>k)::numeric, 0) - coalesce((v_antes->>k)::numeric, 0)), ' ' order by k) into v
    from (select jsonb_object_keys(v_antes || v_despues) k) q where jsonb_typeof(v_despues->k) = 'number' and coalesce((v_despues->>k)::numeric, 0) <> coalesce((v_antes->>k)::numeric, 0);
  if v is distinct from '07:20.00 09:4.20' then raise exception 'PRUEBA d5szpu · 2: el 303 no sale bien: %', v; end if;
  raise notice 'PRUEBA d5szpu · 2: las tres al libro, con su base, y en el 303 solo la parte al 21 %%: %. OK', v;
end $$;

-- 3 · La vuelta atrás. -----------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261226T1300_d5szpu_soc4_emitida_sin_iva_al_libro.down.sql
do $$ begin
  if exists (select 1 from _d5 where antes <> md5(pg_get_functiondef('public._conta_traer_tipo_iva(jsonb,jsonb,jsonb)'::regprocedure))) then raise exception 'PRUEBA d5szpu · 3: la vuelta atrás no la deja como estaba.'; end if;
  raise notice 'PRUEBA d5szpu · 3: vuelta atrás: como estaba. OK';
end $$;

rollback;

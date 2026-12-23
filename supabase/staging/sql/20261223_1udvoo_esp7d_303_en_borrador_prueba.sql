-- supabase/staging/sql/20261223_1udvoo_esp7d_303_en_borrador_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T1500 (ESP7d), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- En la empresa del núcleo (semilla K02), con documentos de ERP10 INVENTADOS y el 303 del 4T calculado:
--   1. Una recibida que cambia en ERP10 se iguala, y el borrador queda con sus cifras nuevas y sin líneas sueltas.
--   2. Borrada en ERP10, se va también del borrador.
--   3. En otro modelo ya calculado, para y lo dice.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ESP7d: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
\i supabase/migrations/20261223T1500_1udvoo_esp7d_303_en_borrador.sql
\i supabase/migrations/20261223T1500_1udvoo_esp7d_303_en_borrador.sql

-- Un documento de ERP10 en la forma de la carga: emitida, recibida o cobro, de 100 + IVA por defecto.
create function pg_temp.doc(p_que text, p_doc text, p_fecha text, p_factura text default null, p_base int default 10000, p_serie text default '1') returns jsonb language sql as $f$
  with k as (select p_base as b, round(p_base * 0.21)::int as i, p_serie || '.' || p_doc as clave)
  select jsonb_build_object('version', 1,
    'asientos', jsonb_build_array(jsonb_build_object('clave', clave, 'serie', p_serie, 'documento', p_doc, 'fecha', p_fecha, 'concepto', 'Inventado ESP7d ' || p_doc, 'apuntes',
      case p_que when 'emitida' then jsonb_build_array(
          jsonb_build_object('cuenta', '43000905', 'concepto', 'x', 'debe', b + i, 'haber', 0), jsonb_build_object('cuenta', '70500000', 'concepto', 'x', 'debe', 0, 'haber', b),
          jsonb_build_object('cuenta', '47700000', 'concepto', 'x', 'debe', 0, 'haber', i, 'iva', jsonb_build_object('tipo', 21, 'base', b, 'libro', 'issued')))
        when 'recibida' then jsonb_build_array(
          jsonb_build_object('cuenta', '62900000', 'concepto', 'x', 'debe', b, 'haber', 0), jsonb_build_object('cuenta', '47200000', 'concepto', 'x', 'debe', i, 'haber', 0, 'iva', jsonb_build_object('tipo', 21, 'base', b, 'libro', 'received')),
          jsonb_build_object('cuenta', '41000905', 'concepto', 'x', 'debe', 0, 'haber', b + i))
        else jsonb_build_array(jsonb_build_object('cuenta', '57200000', 'concepto', 'x', 'debe', b, 'haber', 0), jsonb_build_object('cuenta', '43000905', 'concepto', 'x', 'debe', 0, 'haber', b)) end)),
    'facturas', case when p_que in ('emitida', 'recibida') then jsonb_build_array(jsonb_build_object('libro', case p_que when 'emitida' then 'expedidas' else 'recibidas' end,
        'numero', p_factura, 'serie', 'ESP7d', 'numeroSolo', p_doc, 'fecha', p_fecha, 'nif', case p_que when 'emitida' then null else 'B00000000' end,
        'nombre', case p_que when 'emitida' then 'CLIENTE INVENTADO ESP7d' else 'ACREEDOR INVENTADO ESP7d' end, 'tramos', jsonb_build_array(jsonb_build_object('base', b, 'tipo', 21, 'cuota', i)),
        'base', b, 'cuota', i, 'total', b + i, 'retencion', null, 'asiento', clave || '|' || p_fecha, 'pendiente', b + i)) else '[]'::jsonb end,
    'cuentas', jsonb_build_array(jsonb_build_object('codigo', '43000905', 'nombre', 'CLIENTE INVENTADO ESP7d'), jsonb_build_object('codigo', '41000905', 'nombre', 'ACREEDOR INVENTADO ESP7d'),
      jsonb_build_object('codigo', '70500000', 'nombre', 'Servicios'), jsonb_build_object('codigo', '47700000', 'nombre', 'IVA'), jsonb_build_object('codigo', '62900000', 'nombre', 'Otros'),
      jsonb_build_object('codigo', '47200000', 'nombre', 'IVA'), jsonb_build_object('codigo', '57200000', 'nombre', 'Bancos')),
    'terceros', jsonb_build_array(jsonb_build_object('clase', 'cliente', 'codigo', '43000905', 'nombre', 'CLIENTE INVENTADO ESP7d', 'nombreComercial', '', 'nif', null),
      jsonb_build_object('clase', 'proveedor', 'codigo', '41000905', 'nombre', 'ACREEDOR INVENTADO ESP7d', 'nombreComercial', '', 'nif', 'B00000000'))) from k $f$;
-- Lo mismo, como lo compara la base: las líneas y, si se pide, su factura.
create function pg_temp.leido(p_datos jsonb, p_con_factura boolean default false) returns jsonb language sql as $f$
  select jsonb_build_object('clave', left(a->>'fecha', 4) || '|' || (a->>'serie') || '|' || (a->>'documento'), 'fecha', a->>'fecha', 'numero', (a->>'serie') || '/' || (a->>'documento'),
      'lineas', (select jsonb_agg(jsonb_build_object('c', y->>'cuenta', 'd', (y->>'debe')::int, 'h', (y->>'haber')::int, 't', y->>'concepto')) from jsonb_array_elements(a->'apuntes') y))
    || case when p_con_factura then jsonb_build_object('factura', p_datos->'facturas'->0) else '{}' end
    from (select p_datos->'asientos'->0 as a) q $f$;
create function pg_temp.traer(p_datos jsonb) returns uuid language plpgsql as $f$
declare r jsonb;
begin
  r := public._conta_traer_lo_nuevo('c0e20000-0000-4000-8000-0000000000e2', date_trunc('month', (p_datos->'asientos'->0->>'fecha')::date)::date, '2026-12-31', p_datos, 'Prueba ESP7d', true);
  return (select id from public.journal_entry where import_run_id = (r->>'carga')::uuid);
end $f$;
-- Lo que hace la función con un documento cambiado (o que ya no está: p_datos null): comparar, esperar nueve minutos e igualar.
create function pg_temp.iguala(p_clave text, p_datos jsonb) returns jsonb language plpgsql as $f$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
begin
  perform public.conta_erp10_cambios_comparar(emp, null, null, case when p_datos is null then '[]' else jsonb_build_array(pg_temp.leido(p_datos, jsonb_array_length(p_datos->'facturas') > 0)) end, array[p_clave]);
  update public.conta_erp10_cambio set primero_en = now() - interval '9 minutes' where company_id = emp and clave = p_clave;
  if not (public.conta_erp10_cambios_pendientes(emp)->'igualar' @> jsonb_build_array(jsonb_build_object('clave', p_clave))) then
    return jsonb_build_object('estado', 'no_toca', 'motivo', (select motivo from public.conta_erp10_cambio where company_id = emp and clave = p_clave));
  end if;
  return public.conta_erp10_cambio_igualar(emp, p_clave, p_datos);
end $f$;

-- Un administrador dice que sí desde la pantalla.
create function pg_temp.si(p_clave text) returns text language plpgsql as $f$
declare r jsonb;
begin
  perform set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  perform set_config('role', 'authenticated', true);
  r := public.conta_erp10_cambio_decidir('c0e20000-0000-4000-8000-0000000000e2', p_clave, 'igualar', 'Prueba ESP7d');
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  -- Aquí todo pasa en el mismo instante: lo mirado antes no cuenta.
  update public.conta_erp10_cambio set mirado_en = null where company_id = 'c0e20000-0000-4000-8000-0000000000e2' and clave = p_clave;
  return r->>'texto';
end $f$;

do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0';
  adm constant text := '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}';
  v_y uuid; r jsonb; e1 uuid; e2 uuid; e3 uuid; e4 uuid; e5 uuid; v_fac uuid; v_num int; n int; ok1 boolean := false; v record; d jsonb;
begin
  perform set_config('request.jwt.claims', adm, true);
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-12-04' between starts_on and ends_on;
  delete from public.conta_erp10_libro_ingresos where company_id = emp;
  update public.bank_settings set cutover_date = null where company_id = emp;
  update public.conta_erp10_traida_sola set encendida = false where company_id <> emp;
  -- Los documentos de octubre entran antes de poner el día de inicio en noviembre, como los de la carga de QBO.
  perform public.conta_fijar_corte(emp, date '2026-09-30', 'erp10');
  e1 := pg_temp.traer(pg_temp.doc('recibida', '9310', '2026-10-05', 'R-ESP7d-1', 5000, '2'));
  e2 := pg_temp.traer(pg_temp.doc('emitida', '9311', '2026-10-06', 'ESP7d-9311', 10000));
  e3 := pg_temp.traer(jsonb_set(pg_temp.doc('cobro', '9312', '2026-10-07', null, 12100, '3'), '{asientos,0,apuntes,1,concepto}', '"ESP7d-9311 cobro"'));
  e4 := pg_temp.traer(pg_temp.doc('cobro', '9313', '2026-10-08', null, 700, '3'));
  e5 := pg_temp.traer(pg_temp.doc('cobro', '9314', '2026-10-09', null, 800, '3'));
  perform public._conta_traida_sola_casar(emp, e3);
  update public.bank_settings set cutover_date = null where company_id = emp;
  perform public.conta_fijar_corte(emp, date '2026-10-31', 'erp10');
  if public.conta_dia_de_inicio(emp) <> '2026-11-01' then raise exception 'PRUEBA ESP7d · 0: el día de inicio es %.', public.conta_dia_de_inicio(emp); end if;
  perform public.conta_erp10_traida_sola_poner(emp, true, 'Prueba ESP7d');
  perform public.conta_erp10_cambios_poner(emp, true, 'Prueba ESP7d');
  perform set_config('request.jwt.claims', '', true);

  d := pg_temp.doc('recibida', '9340', '2026-11-12', 'R-ESP7d-4', 5000, '2');
  e1 := pg_temp.traer(d);
  perform public.conta_impuesto_303_calcular(emp, 2026, '4T');
  select count(*) into n from public.tax_return_line t join public.journal_line l on l.id = t.journal_line_id where l.entry_id = e1;
  if n = 0 then raise exception 'PRUEBA ESP7d · 0: la recibida no está en el 303 en borrador.'; end if;

  -- 1 · Cambia de importe
  d := pg_temp.doc('recibida', '9340', '2026-11-12', 'R-ESP7d-4', 9000, '2');
  r := pg_temp.iguala('2026|2|9340', d);
  if r->>'estado' <> 'igualado' then raise exception 'PRUEBA ESP7d · 1: no se iguala: %', r; end if;
  if (select count(*) from public.tax_return_line t join public.journal_line l on l.id = t.journal_line_id where l.entry_id = e1) <> n
     or not exists (select 1 from public.tax_return_line t join public.journal_line l on l.id = t.journal_line_id where l.entry_id = e1 and (t.frozen->>'base')::numeric = 90 and (t.frozen->>'cuota')::numeric = 18.9) then
    raise exception 'PRUEBA ESP7d · 1: el borrador del 303 no lleva las cifras nuevas.';
  end if;
  raise notice 'PRUEBA ESP7d · 1: se iguala y el 303 en borrador se recalcula. OK';

  -- 3 · En otro modelo ya calculado
  insert into public.tax_return (account_id, company_id, form_code, fiscal_year, period, cadence, status, due_date) values (a, emp, '111', 2026, '4T', 'quarterly', 'draft', '2027-01-20') returning id into v_fac;
  insert into public.tax_return_line (account_id, company_id, tax_return_id, journal_line_id, boxes, frozen) select a, emp, v_fac, l.id, array['01'], '{}' from public.journal_line l where l.entry_id = e1 limit 1;
  r := pg_temp.iguala('2026|2|9340', pg_temp.doc('recibida', '9340', '2026-11-12', 'R-ESP7d-4', 7000, '2'));
  if r->>'estado' <> 'consultar' or r->>'motivo' not like 'Está en el 111 del 4T de 2026%' then raise exception 'PRUEBA ESP7d · 3: en otro modelo calculado no para, o no lo dice: %', r; end if;
  delete from public.tax_return where id = v_fac;
  raise notice 'PRUEBA ESP7d · 3: en otro modelo ya calculado, para y lo dice. OK';

  -- 2 · Borrada
  r := pg_temp.iguala('2026|2|9340', null);
  if r->>'estado' <> 'igualado' or exists (select 1 from public.journal_entry where id = e1) then raise exception 'PRUEBA ESP7d · 2: lo borrado no se va: %', r; end if;
  if exists (select 1 from public.tax_return_line t join public.tax_return q on q.id = t.tax_return_id where q.company_id = emp and t.journal_line_id is null and t.vat_book_entry_id is null and t.supplier_invoice_id is null) then raise exception 'PRUEBA ESP7d · 2: el borrador se queda con una línea suelta.'; end if;
  raise notice 'PRUEBA ESP7d · 2: lo borrado se va también del borrador. OK';
end $$;
\i supabase/vuelta-atras/20261223T1500_1udvoo_esp7d_303_en_borrador.down.sql
do $$ begin
  if strpos(pg_get_functiondef('public.conta_erp10_cambio_igualar(uuid, text, jsonb, text)'::regprocedure), 'conta_impuesto_303_calcular') > 0 then raise exception 'PRUEBA ESP7d · 4: la vuelta atrás no deja la de antes.'; end if;
  raise notice 'PRUEBA ESP7d · 4: la vuelta atrás. OK';
end $$;
rollback;

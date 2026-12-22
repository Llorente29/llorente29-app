-- supabase/staging/sql/20261223_1udvoo_esp7b_con_permiso_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T1300 (ESP7b), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- En la empresa del núcleo (semilla K02), con el día de inicio el 01/11/2026 y documentos de ERP10 INVENTADOS. Los caminos:
--   1. Lo de antes del día de inicio: sin un sí no se toca; con él, se iguala, con su copia. Lo dice un administrador, y la pantalla sabe en cuáles se puede.
--   2. Lo que ERP10 tiene de antes y Sumied no entra con ese sí, con su factura; y sin él, no.
--   3. Uno borrado en ERP10, con meses cerrados detrás: con el sí, se va y su serie queda seguida.
--   4. Lo enganchado en Sumied y lo que salió de Sumied, ni con el sí. Lo que ERP10 da mal, se consulta y el permiso no se queda puesto.
--   5. El cobro y su factura que cambian de cliente, en su orden: la factura sigue cobrada.
--   6. La 1310 no hace nada sin la empresa de QBO. Las vueltas atrás.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ESP7b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
\i supabase/migrations/20261223T1300_1udvoo_esp7b_con_permiso.sql
\i supabase/migrations/20261223T1300_1udvoo_esp7b_con_permiso.sql
\i supabase/migrations/20261223T1310_1udvoo_esp7b_qbo_catorce.sql

-- Un documento de ERP10 en la forma de la carga: emitida, recibida o cobro, de 100 + IVA por defecto.
create function pg_temp.doc(p_que text, p_doc text, p_fecha text, p_factura text default null, p_base int default 10000, p_serie text default '1') returns jsonb language sql as $f$
  with k as (select p_base as b, round(p_base * 0.21)::int as i, p_serie || '.' || p_doc as clave)
  select jsonb_build_object('version', 1,
    'asientos', jsonb_build_array(jsonb_build_object('clave', clave, 'serie', p_serie, 'documento', p_doc, 'fecha', p_fecha, 'concepto', 'Inventado ESP7b ' || p_doc, 'apuntes',
      case p_que when 'emitida' then jsonb_build_array(
          jsonb_build_object('cuenta', '43000905', 'concepto', 'x', 'debe', b + i, 'haber', 0), jsonb_build_object('cuenta', '70500000', 'concepto', 'x', 'debe', 0, 'haber', b),
          jsonb_build_object('cuenta', '47700000', 'concepto', 'x', 'debe', 0, 'haber', i, 'iva', jsonb_build_object('tipo', 21, 'base', b, 'libro', 'issued')))
        when 'recibida' then jsonb_build_array(
          jsonb_build_object('cuenta', '62900000', 'concepto', 'x', 'debe', b, 'haber', 0), jsonb_build_object('cuenta', '47200000', 'concepto', 'x', 'debe', i, 'haber', 0, 'iva', jsonb_build_object('tipo', 21, 'base', b, 'libro', 'received')),
          jsonb_build_object('cuenta', '41000905', 'concepto', 'x', 'debe', 0, 'haber', b + i))
        else jsonb_build_array(jsonb_build_object('cuenta', '57200000', 'concepto', 'x', 'debe', b, 'haber', 0), jsonb_build_object('cuenta', '43000905', 'concepto', 'x', 'debe', 0, 'haber', b)) end)),
    'facturas', case when p_que in ('emitida', 'recibida') then jsonb_build_array(jsonb_build_object('libro', case p_que when 'emitida' then 'expedidas' else 'recibidas' end,
        'numero', p_factura, 'serie', 'ESP7b', 'numeroSolo', p_doc, 'fecha', p_fecha, 'nif', case p_que when 'emitida' then null else 'B00000000' end,
        'nombre', case p_que when 'emitida' then 'CLIENTE INVENTADO ESP7b' else 'ACREEDOR INVENTADO ESP7b' end, 'tramos', jsonb_build_array(jsonb_build_object('base', b, 'tipo', 21, 'cuota', i)),
        'base', b, 'cuota', i, 'total', b + i, 'retencion', null, 'asiento', clave || '|' || p_fecha, 'pendiente', b + i)) else '[]'::jsonb end,
    'cuentas', jsonb_build_array(jsonb_build_object('codigo', '43000905', 'nombre', 'CLIENTE INVENTADO ESP7b'), jsonb_build_object('codigo', '41000905', 'nombre', 'ACREEDOR INVENTADO ESP7b'),
      jsonb_build_object('codigo', '70500000', 'nombre', 'Servicios'), jsonb_build_object('codigo', '47700000', 'nombre', 'IVA'), jsonb_build_object('codigo', '62900000', 'nombre', 'Otros'),
      jsonb_build_object('codigo', '47200000', 'nombre', 'IVA'), jsonb_build_object('codigo', '57200000', 'nombre', 'Bancos')),
    'terceros', jsonb_build_array(jsonb_build_object('clase', 'cliente', 'codigo', '43000905', 'nombre', 'CLIENTE INVENTADO ESP7b', 'nombreComercial', '', 'nif', null),
      jsonb_build_object('clase', 'proveedor', 'codigo', '41000905', 'nombre', 'ACREEDOR INVENTADO ESP7b', 'nombreComercial', '', 'nif', 'B00000000'))) from k $f$;
-- Lo mismo, como lo compara la base: las líneas y, si se pide, su factura.
create function pg_temp.leido(p_datos jsonb, p_con_factura boolean default false) returns jsonb language sql as $f$
  select jsonb_build_object('clave', left(a->>'fecha', 4) || '|' || (a->>'serie') || '|' || (a->>'documento'), 'fecha', a->>'fecha', 'numero', (a->>'serie') || '/' || (a->>'documento'),
      'lineas', (select jsonb_agg(jsonb_build_object('c', y->>'cuenta', 'd', (y->>'debe')::int, 'h', (y->>'haber')::int, 't', y->>'concepto')) from jsonb_array_elements(a->'apuntes') y))
    || case when p_con_factura then jsonb_build_object('factura', p_datos->'facturas'->0) else '{}' end
    from (select p_datos->'asientos'->0 as a) q $f$;
create function pg_temp.traer(p_datos jsonb) returns uuid language plpgsql as $f$
declare r jsonb;
begin
  r := public._conta_traer_lo_nuevo('c0e20000-0000-4000-8000-0000000000e2', date_trunc('month', (p_datos->'asientos'->0->>'fecha')::date)::date, '2026-12-31', p_datos, 'Prueba ESP7b', true);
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
  r := public.conta_erp10_cambio_decidir('c0e20000-0000-4000-8000-0000000000e2', p_clave, 'igualar', 'Prueba ESP7b');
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
  e1 := pg_temp.traer(pg_temp.doc('recibida', '9310', '2026-10-05', 'R-ESP7b-1', 5000, '2'));
  e2 := pg_temp.traer(pg_temp.doc('emitida', '9311', '2026-10-06', 'ESP7b-9311', 10000));
  e3 := pg_temp.traer(jsonb_set(pg_temp.doc('cobro', '9312', '2026-10-07', null, 12100, '3'), '{asientos,0,apuntes,1,concepto}', '"ESP7b-9311 cobro"'));
  e4 := pg_temp.traer(pg_temp.doc('cobro', '9313', '2026-10-08', null, 700, '3'));
  e5 := pg_temp.traer(pg_temp.doc('cobro', '9314', '2026-10-09', null, 800, '3'));
  perform public._conta_traida_sola_casar(emp, e3);
  update public.bank_settings set cutover_date = null where company_id = emp;
  perform public.conta_fijar_corte(emp, date '2026-10-31', 'erp10');
  if public.conta_dia_de_inicio(emp) <> '2026-11-01' then raise exception 'PRUEBA ESP7b · 0: el día de inicio es %.', public.conta_dia_de_inicio(emp); end if;
  perform public.conta_erp10_traida_sola_poner(emp, true, 'Prueba ESP7b');
  perform public.conta_erp10_cambios_poner(emp, true, 'Prueba ESP7b');
  perform set_config('request.jwt.claims', '', true);
  for v in select p.oid::regprocedure::text as f from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('_conta_erp10_cambio_enganche', '_conta_erp10_cambio_con_permiso', '_conta_erp10_cambio_iva_cerrado', '_conta_erp10_cambio_meter', 'conta_erp10_cambio_igualar', 'conta_erp10_cambios_pendientes') loop
    if has_function_privilege('authenticated', v.f, 'execute') or has_function_privilege('anon', v.f, 'execute') then raise exception 'PRUEBA ESP7b · 0: % se puede llamar con sesión.', v.f; end if;
  end loop;

  -- 1 · Antes del día de inicio
  d := pg_temp.doc('recibida', '9310', '2026-10-15', 'R-ESP7b-1B', 6000, '2');
  select id into v_fac from public.supplier_invoice where journal_entry_id = e1;
  r := pg_temp.iguala('2026|2|9310', d);
  if r->>'estado' <> 'no_toca' or r->>'motivo' not like '%antes de que Sumied%' then raise exception 'PRUEBA ESP7b · 1: sin un sí, se toca: %', r; end if;
  if public.conta_erp10_cambio_igualar(emp, '2026|2|9310', d)->>'estado' <> 'espera' then raise exception 'PRUEBA ESP7b · 1: sin un sí, se puede igualar.'; end if;
  perform set_config('request.jwt.claims', adm, true);
  if (public.conta_erp10_cambios_ver(emp)->'consultar'->0->>'con_permiso')::boolean is not true then raise exception 'PRUEBA ESP7b · 1: la pantalla no sabe que se puede decir que sí: %', public.conta_erp10_cambios_ver(emp); end if;
  perform pg_temp.si('2026|2|9310');
  -- Al volver a leer el mes entre medias, el sí no se pierde.
  perform public.conta_erp10_cambios_comparar(emp, '2026-10-15', '2026-10-15', jsonb_build_array(pg_temp.leido(d)));
  r := pg_temp.iguala('2026|2|9310', d);
  if r->>'estado' <> 'igualado' or not exists (select 1 from public.journal_entry j join public.supplier_invoice s on s.journal_entry_id = j.id where j.id = e1 and j.entry_date = '2026-10-15' and s.id = v_fac and s.invoice_number = 'R-ESP7b-1B' and s.grand_total = 72.60)
     or public._conta_cadena_rota(emp) <> 0 or (select antes->'asiento'->>'entry_date' from public.conta_erp10_cambio_hecho where clave = '2026|2|9310') <> '2026-10-05' then raise exception 'PRUEBA ESP7b · 1: con el sí no se iguala: %', r; end if;
  if coalesce(current_setting('folvy.erp10_con_permiso', true), '') <> '' then raise exception 'PRUEBA ESP7b · 1: el permiso se queda puesto.'; end if;
  begin perform public._conta_traer_lo_nuevo(emp, '2026-10-20', '2026-10-20', pg_temp.doc('cobro', '9399', '2026-10-20', null, 100, '3'), 'x', true); exception when sqlstate '23514' then ok1 := true; end;
  if not ok1 then raise exception 'PRUEBA ESP7b · 1: sin permiso entra algo de antes del día de inicio.'; end if;
  raise notice 'PRUEBA ESP7b · 1: lo de antes del día de inicio, solo con un sí, y con su copia. OK';

  -- 2 · Lo que Sumied no tiene
  d := pg_temp.doc('recibida', '9320', '2026-10-20', 'R-ESP7b-2', 3000, '2');
  r := pg_temp.iguala('2026|2|9320', d);
  if r->>'estado' <> 'no_toca' or exists (select 1 from public.journal_entry where company_id = emp and external_number = '9320') then raise exception 'PRUEBA ESP7b · 2: entra sin un sí: %', r; end if;
  perform pg_temp.si('2026|2|9320');
  r := pg_temp.iguala('2026|2|9320', d);
  if r->>'estado' <> 'igualado' or not exists (select 1 from public.journal_entry j join public.supplier_invoice s on s.journal_entry_id = j.id where j.company_id = emp and j.external_number = '9320' and j.entry_date = '2026-10-20' and j.status = 'validado' and s.grand_total = 36.30)
     or (select count(*) from public.vat_book_entry b join public.journal_entry j on j.id = b.entry_id where j.company_id = emp and j.external_number = '9320') <> 1 or public._conta_cadena_rota(emp) <> 0
     or not exists (select 1 from public.conta_erp10_cambio_hecho where clave = '2026|2|9320' and tipo = 'nuevo' and importe_antes is null and importe_despues = 36.30) then raise exception 'PRUEBA ESP7b · 2: con el sí no entra: %', r; end if;
  perform public.conta_erp10_cambios_comparar(emp, '2026-10-20', '2026-10-20', jsonb_build_array(pg_temp.leido(d)));
  if (select estado from public.conta_erp10_cambio where clave = '2026|2|9320') <> 'igualado' then raise exception 'PRUEBA ESP7b · 2: lo que ha entrado vuelve a salir distinto.'; end if;
  -- El mismo cobro, renumerado en ERP10: el viejo ya no está allí. Decir que sí solo al nuevo no lo mete dos veces.
  perform public.conta_erp10_cambios_comparar(emp, null, null, '[]', array['2026|3|9314']);
  d := pg_temp.doc('cobro', '9329', '2026-10-09', null, 800, '3');
  perform pg_temp.iguala('2026|3|9329', d);
  perform pg_temp.si('2026|3|9329');
  r := pg_temp.iguala('2026|3|9329', d);
  if r->>'estado' <> 'consultar' or r->>'motivo' not like '%cambiado el número%' then raise exception 'PRUEBA ESP7b · 2: el renumerado entra dos veces: %', r; end if;
  -- Y dos iguales que ERP10 sí tiene, entran los dos.
  perform public.conta_erp10_cambios_comparar(emp, null, null, jsonb_build_array(pg_temp.leido(pg_temp.doc('cobro', '9314', '2026-10-09', null, 800, '3'))), array['2026|3|9314']);
  perform pg_temp.si('2026|3|9329');
  r := pg_temp.iguala('2026|3|9329', d);
  if r->>'estado' <> 'igualado' then raise exception 'PRUEBA ESP7b · 2: dos iguales que ERP10 tiene no entran: %', r; end if;
  raise notice 'PRUEBA ESP7b · 2: lo que faltaba entra con un sí, con su factura y su IVA. OK';

  -- 3 · Borrado, con meses cerrados detrás
  insert into public.fiscal_period_lock (account_id, company_id, fiscal_year_id, month, kind) select a, emp, v_y, '2026-10-01', 'migrated' where not exists (select 1 from public.fiscal_period_lock where company_id = emp and month = '2026-10-01');
  perform public.conta_erp10_cambios_comparar(emp, null, null, '[]', array['2026|2|9310']);
  perform pg_temp.si('2026|2|9310');
  select max(number) into v_num from public.journal_entry where company_id = emp and fiscal_year_id = v_y and series = 8;
  r := pg_temp.iguala('2026|2|9310', null);
  if r->>'estado' <> 'igualado' or exists (select 1 from public.journal_entry where id = e1) or exists (select 1 from public.supplier_invoice where id = v_fac)
     or (select max(number) from public.journal_entry where company_id = emp and fiscal_year_id = v_y and series = 8) <> v_num - 1 or public._conta_cadena_rota(emp) <> 0 then raise exception 'PRUEBA ESP7b · 3: el borrado no se va: %', r; end if;
  -- Si su factura está suelta, no se va el asiento sin ella.
  update public.supplier_invoice set journal_entry_id = null where company_id = emp and invoice_number = 'R-ESP7b-2';
  perform public.conta_erp10_cambios_comparar(emp, null, null, '[]', array['2026|2|9320']);
  perform pg_temp.si('2026|2|9320');
  r := pg_temp.iguala('2026|2|9320', null);
  if r->>'estado' <> 'consultar' or r->>'motivo' not like '%se quedaría suelta%' then raise exception 'PRUEBA ESP7b · 3: deja una factura suelta: %', r; end if;
  update public.supplier_invoice s set journal_entry_id = j.id from public.journal_entry j where s.company_id = emp and s.invoice_number = 'R-ESP7b-2' and j.company_id = emp and j.external_number = '9320';
  raise notice 'PRUEBA ESP7b · 3: lo borrado en ERP10 se va con un sí, y la serie queda seguida. OK';

  -- 4 · Lo enganchado, lo de Sumied y lo que ERP10 da mal
  insert into public.conta_asiento_modificado (account_id, company_id, entry_id, numero, cabecera_antes, cabecera_despues, lineas_antes, lineas_despues, cadena_antes, quien) values (a, emp, e4, 1, '{}', '{}', '[]', '[]', '{}', 'Prueba ESP7b');
  r := pg_temp.iguala('2026|3|9313', pg_temp.doc('cobro', '9313', '2026-10-08', null, 900, '3'));
  ok1 := false;
  begin perform pg_temp.si('2026|3|9313'); exception when sqlstate '23514' then ok1 := true; perform set_config('role', 'none', true); perform set_config('request.jwt.claims', '', true); end;
  if not ok1 or (select sum(debit) from public.journal_line where entry_id = e4) <> 7 then raise exception 'PRUEBA ESP7b · 4: se puede decir que sí a lo que corrigió una persona.'; end if;
  d := jsonb_set(pg_temp.doc('cobro', '9321', '2026-10-21', null, 800, '3'), '{asientos,0,apuntes,0,debe}', '799');
  r := pg_temp.iguala('2026|3|9321', d);
  perform pg_temp.si('2026|3|9321');
  r := pg_temp.iguala('2026|3|9321', d);
  if r->>'estado' <> 'consultar' or r->>'motivo' not like '%no cuadra%' or coalesce(current_setting('folvy.erp10_con_permiso', true), '') <> '' or (select pedido_en from public.conta_erp10_cambio where clave = '2026|3|9321') is not null then
    raise exception 'PRUEBA ESP7b · 4: uno descuadrado entra, o el permiso se queda puesto: %', r; end if;
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason)
  values (a, emp, v_y, 3, '2026-11-24', 'Traspaso inventado de Sumied ESP7b', 'manual', 'propuesto', 'seguro', 'prueba') returning id into e1;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept)
  select a, emp, e1, x.p, c.id, x.d, x.h, 'x' from (values (1, '57200000', 33.00, 0), (2, '43000905', 0, 33.00)) x(p, k, d, h) join public.company_account c on c.company_id = emp and c.code = x.k;
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, intentos, erp10_ejercicio, erp10_serie, erp10_documento, cambiado_en) values (a, emp, e1, 'asiento', 'en_erp10', 1, '2026', '3', 9325, now() - interval '2 hours');
  perform pg_temp.iguala('2026|3|9325', pg_temp.doc('cobro', '9325', '2026-11-24', null, 3400, '3'));
  ok1 := false;
  begin perform pg_temp.si('2026|3|9325'); exception when sqlstate '23514' then ok1 := true; perform set_config('role', 'none', true); perform set_config('request.jwt.claims', '', true); end;
  if not ok1 then raise exception 'PRUEBA ESP7b · 4: se puede decir que sí a lo que salió de Sumied.'; end if;
  raise notice 'PRUEBA ESP7b · 4: lo enganchado, lo de Sumied y lo que ERP10 da mal, ni con un sí. OK';

  -- 5 · El cobro y su factura, a otro cliente
  if (select import_pending from public.customer_invoice where entry_id = e2) <> 0 then raise exception 'PRUEBA ESP7b · 5: la emitida no estaba cobrada.'; end if;
  d := jsonb_set(replace(pg_temp.doc('cobro', '9312', '2026-10-07', null, 12100, '3')::text, '43000905', '43000906')::jsonb, '{asientos,0,apuntes,1,concepto}', '"ESP7b-9311 cobro"');
  perform pg_temp.iguala('2026|3|9312', d);
  perform pg_temp.iguala('2026|1|9311', replace(replace(pg_temp.doc('emitida', '9311', '2026-10-06', 'ESP7b-9311', 10000)::text, '43000905', '43000906'), 'CLIENTE INVENTADO', 'OTRO INVENTADO')::jsonb);
  perform pg_temp.si('2026|3|9312'); perform pg_temp.si('2026|1|9311');
  update public.conta_erp10_cambio set pedido_en = now() - interval '1 minute' where clave = '2026|3|9312';
  if public.conta_erp10_cambios_pendientes(emp)->'igualar'->0->>'clave' <> '2026|3|9312' then raise exception 'PRUEBA ESP7b · 5: no va primero lo que se pidió antes: %', public.conta_erp10_cambios_pendientes(emp); end if;
  r := public.conta_erp10_cambio_igualar(emp, '2026|3|9312', replace(d::text, 'CLIENTE INVENTADO', 'OTRO INVENTADO')::jsonb);
  if r->>'estado' <> 'igualado' then raise exception 'PRUEBA ESP7b · 5: el cobro no se iguala: %', r; end if;
  r := public.conta_erp10_cambio_igualar(emp, '2026|1|9311', replace(replace(pg_temp.doc('emitida', '9311', '2026-10-06', 'ESP7b-9311', 10000)::text, '43000905', '43000906'), 'CLIENTE INVENTADO', 'OTRO INVENTADO')::jsonb);
  if r->>'estado' <> 'igualado' or (select import_pending from public.customer_invoice where entry_id = e2) <> 0 or public._conta_cadena_rota(emp) <> 0
     or (select count(*) from public.journal_line l join public.company_account c on c.id = l.company_account_id where l.entry_id in (e2, e3) and c.code = '43000906') <> 2 then
    raise exception 'PRUEBA ESP7b · 5: la factura pierde su cobro al cambiar de cliente: % %', r, (select import_pending from public.customer_invoice where entry_id = e2); end if;
  if exists (select 1 from pg_trigger where tgname in ('trg_journal_entry_inalterable', 'trg_journal_line_inalterable', 'trg_customer_invoice_inalterable') and tgenabled <> 'O') then raise exception 'PRUEBA ESP7b · 5: un candado se queda quitado.'; end if;
  -- Un sí dado con el mes abierto no vale cuando ya está cerrado: se vuelve a preguntar.
  e1 := pg_temp.traer(pg_temp.doc('recibida', '9330', '2026-11-12', 'R-ESP7b-3', 5000, '2'));
  d := pg_temp.doc('recibida', '9330', '2026-11-12', 'R-ESP7b-3', 9000, '2');
  perform public.conta_erp10_cambios_comparar(emp, null, null, jsonb_build_array(pg_temp.leido(d)), array['2026|2|9330']);
  update public.conta_erp10_cambio set estado = 'consultar', frenado = true, pedido_en = now(), pedido_por = 'x', primero_en = now() - interval '9 minutes' where clave = '2026|2|9330';
  insert into public.fiscal_period_lock (account_id, company_id, fiscal_year_id, month, kind) values (a, emp, v_y, '2026-11-01', 'manual');
  perform public.conta_erp10_cambios_comparar(emp, null, null, jsonb_build_array(pg_temp.leido(d)), array['2026|2|9330']);
  r := public.conta_erp10_cambio_igualar(emp, '2026|2|9330', d);
  ok1 := public.conta_erp10_cambios_pendientes(emp)->'igualar' @> '[{"clave":"2026|2|9330"}]';
  if r->>'estado' <> 'espera' or ok1
     or (select pedido_en from public.conta_erp10_cambio where clave = '2026|2|9330') is not null then raise exception 'PRUEBA ESP7b · 5: un sí con el mes abierto vale con el mes cerrado.'; end if;
  if public._conta_erp10_cambio_por_que(emp, e1, false, false, '2026-11-12', '2026-11-12') not like '%cerrado%' then raise exception 'PRUEBA ESP7b · 5: no dice que el mes está cerrado.'; end if;
  delete from public.fiscal_period_lock where company_id = emp and month = '2026-11-01';
  if public._conta_erp10_cambio_por_que(emp, e1, false, false, '2026-11-12', '2026-11-12') is not null then raise exception 'PRUEBA ESP7b · 5: con el mes abierto pregunta.'; end if;
  if public._conta_erp10_cambio_iva_cerrado(emp, e1, '2026-11-12', null, d) is not null then raise exception 'PRUEBA ESP7b · 5: dice presentado lo que no lo está.'; end if;
  -- Con el 303 presentado en Sumied, lo que lleva IVA no se toca ni con un sí.
  alter table public.tax_return drop constraint if exists tax_return_check5, drop constraint if exists tax_return_check6;
  insert into public.tax_return (account_id, company_id, form_code, fiscal_year, period, cadence, status, filed_at, due_date) values (a, emp, '303', 2026, '4T', 'quarterly', 'filed', now(), '2027-01-30');
  perform public.conta_erp10_cambios_comparar(emp, null, null, jsonb_build_array(pg_temp.leido(d)), array['2026|2|9330']);
  ok1 := false;
  begin perform pg_temp.si('2026|2|9330'); exception when sqlstate '23514' then ok1 := true; perform set_config('role', 'none', true); perform set_config('request.jwt.claims', '', true); end;
  if not ok1 then raise exception 'PRUEBA ESP7b · 5: se puede decir que sí a cambiar un IVA presentado.'; end if;
  -- Un cobro que en ERP10 pasa a ser factura: hasta leerlo no se sabe, y entonces se para.
  d := pg_temp.doc('recibida', '9313', '2026-10-08', 'R-ESP7b-4', 700, '3');
  delete from public.conta_asiento_modificado where entry_id = e4;
  perform pg_temp.iguala('2026|3|9313', d);
  perform pg_temp.si('2026|3|9313');
  r := pg_temp.iguala('2026|3|9313', d);
  if r->>'estado' <> 'consultar' or r->>'motivo' not like '%ya está presentado%' or exists (select 1 from public.vat_book_entry where entry_id = e4) then raise exception 'PRUEBA ESP7b · 5: mete IVA en un trimestre presentado: %', r; end if;
  raise notice 'PRUEBA ESP7b · 5: el cobro y su factura cambian de cliente, y sigue cobrada. OK';
end $$;

\i supabase/vuelta-atras/20261223T1310_1udvoo_esp7b_qbo_catorce.down.sql
\i supabase/vuelta-atras/20261223T1300_1udvoo_esp7b_con_permiso.down.sql
do $$ declare ok1 boolean := false; begin
  perform pg_temp.iguala('2026|3|9314', pg_temp.doc('cobro', '9314', '2026-10-09', null, 900, '3'));
  begin perform pg_temp.si('2026|3|9314'); exception when sqlstate '23514' then ok1 := true; end;
  if not ok1 then raise exception 'PRUEBA ESP7b · 6: tras la vuelta atrás se puede decir que sí.'; end if;
  raise notice 'PRUEBA ESP7b · 6: la vuelta atrás quita el sí. OK';
end $$;
rollback;

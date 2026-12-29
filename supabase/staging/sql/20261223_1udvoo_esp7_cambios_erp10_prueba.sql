-- supabase/staging/sql/20261223_1udvoo_esp7_cambios_erp10_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T0030 (ESP7), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- En la empresa del núcleo (semilla K02), con el día de inicio el 01/11/2026 y documentos de ERP10 INVENTADOS. Los caminos:
--   1. Quién: lo de dentro no se llama con sesión; decidir, solo un administrador.
--   2. Si no ha cambiado nada, no se apunta nada.
--   3. Una recibida corregida en ERP10 (importe, número y fecha): el mismo asiento, el mismo número y la misma ficha de factura, con lo de ERP10; y su IVA.
--   4. Un cobro con otro cliente o importe: lo que bajó de su factura vuelve a estar pendiente. Una emitida con lo ya cobrado lo conserva.
--   5. Un asiento borrado en ERP10: se va con su factura, su serie queda seguida y la cadena, entera. Antes hay que buscarlo suelto.
--   6. Lo que no se toca: 2025, antes del día de inicio, un trimestre presentado o un mes cerrado, y lo que salió de Sumied.
--   7. Más de diez de golpe: ninguno, hasta que alguien diga que sí.
--   8. «Dejarlo así» no se vuelve a decir mientras ERP10 no cambie otra vez. El correo dice cuántos, y no se repite.
--   9. Con la traída sola apagada no se cambia nada, aunque se mire. La vuelta atrás lo quita todo.

-- sin usuario: casi todo lo hace el servicio, que no tiene sesión; ver y decidir (1 y 8) sí se prueban como «authenticated», dentro del bloque.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ESP7: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
\i supabase/migrations/20261223T0030_1udvoo_esp7_cambios_erp10.sql
\i supabase/migrations/20261223T0030_1udvoo_esp7_cambios_erp10.sql

-- Un documento de ERP10 en la forma de la carga: emitida, recibida o cobro, de 100 + IVA por defecto.
create function pg_temp.doc(p_que text, p_doc text, p_fecha text, p_factura text default null, p_base int default 10000, p_serie text default '1') returns jsonb language sql as $f$
  with k as (select p_base as b, round(p_base * 0.21)::int as i, p_serie || '.' || p_doc as clave)
  select jsonb_build_object('version', 1,
    'asientos', jsonb_build_array(jsonb_build_object('clave', clave, 'serie', p_serie, 'documento', p_doc, 'fecha', p_fecha, 'concepto', 'Inventado ESP7 ' || p_doc, 'apuntes',
      case p_que when 'emitida' then jsonb_build_array(
          jsonb_build_object('cuenta', '43000905', 'concepto', 'x', 'debe', b + i, 'haber', 0), jsonb_build_object('cuenta', '70500000', 'concepto', 'x', 'debe', 0, 'haber', b),
          jsonb_build_object('cuenta', '47700000', 'concepto', 'x', 'debe', 0, 'haber', i, 'iva', jsonb_build_object('tipo', 21, 'base', b, 'libro', 'issued')))
        when 'recibida' then jsonb_build_array(
          jsonb_build_object('cuenta', '62900000', 'concepto', 'x', 'debe', b, 'haber', 0), jsonb_build_object('cuenta', '47200000', 'concepto', 'x', 'debe', i, 'haber', 0, 'iva', jsonb_build_object('tipo', 21, 'base', b, 'libro', 'received')),
          jsonb_build_object('cuenta', '41000905', 'concepto', 'x', 'debe', 0, 'haber', b + i))
        else jsonb_build_array(jsonb_build_object('cuenta', '57200000', 'concepto', 'x', 'debe', b, 'haber', 0), jsonb_build_object('cuenta', '43000905', 'concepto', 'x', 'debe', 0, 'haber', b)) end)),
    'facturas', case when p_que in ('emitida', 'recibida') then jsonb_build_array(jsonb_build_object('libro', case p_que when 'emitida' then 'expedidas' else 'recibidas' end,
        'numero', p_factura, 'serie', 'ESP7', 'numeroSolo', p_doc, 'fecha', p_fecha, 'nif', case p_que when 'emitida' then null else 'B00000000' end,
        'nombre', case p_que when 'emitida' then 'CLIENTE INVENTADO ESP7' else 'ACREEDOR INVENTADO ESP7' end, 'tramos', jsonb_build_array(jsonb_build_object('base', b, 'tipo', 21, 'cuota', i)),
        'base', b, 'cuota', i, 'total', b + i, 'retencion', null, 'asiento', clave || '|' || p_fecha, 'pendiente', b + i)) else '[]'::jsonb end,
    'cuentas', jsonb_build_array(jsonb_build_object('codigo', '43000905', 'nombre', 'CLIENTE INVENTADO ESP7'), jsonb_build_object('codigo', '41000905', 'nombre', 'ACREEDOR INVENTADO ESP7'),
      jsonb_build_object('codigo', '70500000', 'nombre', 'Servicios'), jsonb_build_object('codigo', '47700000', 'nombre', 'IVA'), jsonb_build_object('codigo', '62900000', 'nombre', 'Otros'),
      jsonb_build_object('codigo', '47200000', 'nombre', 'IVA'), jsonb_build_object('codigo', '57200000', 'nombre', 'Bancos')),
    'terceros', jsonb_build_array(jsonb_build_object('clase', 'cliente', 'codigo', '43000905', 'nombre', 'CLIENTE INVENTADO ESP7', 'nombreComercial', '', 'nif', null),
      jsonb_build_object('clase', 'proveedor', 'codigo', '41000905', 'nombre', 'ACREEDOR INVENTADO ESP7', 'nombreComercial', '', 'nif', 'B00000000'))) from k $f$;
-- Lo mismo, como lo compara la base: las líneas y, si se pide, su factura.
create function pg_temp.leido(p_datos jsonb, p_con_factura boolean default false) returns jsonb language sql as $f$
  select jsonb_build_object('clave', left(a->>'fecha', 4) || '|' || (a->>'serie') || '|' || (a->>'documento'), 'fecha', a->>'fecha', 'numero', (a->>'serie') || '/' || (a->>'documento'),
      'lineas', (select jsonb_agg(jsonb_build_object('c', y->>'cuenta', 'd', (y->>'debe')::int, 'h', (y->>'haber')::int, 't', y->>'concepto')) from jsonb_array_elements(a->'apuntes') y))
    || case when p_con_factura then jsonb_build_object('factura', p_datos->'facturas'->0) else '{}' end
    from (select p_datos->'asientos'->0 as a) q $f$;
create function pg_temp.traer(p_datos jsonb) returns uuid language plpgsql as $f$
declare r jsonb;
begin
  r := public._conta_traer_lo_nuevo('c0e20000-0000-4000-8000-0000000000e2', '2026-11-01', '2026-12-31', p_datos, 'Prueba ESP7', true);
  return (select id from public.journal_entry where import_run_id = (r->>'carga')::uuid);
end $f$;
-- Lo que hace la función con un documento cambiado (o que ya no está: p_datos null): comparar, esperar nueve minutos e igualar.
create function pg_temp.iguala(p_clave text, p_datos jsonb) returns jsonb language plpgsql as $f$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
begin
  perform public.conta_erp10_cambios_comparar(emp, null, null, case when p_datos is null then '[]' else jsonb_build_array(pg_temp.leido(p_datos, jsonb_array_length(p_datos->'facturas') > 0)) end, array[p_clave]);
  if public.conta_erp10_cambios_pendientes(emp)->'igualar' @> jsonb_build_array(jsonb_build_object('clave', p_clave)) then raise exception 'PRUEBA ESP7: % se iguala nada más verlo.', p_clave; end if;
  update public.conta_erp10_cambio set primero_en = now() - interval '9 minutes' where company_id = emp and clave = p_clave;
  if not (public.conta_erp10_cambios_pendientes(emp)->'igualar' @> jsonb_build_array(jsonb_build_object('clave', p_clave))) then
    return jsonb_build_object('estado', 'no_toca', 'motivo', (select motivo from public.conta_erp10_cambio where company_id = emp and clave = p_clave));
  end if;
  return public.conta_erp10_cambio_igualar(emp, p_clave, p_datos);
end $f$;

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  adm constant text := '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}'; otro constant text := '{"sub":"00000000-0000-4000-8000-0000000e5b00","role":"authenticated"}';
  ok1 boolean := false; ok2 boolean := false; r jsonb; n int; v_y uuid; v record; d jsonb; e1 uuid; e2 uuid; e3 uuid; e4 uuid; v_num int; v_fac uuid; v_seq bigint; v_docs jsonb;
begin
  perform set_config('request.jwt.claims', adm, true);
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-12-04' between starts_on and ends_on;
  if v_y is null then raise exception 'PRUEBA ESP7 · 0: falta el ejercicio 2026 del núcleo (semilla K02).'; end if;
  delete from public.conta_erp10_libro_ingresos where company_id = emp;
  update public.bank_settings set cutover_date = null where company_id = emp;
  perform public.conta_fijar_corte(emp, date '2026-10-31', 'erp10');
  update public.conta_erp10_traida_sola set encendida = false where company_id <> emp;
  perform public.conta_erp10_traida_sola_poner(emp, true, 'Prueba ESP7');

  -- 1 · Quién
  for v in select p.oid::regprocedure::text as f from pg_proc p where p.pronamespace = 'public'::regnamespace
             and (p.proname like '\_conta\_erp10\_cambio%' or p.proname like 'conta\_erp10\_cambio%' or p.proname = '_conta_erp10_cambios_vivas' or p.proname = '_conta_traida_sola_descasar') and p.proname not in ('conta_erp10_cambios_ver', 'conta_erp10_cambio_decidir', 'conta_erp10_cambios_poner') loop
    if has_function_privilege('authenticated', v.f, 'execute') or has_function_privilege('anon', v.f, 'execute') then raise exception 'PRUEBA ESP7 · 1: % se puede llamar con sesión.', v.f; end if;
  end loop;
  perform set_config('request.jwt.claims', otro, true);
  perform set_config('role', 'authenticated', true);
  begin perform public.conta_erp10_cambios_ver(emp); exception when sqlstate 'P0002' then ok1 := true; end;
  begin perform public.conta_erp10_cambio_decidir(emp, 'x', 'dejar'); exception when sqlstate 'P0002' then begin perform public.conta_erp10_cambios_poner(emp, true); exception when sqlstate 'P0002' then ok2 := true; end; end;
  perform set_config('role', 'none', true);
  if not (ok1 and ok2) then raise exception 'PRUEBA ESP7 · 1: sin sesión de la cuenta no para (% %).', ok1, ok2; end if;
  raise notice 'PRUEBA ESP7 · 1: ver y decidir miran la sesión; lo de dentro, solo el servicio. OK';
  perform set_config('request.jwt.claims', '', true);

  -- 2 · Sin cambios, nada
  e1 := pg_temp.traer(pg_temp.doc('recibida', '9110', '2026-11-05', 'R-ESP7-1', 5000, '2'));
  e2 := pg_temp.traer(pg_temp.doc('emitida', '9111', '2026-11-06', 'ESP7-9111', 10000));
  e3 := pg_temp.traer(pg_temp.doc('cobro', '9112', '2026-11-07', null, 12100, '3'));
  e4 := pg_temp.traer(pg_temp.doc('cobro', '9113', '2026-11-08', null, 700, '3'));
  perform public._conta_traida_sola_casar(emp, e3);
  if (select import_pending from public.customer_invoice where entry_id = e2) <> 0 then raise exception 'PRUEBA ESP7 · 2: el cobro no ha bajado la emitida.'; end if;
  v_docs := jsonb_build_array(pg_temp.leido(pg_temp.doc('recibida', '9110', '2026-11-05', 'R-ESP7-1', 5000, '2'), true), pg_temp.leido(pg_temp.doc('emitida', '9111', '2026-11-06', 'ESP7-9111', 10000), true),
                              pg_temp.leido(pg_temp.doc('cobro', '9112', '2026-11-07', null, 12100, '3')), pg_temp.leido(pg_temp.doc('cobro', '9113', '2026-11-08', null, 700, '3')));
  r := public.conta_erp10_cambios_comparar(emp, '2026-11-05', '2026-11-08', v_docs);
  if (r->>'distintos')::int <> 0 then raise exception 'PRUEBA ESP7 · 2: sale distinto lo que es igual: %', (select jsonb_agg(to_jsonb(c)) from public.conta_erp10_cambio c); end if;
  r := public.conta_erp10_cambios_comparar(emp, null, null, v_docs, array['2026|2|9110', '2026|1|9111']);
  if (r->>'distintos')::int <> 0 then raise exception 'PRUEBA ESP7 · 2: las facturas iguales salen distintas: %', (select jsonb_agg(c.que) from public.conta_erp10_cambio c); end if;
  -- Una línea que entró partida en dos (el IVA con dos tipos) es lo mismo.
  d := pg_temp.doc('cobro', '9113', '2026-11-08', null, 700, '3');
  r := public.conta_erp10_cambios_comparar(emp, '2026-11-08', '2026-11-08', jsonb_build_array(jsonb_set(pg_temp.leido(d), '{lineas}', (
    select jsonb_agg(z.l) from jsonb_array_elements(pg_temp.leido(d)->'lineas') x cross join lateral (values
      (x || jsonb_build_object('d', least((x->>'d')::int, 300), 'h', least((x->>'h')::int, 300))), (x || jsonb_build_object('d', greatest((x->>'d')::int - 300, 0), 'h', greatest((x->>'h')::int - 300, 0)))) z(l)))));
  if (r->>'distintos')::int <> 0 then raise exception 'PRUEBA ESP7 · 2: una línea partida en dos sale distinta: %', (select jsonb_agg(c.que) from public.conta_erp10_cambio c); end if;
  raise notice 'PRUEBA ESP7 · 2: lo que es igual no se apunta. OK';

  -- Nace en solo mirar, aunque la traída sola esté encendida: lo ve, lo enseña y no lo toca.
  if exists (select 1 from public.conta_erp10_traida_sola where igualar_cambios) then raise exception 'PRUEBA ESP7 · 2: la llave nace puesta.'; end if;
  r := pg_temp.iguala('2026|3|9113', pg_temp.doc('cobro', '9113', '2026-11-08', null, 800, '3'));
  if r->>'estado' <> 'no_toca' or (select estado from public.conta_erp10_cambio where clave = '2026|3|9113') <> 'visto' then raise exception 'PRUEBA ESP7 · 2: en solo mirar, iguala: %', r; end if;
  ok1 := false;
  begin perform public.conta_erp10_cambio_igualar(emp, '2026|3|9113', pg_temp.doc('cobro', '9113', '2026-11-08', null, 800, '3')); exception when sqlstate '23514' then ok1 := true; end;
  if not ok1 or (public.conta_erp10_cambios_avisar()->>'cambios')::int <> 0 then raise exception 'PRUEBA ESP7 · 2: en solo mirar, se puede igualar o avisa.'; end if;
  perform set_config('request.jwt.claims', adm, true);
  r := public.conta_erp10_cambios_ver(emp);
  if jsonb_array_length(r->'esperan') <> 1 or (r->>'encendida')::boolean or not (r->>'traida')::boolean then raise exception 'PRUEBA ESP7 · 2: la pantalla no enseña lo que se igualaría: %', r; end if;
  perform public.conta_erp10_cambios_comparar(emp, '2026-11-08', '2026-11-08', jsonb_build_array(pg_temp.leido(pg_temp.doc('cobro', '9113', '2026-11-08', null, 700, '3'))));
  delete from public.conta_erp10_cambio where clave = '2026|3|9113';
  perform public.conta_erp10_cambios_poner(emp, true, 'Prueba ESP7');
  perform set_config('request.jwt.claims', '', true);
  raise notice 'PRUEBA ESP7 · 2: nace en solo mirar; la llave la pone un administrador. OK';

  -- 3 · Una recibida corregida
  select number, chain_seq into v_num, v_seq from public.journal_entry where id = e1;
  select id into v_fac from public.supplier_invoice where journal_entry_id = e1;
  d := pg_temp.doc('recibida', '9110', '2026-11-09', 'R-ESP7-1B', 6000, '2');
  r := pg_temp.iguala('2026|2|9110', d);
  if r->>'estado' <> 'igualado' then raise exception 'PRUEBA ESP7 · 3: la recibida corregida no se iguala: %', r; end if;
  if not exists (select 1 from public.journal_entry j join public.supplier_invoice s on s.journal_entry_id = j.id where j.id = e1 and j.number = v_num and j.chain_seq = v_seq and j.status = 'validado' and j.entry_date = '2026-11-09'
                   and j.external_number = '9110' and s.id = v_fac and s.invoice_number = 'R-ESP7-1B' and s.grand_total = 72.60 and s.import_pending = 72.60 and s.invoice_date = '2026-11-09') then
    raise exception 'PRUEBA ESP7 · 3: no es el mismo asiento con lo de ERP10: %', (select to_jsonb(j) from public.journal_entry j where j.id = e1); end if;
  select count(*) into n from public.vat_book_entry where entry_id = e1 and tax_base = 60 and tax_amount = 12.60;
  if n <> 1 or (select count(*) from public.vat_book_entry where entry_id = e1) <> 1 or (select count(*) from public.supplier_invoice_tax where supplier_invoice_id = v_fac) <> 1 then raise exception 'PRUEBA ESP7 · 3: el libro de IVA no es el de ERP10.'; end if;
  if (select count(*) from public.journal_entry where company_id = emp and external_program = 'ERP10' and external_number like '9110%') <> 1 or public._conta_cadena_rota(emp) <> 0 then raise exception 'PRUEBA ESP7 · 3: queda algo de más, o la cadena se rompe.'; end if;
  if (select antes->'recibida'->>'invoice_number' from public.conta_erp10_cambio_hecho where clave = '2026|2|9110') <> 'R-ESP7-1' then raise exception 'PRUEBA ESP7 · 3: no queda copia de cómo estaba.'; end if;
  if exists (select 1 from pg_trigger where tgname in ('trg_journal_entry_inalterable', 'trg_journal_line_inalterable', 'trg_customer_invoice_inalterable') and tgenabled <> 'O') then raise exception 'PRUEBA ESP7 · 3: un candado se queda quitado.'; end if;
  -- Solo su número: el asiento no cambia y lo dice la factura.
  d := pg_temp.doc('recibida', '9110', '2026-11-09', 'R-ESP7-1C', 6000, '2');
  perform public.conta_erp10_cambios_comparar(emp, '2026-11-09', '2026-11-09', jsonb_build_array(pg_temp.leido(d)));
  if exists (select 1 from public.conta_erp10_cambio where clave = '2026|2|9110' and estado <> 'igualado') then raise exception 'PRUEBA ESP7 · 3: sin mirar la factura no se puede saber.'; end if;
  r := pg_temp.iguala('2026|2|9110', d);
  if r->>'estado' <> 'igualado' or (select invoice_number from public.supplier_invoice where id = v_fac) <> 'R-ESP7-1C' then raise exception 'PRUEBA ESP7 · 3: el número corregido no llega: %', r; end if;
  raise notice 'PRUEBA ESP7 · 3: la recibida corregida, con su número y su ficha de siempre. OK';

  -- 4 · Los cobros
  r := pg_temp.iguala('2026|3|9112', pg_temp.doc('cobro', '9112', '2026-11-07', null, 2100, '3'));
  if r->>'estado' <> 'igualado' or (select import_pending from public.customer_invoice where entry_id = e2) <> 121 then
    raise exception 'PRUEBA ESP7 · 4: el cobro corregido no devuelve lo pendiente: % %', r, (select import_pending from public.customer_invoice where entry_id = e2); end if;
  -- Lo que ERP10 tiene descuadrado en más de 0,10 € no entra, y Sumied se queda como estaba.
  r := pg_temp.iguala('2026|3|9113', jsonb_set(pg_temp.doc('cobro', '9113', '2026-11-08', null, 800, '3'), '{asientos,0,apuntes,0,debe}', '780'));
  if r->>'estado' <> 'consultar' or r->>'motivo' not like '%no cuadra%' or (select sum(debit) from public.journal_line where entry_id = e4) <> 7 then raise exception 'PRUEBA ESP7 · 4: un descuadre entra: %', r; end if;
  -- Y si allí lo arreglan como estaba, queda resuelto solo.
  perform public.conta_erp10_cambios_comparar(emp, '2026-11-08', '2026-11-08', jsonb_build_array(pg_temp.leido(pg_temp.doc('cobro', '9113', '2026-11-08', null, 700, '3'))));
  if (select estado from public.conta_erp10_cambio where clave = '2026|3|9113') <> 'resuelto' then raise exception 'PRUEBA ESP7 · 4: lo arreglado en ERP10 no queda resuelto.'; end if;
  update public.customer_invoice set import_pending = 100 where entry_id = e2;
  select id into v_fac from public.customer_invoice where entry_id = e2;
  r := pg_temp.iguala('2026|1|9111', pg_temp.doc('emitida', '9111', '2026-11-06', 'ESP7-9111', 20000));
  if r->>'estado' <> 'igualado' or not exists (select 1 from public.customer_invoice where id = v_fac and entry_id = e2 and total = 242 and import_pending = 221 and number = 9111) then raise exception 'PRUEBA ESP7 · 4: la emitida corregida pierde lo cobrado: %', r; end if;
  r := pg_temp.iguala('2026|1|9111', pg_temp.doc('emitida', '9111', '2026-11-06', 'ESP7-9111', 1000));
  if r->>'estado' <> 'consultar' or r->>'motivo' not like '%no encajan%' or (select total from public.customer_invoice where id = v_fac) <> 242 or public._conta_cadena_rota(emp) <> 0 then raise exception 'PRUEBA ESP7 · 4: por debajo de lo cobrado no se consulta: %', r; end if;
  -- Un cobro que no se sabe de qué factura era, tampoco se cambia solo; y se puede volver a decidir.
  r := pg_temp.iguala('2026|3|9113', pg_temp.doc('cobro', '9113', '2026-11-08', null, 800, '3'));
  if r->>'estado' <> 'consultar' or r->>'motivo' not like '%no se sabe a qué factura%' then raise exception 'PRUEBA ESP7 · 4: un cobro sin saber de qué factura se cambia solo: %', r; end if;
  if (select pedido_en from public.conta_erp10_cambio where clave = '2026|3|9113') is not null or public.conta_erp10_cambios_pendientes(emp)->'igualar' @> '[{"clave":"2026|3|9113"}]' then raise exception 'PRUEBA ESP7 · 4: lo que no se pudo se queda pedido, o se repite en cada vuelta.'; end if;
  perform public.conta_erp10_cambios_comparar(emp, '2026-11-08', '2026-11-08', jsonb_build_array(pg_temp.leido(pg_temp.doc('cobro', '9113', '2026-11-08', null, 700, '3'))));
  raise notice 'PRUEBA ESP7 · 4: los cobros mueven lo pendiente de su factura, y lo que no encaja se consulta. OK';

  -- Dos cobros de lo mismo, y ERP10 borra uno: no se sabe cuál la pagó, y la factura no se reabre sola.
  update public.customer_invoice set import_pending = 0 where entry_id = e2;
  perform pg_temp.traer(pg_temp.doc('cobro', '9114', '2026-11-08', null, 24200, '3'));
  perform pg_temp.traer(pg_temp.doc('cobro', '9115', '2026-11-08', null, 24200, '3'));
  r := pg_temp.iguala('2026|3|9115', null);
  if r->>'estado' <> 'consultar' or r->>'motivo' not like '%no se sabe a qué factura%' or (select import_pending from public.customer_invoice where entry_id = e2) <> 0 then raise exception 'PRUEBA ESP7 · 4: un cobro repetido borrado reabre la factura: %', r; end if;
  update public.customer_invoice set import_pending = 221 where entry_id = e2;
  perform public.conta_erp10_cambios_comparar(emp, null, null, jsonb_build_array(pg_temp.leido(pg_temp.doc('cobro', '9115', '2026-11-08', null, 24200, '3'))), array['2026|3|9115']);
  -- Lo que ha corregido una persona en Sumied no se pisa.
  insert into public.conta_asiento_modificado (account_id, company_id, entry_id, numero, cabecera_antes, cabecera_despues, lineas_antes, lineas_despues, cadena_antes, quien) values (a, emp, e4, 1, '{}', '{}', '[]', '[]', '{}', 'Prueba ESP7');
  r := pg_temp.iguala('2026|3|9113', pg_temp.doc('cobro', '9113', '2026-11-08', null, 800, '3'));
  if r->>'estado' <> 'no_toca' or r->>'motivo' not like '%lo ha corregido una persona%' then raise exception 'PRUEBA ESP7 · 4: se pisa lo que corrigió una persona: %', r; end if;
  delete from public.conta_asiento_modificado where entry_id = e4;
  perform public.conta_erp10_cambios_comparar(emp, '2026-11-08', '2026-11-08', jsonb_build_array(pg_temp.leido(pg_temp.doc('cobro', '9113', '2026-11-08', null, 700, '3')), pg_temp.leido(pg_temp.doc('cobro', '9114', '2026-11-08', null, 24200, '3')), pg_temp.leido(pg_temp.doc('cobro', '9115', '2026-11-08', null, 24200, '3'))));

  -- 5 · Borrado
  perform public.conta_erp10_cambios_comparar(emp, '2026-11-09', '2026-11-09', '[]');
  if (select buscar from public.conta_erp10_cambio where clave = '2026|2|9110') is not true or not (public.conta_erp10_cambios_pendientes(emp)->'buscar' @> '["2026|2|9110"]') then raise exception 'PRUEBA ESP7 · 5: lo que falta en su mes no se busca suelto.'; end if;
  update public.conta_erp10_cambio set primero_en = now() - interval '9 minutes' where clave = '2026|2|9110';
  if public.conta_erp10_cambios_pendientes(emp)->'igualar' @> '[{"clave":"2026|2|9110"}]' then raise exception 'PRUEBA ESP7 · 5: se borra sin haberlo buscado suelto.'; end if;
  update public.conta_erp10_cambio set primero_en = now() where clave = '2026|2|9110';
  select max(number) into v_num from public.journal_entry where company_id = emp and fiscal_year_id = v_y and series = 8;
  select count(*) into n from public.journal_entry where company_id = emp;
  -- Si detrás tiene un asiento de un mes cerrado, no se borra solo: habría que cambiarle el número.
  insert into public.fiscal_period_lock (account_id, company_id, fiscal_year_id, month, kind) values (a, emp, v_y, '2026-12-01', 'manual');
  e3 := pg_temp.traer(pg_temp.doc('cobro', '9116', '2026-12-09', null, 500, '3'));
  r := pg_temp.iguala('2026|2|9110', null);
  if r->>'estado' <> 'consultar' or r->>'motivo' not like '%mes cerrado%' or not exists (select 1 from public.journal_entry where id = e1) then raise exception 'PRUEBA ESP7 · 5: renumera un mes cerrado: %', r; end if;
  delete from public.fiscal_period_lock where company_id = emp and month = '2026-12-01';
  update public.conta_erp10_cambio set mirado_en = null, estado = 'visto', primero_en = now() where clave = '2026|2|9110';
  select max(number) into v_num from public.journal_entry where company_id = emp and fiscal_year_id = v_y and series = 8;
  select count(*) into n from public.journal_entry where company_id = emp;
  r := pg_temp.iguala('2026|2|9110', null);
  if r->>'estado' <> 'igualado' or exists (select 1 from public.journal_entry where id = e1) or exists (select 1 from public.supplier_invoice where invoice_number = 'R-ESP7-1C') or exists (select 1 from public.vat_book_entry where entry_id = e1)
     or (select count(*) from public.journal_entry where company_id = emp) <> n - 1 then raise exception 'PRUEBA ESP7 · 5: el borrado en ERP10 sigue en Sumied: %', r; end if;
  if (select max(number) from public.journal_entry where company_id = emp and fiscal_year_id = v_y and series = 8) <> v_num - 1
     or (select count(*) <> max(number) - min(number) + 1 from public.journal_entry where company_id = emp and fiscal_year_id = v_y and series = 8 and external_program = 'ERP10' and external_number like '911%')
     or public._conta_cadena_rota(emp) <> 0 then raise exception 'PRUEBA ESP7 · 5: la serie o la cadena quedan con un hueco.'; end if;
  raise notice 'PRUEBA ESP7 · 5: lo borrado en ERP10 se va con su factura; la serie, seguida, y la cadena, entera. OK';

  -- Una factura que ERP10 ya no da también cuenta como mirada: no ocupa el sitio de otra.
  perform public.conta_erp10_cambios_comparar(emp, null, null, '[]', array['2026|1|9111']);
  if not exists (select 1 from public.conta_erp10_cambio_factura where clave = '2026|1|9111' and mirada_en >= now()) then raise exception 'PRUEBA ESP7 · 5: la que falta se mira siempre.'; end if;
  perform public.conta_erp10_cambio_no_ha_podido(emp, '2026|1|9111');
  perform public.conta_erp10_cambios_comparar(emp, null, null, jsonb_build_array(pg_temp.leido(pg_temp.doc('emitida', '9111', '2026-11-06', 'ESP7-9111', 1000))), array['2026|1|9111']);
  update public.conta_erp10_cambio set estado = 'consultar', motivo = 'Su factura ya tenía 21,00 pagados.', mirado_en = now(), consultado_en = now() where clave = '2026|1|9111';

  -- 6 · Lo que no se toca
  if public._conta_erp10_cambio_fecha_cerrada(emp, '2025-12-10') not like 'Es de 2025%' or public._conta_erp10_cambio_fecha_cerrada(emp, '2026-10-10') not like '%antes de que Sumied%' or public._conta_erp10_cambio_fecha_cerrada(emp, '2026-12-10') is not null then
    raise exception 'PRUEBA ESP7 · 6: las fechas: % · % · %', public._conta_erp10_cambio_fecha_cerrada(emp, '2025-12-10'), public._conta_erp10_cambio_fecha_cerrada(emp, '2026-10-10'), public._conta_erp10_cambio_fecha_cerrada(emp, '2026-12-10'); end if;
  insert into public.fiscal_period_lock (account_id, company_id, fiscal_year_id, month, kind) values (a, emp, v_y, '2026-11-01', 'manual');
  r := pg_temp.iguala('2026|3|9113', pg_temp.doc('cobro', '9113', '2026-11-08', null, 900, '3'));
  if r->>'estado' <> 'no_toca' or r->>'motivo' not like '%11/2026 está cerrado%' then raise exception 'PRUEBA ESP7 · 6: un mes cerrado se toca: %', r; end if;
  delete from public.fiscal_period_lock where company_id = emp and month = '2026-11-01';
  -- Lo que salió de Sumied: se consulta, y desde el botón no se iguala.
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason)
  values (a, emp, v_y, 3, '2026-11-24', 'Traspaso inventado de Sumied ESP7', 'manual', 'propuesto', 'seguro', 'prueba') returning id into e1;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept)
  select a, emp, e1, x.p, c.id, x.d, x.h, 'x' from (values (1, '57200000', 33.00, 0), (2, '43000905', 0, 33.00)) x(p, k, d, h) join public.company_account c on c.company_id = emp and c.code = x.k;
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, intentos, erp10_ejercicio, erp10_serie, erp10_documento, cambiado_en) values (a, emp, e1, 'asiento', 'en_erp10', 1, '2026', '3', 9120, now() - interval '2 hours');
  r := public.conta_erp10_cambios_comparar(emp, '2026-11-24', '2026-11-24', jsonb_build_array(pg_temp.leido(pg_temp.doc('cobro', '9120', '2026-11-24', null, 3300, '3'))));
  if (r->>'distintos')::int <> 0 then raise exception 'PRUEBA ESP7 · 6: lo que salió de Sumied, igual, sale distinto: %', (select que from public.conta_erp10_cambio where clave = '2026|3|9120'); end if;
  r := pg_temp.iguala('2026|3|9120', pg_temp.doc('cobro', '9120', '2026-11-24', null, 3400, '3'));
  if r->>'estado' <> 'no_toca' or r->>'motivo' not like 'Se hizo en Sumied%' or (select se_puede from public.conta_erp10_cambio where clave = '2026|3|9120') then raise exception 'PRUEBA ESP7 · 6: lo que salió de Sumied se toca: %', r; end if;
  -- De antes del día de inicio: lo que está en ERP10 y Sumied no tiene, también se dice.
  perform public.conta_erp10_cambios_comparar(emp, '2025-10-01', '2025-10-31', jsonb_build_array(pg_temp.leido(pg_temp.doc('cobro', '9130', '2025-10-05', null, 3400, '3'))));
  if not exists (select 1 from public.conta_erp10_cambio where clave = '2025|3|9130' and tipo = 'nuevo' and estado = 'consultar' and not se_puede) then raise exception 'PRUEBA ESP7 · 6: lo metido en ERP10 en 2025 no se dice.'; end if;
  raise notice 'PRUEBA ESP7 · 6: lo cerrado, lo de 2025 y lo que salió de Sumied se consulta y no se toca. OK';

  -- 8 · Decidir y avisar
  if (public.conta_erp10_cambios_avisar()->>'enviado')::boolean then raise exception 'PRUEBA ESP7 · 8: avisa antes de una hora.'; end if;
  update public.conta_erp10_cambio set consultado_en = now() - interval '2 hours' where company_id = emp and estado = 'consultar';
  select count(*) into n from public.conta_erp10_cambio where company_id = emp and estado = 'consultar' and not buscar;
  r := public.conta_erp10_cambios_avisar();
  if (r->>'cambios')::int <> n then raise exception 'PRUEBA ESP7 · 8: el correo dice % y son %.', r, n; end if;
  if (r->>'enviado')::boolean then
    raise notice 'PRUEBA ESP7 · 8: %', (select q.subject || E'\n' || q.message from public.system_alert_queue q where q.kind = 'erp10_cambio_por_decidir' order by q.created_at desc limit 1);
    if (public.conta_erp10_cambios_avisar()->>'enviado')::boolean then raise exception 'PRUEBA ESP7 · 8: el correo se repite.'; end if;
  end if;
  perform set_config('request.jwt.claims', adm, true);
  perform set_config('role', 'authenticated', true);
  if jsonb_array_length(public.conta_erp10_cambios_ver(emp)->'consultar') <> n or jsonb_array_length(public.conta_erp10_cambios_ver(emp)->'igualados') <> 5 then raise exception 'PRUEBA ESP7 · 8: la pantalla no dice lo mismo: %', public.conta_erp10_cambios_ver(emp); end if;
  perform public.conta_erp10_cambio_decidir(emp, '2026|3|9120', 'dejar', 'Prueba ESP7');
  ok1 := false;
  begin perform public.conta_erp10_cambio_decidir(emp, '2025|3|9130', 'igualar', 'Prueba ESP7'); exception when sqlstate '23514' then ok1 := true; end;
  if not ok1 then raise exception 'PRUEBA ESP7 · 8: lo de 2025 se iguala con el botón.'; end if;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  perform public.conta_erp10_cambios_comparar(emp, '2026-11-24', '2026-11-24', jsonb_build_array(pg_temp.leido(pg_temp.doc('cobro', '9120', '2026-11-24', null, 3400, '3'))));
  if (select estado from public.conta_erp10_cambio where clave = '2026|3|9120') <> 'aceptado' then raise exception 'PRUEBA ESP7 · 8: lo dejado así se vuelve a decir.'; end if;
  perform public.conta_erp10_cambios_comparar(emp, '2026-11-24', '2026-11-24', jsonb_build_array(pg_temp.leido(pg_temp.doc('cobro', '9120', '2026-11-24', null, 3500, '3'))));
  if (select estado from public.conta_erp10_cambio where clave = '2026|3|9120') <> 'consultar' then raise exception 'PRUEBA ESP7 · 8: si vuelve a cambiar, no se dice.'; end if;
  raise notice 'PRUEBA ESP7 · 8: «Dejarlo así» se respeta hasta que ERP10 cambie otra vez; el correo no se repite. OK';

  -- 7 · Muchos de golpe
  update public.customer_invoice set import_pending = total where entry_id = e2;
  for n in 1..11 loop perform pg_temp.traer(pg_temp.doc('cobro', (9200 + n)::text, '2026-12-10', null, 100 * n, '3')); end loop;
  select jsonb_agg(pg_temp.leido(pg_temp.doc('cobro', (9200 + g)::text, '2026-12-10', null, 100 * g + 1, '3'))) into v_docs from generate_series(1, 11) g;
  perform public.conta_erp10_cambios_comparar(emp, '2026-12-10', '2026-12-10', v_docs);
  update public.conta_erp10_cambio set primero_en = now() - interval '9 minutes' where company_id = emp and clave like '2026|3|92%';
  if public.conta_erp10_cambios_pendientes(emp)->'igualar' @> '[{"tipo":"cambiado"}]' then raise exception 'PRUEBA ESP7 · 7: once de golpe se igualan solos: %', public.conta_erp10_cambios_pendientes(emp); end if;
  perform public.conta_erp10_cambios_comparar(emp, '2026-12-10', '2026-12-10', v_docs);
  if (select count(*) from public.conta_erp10_cambio where company_id = emp and frenado and estado = 'consultar' and motivo like 'Hay 1%de golpe%') < 11 then raise exception 'PRUEBA ESP7 · 7: el freno no se queda puesto.'; end if;
  perform set_config('request.jwt.claims', adm, true);
  perform public.conta_erp10_cambio_decidir(emp, '2026|3|9201', 'igualar', 'Prueba ESP7');
  perform set_config('request.jwt.claims', '', true);
  if public.conta_erp10_cambios_pendientes(emp)->'igualar' <> '[{"clave":"2026|3|9201","tipo":"cambiado"}]' then raise exception 'PRUEBA ESP7 · 7: lo pedido no toca: %', public.conta_erp10_cambios_pendientes(emp); end if;
  r := public.conta_erp10_cambio_igualar(emp, '2026|3|9201', pg_temp.doc('cobro', '9201', '2026-12-10', null, 101, '3'));
  if r->>'estado' <> 'igualado' then raise exception 'PRUEBA ESP7 · 7: lo pedido no se iguala: %', r; end if;
  -- Lo que ERP10 da a medias no se borra: se consulta con su motivo. Y si entre medias ha cambiado otra vez, espera.
  perform set_config('request.jwt.claims', adm, true);
  perform public.conta_erp10_cambio_decidir(emp, '2026|3|9203', 'igualar', 'Prueba ESP7');
  perform set_config('request.jwt.claims', '', true);
  if public.conta_erp10_cambio_igualar(emp, '2026|3|9203', null)->>'estado' <> 'espera' then raise exception 'PRUEBA ESP7 · 7: borra algo que ERP10 no ha dicho que falte.'; end if;
  r := public.conta_erp10_cambio_igualar(emp, '2026|3|9203', null, 'ERP10 no da su factura.');
  if r->>'estado' <> 'consultar' or r->>'motivo' <> 'ERP10 no da su factura.' or not exists (select 1 from public.journal_entry where company_id = emp and external_program = 'ERP10' and external_number = '9203') then
    raise exception 'PRUEBA ESP7 · 7: lo leído a medias: %', r; end if;
  raise notice 'PRUEBA ESP7 · 7: más de diez de golpe esperan a que alguien diga que sí. OK';

  -- 9 · Apagada
  update public.conta_erp10_traida_sola set encendida = false where company_id = emp;
  update public.conta_erp10_cambio set pedido_en = now(), mirado_en = null where company_id = emp and clave = '2026|3|9202';
  if public.conta_erp10_cambios_pendientes(emp)->'igualar' <> '[]' then raise exception 'PRUEBA ESP7 · 9: apagada, iguala.'; end if;
  ok1 := false;
  begin perform public.conta_erp10_cambio_igualar(emp, '2026|3|9202', pg_temp.doc('cobro', '9202', '2026-12-10', null, 201, '3')); exception when sqlstate '23514' then ok1 := true; end;
  if not ok1 then raise exception 'PRUEBA ESP7 · 9: apagada, se puede igualar.'; end if;
  raise notice 'PRUEBA ESP7 · 9: apagada, no se cambia nada. OK';
end $$;

\i supabase/vuelta-atras/20261223T0030_1udvoo_esp7_cambios_erp10.down.sql
do $$ begin
  if to_regclass('public.conta_erp10_cambio') is not null or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and (proname like '%conta\_erp10\_cambio%' or proname = '_conta_traida_sola_descasar')) then
    raise exception 'PRUEBA ESP7 · 9: queda algo de la 0030.'; end if;
  raise notice 'PRUEBA ESP7 · 9: la vuelta atrás lo quita todo. OK';
end $$;
rollback;

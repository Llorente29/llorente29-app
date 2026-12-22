-- supabase/staging/sql/20261223_a0ulh1_tla1_traida_libros_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T0010 (TLA1), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- Dos autónomos INVENTADOS en la gestoría de ejemplo del núcleo y documentos de ERP10 inventados, con fecha de hoy. Los caminos:
--   1. Quién: con sesión no se llama a lo de dentro; ver, solo los de la cuenta; encender, solo un administrador.
--   2. A quién se mira: el que sale a ERP10 y el que está en prueba; no, el que tiene el alta a medias, ni con el interruptor apagado.
--   3. «Mirar»: las cinco clases se prueban y no se escribe nada en los libros.
--   4. Encendido: la primera vez espera; a los ocho minutos entran las cinco, una vez cada una; el botón, después, no trae nada nuevo.
--   5. Contra los duplicados: lo que Sumied ya mandó a ERP10 no falta; la factura que ya está se casa; el mismo número con otro importe, y la que ha
--      cambiado de número en ERP10, se apartan con su porqué y no entra nada. Dos iguales vivas en ERP10 son dos.
--      Ni se casa con la de otro año, otro trimestre cerrado u otro número vivo de ERP10; ni entra la que Sumied tiene sin total, sin NIF allí o en abono.
--   6. Lo presentado y lo que tiene el plazo pasado no se toca.
--   7. El ritmo: lo que espera, a los ocho minutos; lo quieto, a su paso; lo que falla, cada vez más tarde. Las firmas y lo que deja de faltar.
--   8. El correo dice cuántos y cuánto, y no se repite.
--   9. La vuelta atrás la quita entera y deja lo traído.

-- sin usuario: casi todo lo hace el servicio, que no tiene sesión; ver y encender (1) sí se prueban como «authenticated», dentro del bloque.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA TLA1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
\i supabase/migrations/20261223T0010_a0ulh1_tla1_traida_libros.sql
\i supabase/migrations/20261223T0010_a0ulh1_tla1_traida_libros.sql

insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial) values ('ingresos', '01', 'VENTAS', 'Ingresos'), ('gastos', '14', 'GASTO DE PRUEBA', 'Otros gastos'), ('gastos', '20', 'OTRO GASTO DE PRUEBA', 'Otros gastos') on conflict do nothing;

create function pg_temp.hoy() returns date language sql as $f$ select (now() at time zone 'Europe/Madrid')::date $f$;
-- Un documento, en la forma corta del botón. Total = base + 21 %.
create function pg_temp.doc(p_tipo text, p_num int, p_factura text, p_base numeric default 100, p_fecha date default null, p_nif text default 'B00000000') returns jsonb language sql as $f$
  with x as (select coalesce(p_fecha, pg_temp.hoy()) as f, round(p_base * 0.21, 2) as iva),
       c as (select jsonb_build_object('ejercicio', extract(year from f)::int, 'actividad', 1, 'numero', p_num, 'fecha', f, 'nif', p_nif) as k, jsonb_build_array(jsonb_build_object('base', p_base, 'pct', 21, 'cuota', iva)) as t, p_base + iva as total from x)
  select case p_tipo
    when 'emitida' then k || jsonb_build_object('cliente', 'CLIENTE INVENTADO', 'factura', p_factura, 'grupo', '01', 'concepto', 'x', 'tramos', t, 'recargo', 0, 'retencion', null, 'total', total, 'suplido', 0, 'cobrada', null, 'importe_cobrado', null)
    when 'recibida' then k || jsonb_build_object('proveedor', 'PROVEEDOR INVENTADO', 'factura', p_factura, 'grupo', '14', 'tramos', t, 'recargo', 0, 'retencion', null, 'total', total, 'pagada', null, 'importe_pagado', null, 'tipo_factura', 1, 'recargo_eq', false, 'gasto', null)
    when 'otro_ingreso' then k || jsonb_build_object('cliente', 'X', 'grupo', '01', 'concepto', p_factura, 'importe', p_base, 'cobrada', null)
    when 'otro_gasto' then k || jsonb_build_object('proveedor', 'X', 'grupo', '14', 'concepto', p_factura, 'importe', p_base, 'pagada', null)
    else jsonb_build_object('codigo', p_num, 'descripcion', p_factura, 'actividad', null, 'fecha_funcionamiento', k->>'fecha', 'precio', p_base, 'valor_residual', 0, 'porcentaje', 10, 'grupo_tabla', null, 'inmaterial', false, 'erp10', '{}'::jsonb) end from c $f$;
create function pg_temp.clave(p_tipo text, d jsonb) returns text language sql as $f$
  select case p_tipo when 'bien' then 'bien|0|0|' || (d->>'codigo') else concat_ws('|', p_tipo, d->>'ejercicio', d->>'actividad', d->>'numero') end $f$;
create function pg_temp.ficha(p_tipo text, d jsonb) returns jsonb language sql as $f$
  select jsonb_build_array(jsonb_build_object('clave', pg_temp.clave(p_tipo, d), 'fecha', coalesce(d->>'fecha', d->>'fecha_funcionamiento'), 'factura', coalesce(d->>'factura', d->>'concepto', ''), 'tercero', 'INVENTADO',
    'importe', coalesce(d->>'total', d->>'importe', d->>'precio')::numeric)) $f$;
-- Lo que hace la función con un documento: verlo, que pasen nueve minutos, verlo otra vez y meterlo.
create function pg_temp.pasa(p_tipo text, d jsonb, p_vistos text[] default '{}') returns jsonb language plpgsql as $f$
declare emp constant uuid := 'c0e2a1a1-0000-4000-8000-0000000000e1'; k text := pg_temp.clave(p_tipo, d); f jsonb := pg_temp.ficha(p_tipo, d);
begin
  if public.conta_erp10_traida_libros_faltan(emp, array[k]) <> jsonb_build_array(k) then raise exception 'PRUEBA TLA1: % no falta.', k; end if;
  if public.conta_erp10_traida_libros_vistos(emp, f) <> '[]'::jsonb then raise exception 'PRUEBA TLA1: % entra la primera vez que se ve.', k; end if;
  update public.conta_erp10_traida_libros_doc set primero_en = now() - interval '9 minutes' where company_id = emp and clave = k;
  if public.conta_erp10_traida_libros_vistos(emp, f) <> jsonb_build_array(k) then raise exception 'PRUEBA TLA1: % no está listo a los nueve minutos.', k; end if;
  return public.conta_erp10_traida_libros_meter(emp, k, d, '[{"numero":1,"actividad_id":"c0e2a1a1-0000-4000-8000-0000000000a1"}]', p_vistos || k);
end $f$;
create function pg_temp.libros() returns bigint language sql as $f$
  select (select count(*) from public.supplier_invoice where company_id = e) + (select count(*) from public.conta_estimacion_emitida where company_id = e) + (select count(*) from public.conta_otro_movimiento where company_id = e)
       + (select count(*) from public.conta_estimacion_bien where company_id = e) + (select count(*) from public.conta_estimacion_erp10 where company_id = e) from (values ('c0e2a1a1-0000-4000-8000-0000000000e1'::uuid)) x(e) $f$;

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2a1a1-0000-4000-8000-0000000000e1'; dos constant uuid := 'c0e2a1a1-0000-4000-8000-0000000000e2';
  adm constant text := '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}'; otro constant text := '{"sub":"00000000-0000-4000-8000-0000000a0001","role":"authenticated"}';
  srv constant text := '{"role":"service_role"}'; act constant jsonb := '[{"numero":1,"actividad_id":"c0e2a1a1-0000-4000-8000-0000000000a1"}]';
  h constant date := pg_temp.hoy(); an constant int := extract(year from h)::int; g jsonb; d jsonb; n bigint; v_item uuid; v_lote uuid; v_inv uuid; t text;
begin
  -- Solo estos dos, también si staging tiene otros autónomos.
  delete from public.conta_erp10_traida_libros_cuenta;
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active) values
    (emp, a, 'AUTONOMO DE PRUEBA TLA1', '00000000T', 'nif_es', 'self_employed', true), (dos, a, 'AUTONOMO DOS DE PRUEBA TLA1', '00000001R', 'nif_es', 'self_employed', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada'), (dos, a, 'directa_simplificada');
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, income_group, expense_group)
  values ('c0e2a1a1-0000-4000-8000-0000000000a1', a, emp, 'professional', 'ACTIVIDAD DE PRUEBA TLA1', true, 1, '2020-01-01', '01', '14');
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde) values (emp, a, true, '99001', 8, h), (dos, a, false, '99002', 8, h);

  -- 1 · Quién.
  foreach t in array array['conta_erp10_traida_libros_reservar()', 'conta_erp10_traida_libros_meter(uuid,text,jsonb,jsonb,text[])', 'conta_erp10_traida_libros_vistos(uuid,jsonb,integer)', 'conta_erp10_traida_libros_acabar(uuid,text,text[],text[],jsonb,boolean,jsonb)',
      'conta_erp10_traida_libros_faltan(uuid,text[])', '_conta_traida_libros_parecido(uuid,text,jsonb,text[],uuid)', 'conta_erp10_traida_libros_avisar()', 'conta_erp10_traida_libros_despertar()'] loop
    if has_function_privilege('authenticated', 'public.' || t, 'execute') or has_function_privilege('anon', 'public.' || t, 'execute') then raise exception 'PRUEBA TLA1 · 1: con sesión se puede llamar a %.', t; end if;
  end loop;
  if has_table_privilege('authenticated', 'public.conta_erp10_traida_libros_doc', 'select') then raise exception 'PRUEBA TLA1 · 1: la tabla se lee con sesión.'; end if;
  perform set_config('request.jwt.claims', otro, true);
  set local role authenticated;
  begin perform public.conta_erp10_traida_libros_ver(emp); raise exception 'PRUEBA TLA1 · 1: uno de fuera lo ve.'; exception when no_data_found or sqlstate 'P0002' then null; end;
  begin perform public.conta_erp10_traida_libros_poner(emp, 'encendido'); raise exception 'PRUEBA TLA1 · 1: uno de fuera lo enciende.'; exception when sqlstate 'P0002' or insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', adm, true);
  g := public.conta_erp10_traida_libros_poner(emp, 'mirar', 'Prueba TLA1');
  g := public.conta_erp10_traida_libros_ver(emp);
  reset role;
  if g->>'modo' <> 'mirar' or (g->>'encendida')::boolean or not (g->>'autonomo')::boolean or (g->>'cuantos')::int <> 1 then raise exception 'PRUEBA TLA1 · 1: %', g; end if;
  perform set_config('request.jwt.claims', srv, true);

  -- 2 · A quién se mira.
  select count(*) into n from public._conta_traida_libros_vivas();
  if n <> 1 then raise exception 'PRUEBA TLA1 · 2: se miran %, y solo sale uno.', n; end if;
  insert into public.conta_alta_bloque (account_id, n_items, ok_por, ok_por_nombre, ok_texto) values (a, 1, 'c0e20000-0000-4000-8000-0000000000e1', 'Prueba', 'Prueba') returning id into v_lote;
  insert into public.conta_alta_bloque_item (lote_id, account_id, codigo, orden, regimen, leido_en, company_id, estado) values (v_lote, a, '99002', 1, 'simplificada', now(), dos, 'en_curso') returning id into v_item;
  update public.conta_erp10_salida_empresa set en_prueba_item = v_item where company_id = dos;
  if exists (select 1 from public._conta_traida_libros_vivas() where company_id = dos) then raise exception 'PRUEBA TLA1 · 2: mira al que tiene el alta a medias.'; end if;
  update public.conta_alta_bloque_item set estado = 'en_prueba' where id = v_item;
  if not exists (select 1 from public._conta_traida_libros_vivas() where company_id = dos and cada = interval '6 hours') then raise exception 'PRUEBA TLA1 · 2: no mira al que está en prueba.'; end if;
  update public.conta_erp10_salida_empresa set en_prueba_item = null where company_id = dos;

  -- 3 · Mirar.
  n := pg_temp.libros();
  foreach t in array array['emitida', 'recibida', 'otro_ingreso', 'otro_gasto', 'bien'] loop
    d := pg_temp.doc(t, 900, 'TLA1 ' || t);
    g := pg_temp.pasa(t, d);
    if g->>'estado' <> 'espera' then raise exception 'PRUEBA TLA1 · 3: % en «mirar»: %', t, g; end if;
    if public.conta_erp10_traida_libros_vistos(emp, pg_temp.ficha(t, d)) <> '[]'::jsonb then raise exception 'PRUEBA TLA1 · 3: % se prueba dos veces.', t; end if;
  end loop;
  if pg_temp.libros() <> n then raise exception 'PRUEBA TLA1 · 3: en «mirar» ha entrado algo.'; end if;

  -- 4 · Encendido.
  perform set_config('request.jwt.claims', adm, true); set local role authenticated;
  g := public.conta_erp10_traida_libros_poner(emp, 'encendido', 'Prueba TLA1'); reset role; perform set_config('request.jwt.claims', srv, true);
  if g->>'texto' not like 'Encendido para los 1 aut%' then raise exception 'PRUEBA TLA1 · 4: %', g; end if;
  foreach t in array array['emitida', 'recibida', 'otro_ingreso', 'otro_gasto', 'bien'] loop
    d := pg_temp.doc(t, 900, 'TLA1 ' || t);
    if public.conta_erp10_traida_libros_vistos(emp, pg_temp.ficha(t, d)) <> jsonb_build_array(pg_temp.clave(t, d)) then raise exception 'PRUEBA TLA1 · 4: % no está listo al encender.', t; end if;
    g := public.conta_erp10_traida_libros_meter(emp, pg_temp.clave(t, d), d, act, array[pg_temp.clave(t, d)]);
    if g->>'estado' <> 'entrado' then raise exception 'PRUEBA TLA1 · 4: % no entra: %', t, g; end if;
    if public.conta_erp10_traida_libros_faltan(emp, array[pg_temp.clave(t, d)]) <> '[]'::jsonb then raise exception 'PRUEBA TLA1 · 4: % sigue faltando.', t; end if;
    begin perform public.conta_erp10_traida_libros_meter(emp, pg_temp.clave(t, d), d, act, '{}'); raise exception 'PRUEBA TLA1 · 4: % se mete dos veces.', t; exception when check_violation then null; end;
  end loop;
  select count(*) into n from public.supplier_invoice where company_id = emp and grand_total = 121;
  if n <> 1 or (select count(*) from public.conta_estimacion_emitida where company_id = emp and total = 121) <> 1 or (select count(*) from public.conta_otro_movimiento where company_id = emp) <> 2
     or (select count(*) from public.conta_estimacion_bien where company_id = emp) <> 1 then raise exception 'PRUEBA TLA1 · 4: no ha entrado una de cada.'; end if;
  if nullif(current_setting('sumied.alta_bloque_empresa', true), '') is not null then raise exception 'PRUEBA TLA1 · 4: el pase se queda puesto.'; end if;
  -- El botón, después: nada nuevo.
  n := pg_temp.libros();
  perform set_config('request.jwt.claims', adm, true); set local role authenticated;
  g := public.conta_estimacion_traer_erp10(emp, jsonb_build_array(pg_temp.doc('recibida', 900, 'TLA1 recibida')), jsonb_build_array(pg_temp.doc('otro_gasto', 900, 'TLA1 otro_gasto')), act, false, 'Prueba');
  g := public.conta_estimacion_traer_erp10_ingresos(emp, jsonb_build_array(pg_temp.doc('emitida', 900, 'TLA1 emitida')), jsonb_build_array(pg_temp.doc('otro_ingreso', 900, 'TLA1 otro_ingreso')), act, false, 'Prueba');
  reset role; perform set_config('request.jwt.claims', srv, true);
  if pg_temp.libros() <> n then raise exception 'PRUEBA TLA1 · 4: el botón duplica lo que entró solo.'; end if;

  -- 5 · Duplicados. a) La que Sumied mandó a ERP10 (vínculo): no falta.
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (a, emp, 'S-950', h, 'B00000000', 50, 10.5, 60.5, 'aprobada', 'invoice') returning id into v_inv;
  insert into public.conta_erp10_vinculo (account_id, company_id, modo, clase, doc_tabla, doc_id, ejercicio, actividad, numero, origen, estado) values (a, emp, 'estimacion', 'recibida', 'supplier_invoice', v_inv, an, 1, 950, 'sumied', 'vinculado');
  if public.conta_erp10_traida_libros_faltan(emp, array[format('recibida|%s|1|950', an)]) <> '[]'::jsonb then raise exception 'PRUEBA TLA1 · 5a: la que salió de Sumied parece ajena.'; end if;
  -- b) La que Sumied tiene sin vínculo, igual: se casa, y sigue habiendo una.
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (a, emp, 'S-951', h, 'B00000000', 60, 12.6, 72.6, 'aprobada', 'invoice') returning id into v_inv;
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 951, 'S-951', 60));
  if g->>'estado' <> 'entrado' or (select count(*) from public.supplier_invoice where company_id = emp and grand_total = 72.6) <> 1 then raise exception 'PRUEBA TLA1 · 5b: %', g; end if;
  -- c) El mismo número y proveedor, con otro importe.
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (a, emp, 'S-952', h, 'B00000000', 70, 14.7, 84.7, 'aprobada', 'invoice');
  n := pg_temp.libros();
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 952, 'S-952', 71));
  if g->>'estado' <> 'retenido' or g->>'motivo' not like 'Se parece a la factura recibida S-952%' then raise exception 'PRUEBA TLA1 · 5c: %', g; end if;
  -- d) La 900, que en ERP10 ahora es la 953.
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 953, 'TLA1 recibida'));
  if g->>'estado' <> 'retenido' or g->>'motivo' not like '%n.º 900 de ERP10%' then raise exception 'PRUEBA TLA1 · 5d: %', g; end if;
  g := pg_temp.pasa('emitida', pg_temp.doc('emitida', 953, 'TLA1 emitida'));
  if g->>'estado' <> 'retenido' or g->>'motivo' not like '%n.º 900 de ERP10%' then raise exception 'PRUEBA TLA1 · 5d, emitida: %', g; end if;
  g := pg_temp.pasa('otro_gasto', pg_temp.doc('otro_gasto', 953, 'TLA1 otro_gasto'));
  if g->>'estado' <> 'retenido' then raise exception 'PRUEBA TLA1 · 5d, otro gasto: %', g; end if;
  g := pg_temp.pasa('bien', pg_temp.doc('bien', 953, 'TLA1 bien'));
  if g->>'estado' <> 'retenido' then raise exception 'PRUEBA TLA1 · 5d, bien: %', g; end if;
  if pg_temp.libros() <> n then raise exception 'PRUEBA TLA1 · 5: ha entrado algo de lo apartado.'; end if;
  -- e) Otro gasto igual que el 900, los dos vivos en ERP10: son dos.
  g := pg_temp.pasa('otro_gasto', pg_temp.doc('otro_gasto', 954, 'TLA1 otro_gasto'), array[format('otro_gasto|%s|1|900', an)]);
  if g->>'estado' <> 'entrado' or (select count(*) from public.conta_otro_movimiento where company_id = emp and tipo = 'gasto') <> 2 then raise exception 'PRUEBA TLA1 · 5e: %', g; end if;
  -- f) Uno apuntado a mano en Sumied, el mismo día y por lo mismo, en otro grupo.
  insert into public.conta_otro_movimiento (account_id, company_id, tipo, ejercicio, numero, fecha) values (a, emp, 'gasto', an, 7001, h) returning id into v_inv;
  insert into public.conta_otro_movimiento_linea (movimiento_id, account_id, posicion, grupo, concepto, importe) values (v_inv, a, 1, '20', 'x', 33);
  g := pg_temp.pasa('otro_gasto', pg_temp.doc('otro_gasto', 958, 'x', 33));
  if g->>'estado' <> 'retenido' or g->>'motivo' not like '%a mano en Sumied%' then raise exception 'PRUEBA TLA1 · 5f: %', g; end if;
  -- g) Mientras Sumied manda una emitida a ERP10, ninguna emitida entra.
  insert into public.customer_invoice (account_id, company_id) values (a, emp) returning id into v_inv;
  insert into public.conta_erp10_libro_cola (invoice_id, account_id, company_id, estado) values (v_inv, a, emp, 'enviando');
  begin perform pg_temp.pasa('emitida', pg_temp.doc('emitida', 959, '1/959')); raise exception 'PRUEBA TLA1 · 5g: entra una emitida mientras sale otra.'; exception when others then if sqlerrm not like '%no está listo%' then raise; end if; end;
  delete from public.conta_erp10_libro_cola where company_id = emp;
  -- h) Lo leído no es lo que dice su clave.
  begin perform public.conta_erp10_traida_libros_vistos(emp, pg_temp.ficha('recibida', pg_temp.doc('recibida', 956, 'S-956')));
        update public.conta_erp10_traida_libros_doc set primero_en = now() - interval '9 minutes' where company_id = emp and numero = '956';
        perform public.conta_erp10_traida_libros_meter(emp, format('recibida|%s|1|956', an), pg_temp.doc('recibida', 957, 'S-957'), act, '{}'); raise exception 'PRUEBA TLA1 · 5h: mete otro documento.';
  exception when invalid_parameter_value then null; end;

  -- i) El botón la casaría con la de otro año, o de un trimestre cerrado: no se toca, y se aparta. (El proveedor que numera desde 1 cada año.)
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (a, emp, 'T7', make_date(an - 1, 12, 1), 'B00000000', 200, 42, 242, 'aprobada', 'invoice') returning id into v_inv;
  n := pg_temp.libros();
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 700, 'T7', 200));
  if g->>'estado' <> 'retenido' or g->>'motivo' not like '%mismo total, pero del 01/12/%' or pg_temp.libros() <> n or exists (select 1 from public.conta_estimacion_grupo where documento_id = v_inv) then raise exception 'PRUEBA TLA1 · 5i: %', g; end if;
  -- j) Un gasto que Sumied mandó a ERP10 (n.º 10, vivo) y otro igual allí (n.º 11): no se casan en uno.
  insert into public.conta_otro_movimiento (account_id, company_id, tipo, ejercicio, numero, fecha) values (a, emp, 'gasto', an, 7002, h) returning id into v_inv;
  insert into public.conta_otro_movimiento_linea (movimiento_id, account_id, posicion, grupo, concepto, importe) values (v_inv, a, 1, '14', 'TAXI', 20);
  insert into public.conta_erp10_vinculo (account_id, company_id, modo, clase, doc_tabla, doc_id, ejercicio, actividad, numero, origen, estado) values (a, emp, 'estimacion', 'otro_gasto', 'conta_otro_movimiento', v_inv, an, 1, 10, 'sumied', 'vinculado');
  g := pg_temp.pasa('otro_gasto', pg_temp.doc('otro_gasto', 11, 'TAXI', 20), array[format('otro_gasto|%s|1|10', an)]);
  if g->>'estado' <> 'retenido' or g->>'motivo' not like 'Es igual que la n.º 10 de ERP10%' then raise exception 'PRUEBA TLA1 · 5j: %', g; end if;
  -- k) Una del PDF y dos iguales en ERP10: la primera se casa, la segunda se aparta.
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind) values (a, emp, 'K-71', h, 'B00000000', 71, 14.91, 85.91, 'aprobada', 'invoice');
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 71, 'K-71', 71));
  if g->>'estado' <> 'entrado' then raise exception 'PRUEBA TLA1 · 5k: %', g; end if;
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 72, 'K-71', 71), array[format('recibida|%s|1|71', an)]);
  if g->>'estado' <> 'retenido' then raise exception 'PRUEBA TLA1 · 5k, la segunda: %', g; end if;
  -- l) Lo que el botón no ve: sin NIF en ERP10; el abono sin proveedor; la que Sumied tiene sin total; la de número largo que cambió de número allí.
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind) values
    (a, emp, 'L-1', h, 'B00000000', 81, 17.01, 98.01, 'aprobada', 'invoice'), (a, emp, 'L-2', h, 'B00000000', 82, 17.22, 99.22, 'aprobada', 'invoice'), (a, emp, 'L-3', h, 'B00000000', null, null, null, 'aprobada', 'invoice');
  insert into public.supplier_invoice (account_id, company_id, invoice_number, invoice_date, issuer_tax_id, tax_base_total, tax_total, grand_total, status, doc_kind)
  values (a, emp, 'ES-LARGO-B000000000064711874', h, 'B00000000', 84, 17.64, 101.64, 'aprobada', 'invoice') returning id into v_inv;
  insert into public.conta_erp10_vinculo (account_id, company_id, modo, clase, doc_tabla, doc_id, ejercicio, actividad, numero, origen, estado) values (a, emp, 'estimacion', 'recibida', 'supplier_invoice', v_inv, an, 1, 840, 'sumied', 'vinculado');
  n := pg_temp.libros();
  foreach d in array array[pg_temp.doc('recibida', 81, 'L-1', 81, null, ''), pg_temp.doc('recibida', 82, 'L-2', -82), pg_temp.doc('recibida', 83, 'L-3', 83), pg_temp.doc('recibida', 84, 'B000000000064711874', 84)] loop
    g := pg_temp.pasa('recibida', d);
    if g->>'estado' <> 'retenido' or (g->>'motivo' not like 'Se parece a%' and g->>'motivo' not like '%le han cambiado el número.') then raise exception 'PRUEBA TLA1 · 5l, n.º %: %', d->>'numero', g; end if;
  end loop;
  if pg_temp.libros() <> n then raise exception 'PRUEBA TLA1 · 5l: ha entrado algo de lo apartado.'; end if;
  -- m) Otra factura del mismo proveedor, sin nada que ver: entra.
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 85, 'M-85', 850));
  if g->>'estado' <> 'entrado' then raise exception 'PRUEBA TLA1 · 5m: %', g; end if;
  -- n) El bien que salió de Sumied, con su código, es el mismo y no vuelve a faltar; el que entró solo y alguien quitó, no vuelve a entrar.
  insert into public.conta_estimacion_bien (account_id, company_id, codigo, descripcion, precio, fecha_funcionamiento, origen) values (a, emp, 77, 'DE SUMIED', 770, h, 'sumied');
  g := pg_temp.pasa('bien', pg_temp.doc('bien', 77, 'DE SUMIED', 770));
  if g->>'estado' <> 'resuelto' or public.conta_erp10_traida_libros_faltan(emp, array['bien|0|0|77']) <> '[]'::jsonb then raise exception 'PRUEBA TLA1 · 5n: %', g; end if;
  g := pg_temp.pasa('bien', pg_temp.doc('bien', 78, 'OTRO BIEN', 780));
  if g->>'estado' <> 'entrado' then raise exception 'PRUEBA TLA1 · 5n, el 78: %', g; end if;
  delete from public.conta_estimacion_bien where company_id = emp and codigo = 78;
  g := pg_temp.pasa('bien', pg_temp.doc('bien', 78, 'OTRO BIEN', 780));
  if g->>'estado' <> 'retenido' or g->>'motivo' not like 'Entró solo el%' then raise exception 'PRUEBA TLA1 · 5n, quitado: %', g; end if;
  -- o) «No hace falta»: solo un administrador; no vuelve a probarse ni sale en la lista.
  perform set_config('request.jwt.claims', otro, true); set local role authenticated;
  begin perform public.conta_erp10_traida_libros_descartar(emp, 'bien|0|0|78'); raise exception 'PRUEBA TLA1 · 5o: uno de fuera descarta.'; exception when sqlstate 'P0002' or insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', adm, true);
  perform public.conta_erp10_traida_libros_descartar(emp, 'bien|0|0|78', 'Prueba');
  g := public.conta_erp10_traida_libros_ver(emp); reset role; perform set_config('request.jwt.claims', srv, true);
  if g->'retenidos' @> '[{"clave":"bien|0|0|78"}]' or not (g->>'se_mira')::boolean then raise exception 'PRUEBA TLA1 · 5o: %', g; end if;
  if public.conta_erp10_traida_libros_vistos(emp, pg_temp.ficha('bien', pg_temp.doc('bien', 78, 'OTRO BIEN', 780))) <> '[]'::jsonb or (select estado from public.conta_erp10_traida_libros_doc where company_id = emp and clave = 'bien|0|0|78') <> 'descartado' then
    raise exception 'PRUEBA TLA1 · 5o: lo descartado vuelve.'; end if;
  -- p) Los mismos casos en «mirar»: se dicen igual, y no se escribe.
  update public.conta_erp10_traida_libros_cuenta set modo = 'mirar' where account_id = a;
  update public.conta_erp10_traida_libros_doc set mirado_en = null where company_id = emp and clave in (format('recibida|%s|1|700', an), format('otro_gasto|%s|1|11', an));
  n := pg_temp.libros();
  if public.conta_erp10_traida_libros_meter(emp, format('recibida|%s|1|700', an), pg_temp.doc('recibida', 700, 'T7', 200), act, '{}')->>'estado' <> 'retenido'
     or public.conta_erp10_traida_libros_meter(emp, format('otro_gasto|%s|1|11', an), pg_temp.doc('otro_gasto', 11, 'TAXI', 20), act, '{}')->>'estado' <> 'retenido' or pg_temp.libros() <> n then raise exception 'PRUEBA TLA1 · 5p: «mirar» no los ve.'; end if;
  update public.conta_erp10_traida_libros_cuenta set modo = 'encendido' where account_id = a;

  -- 6 · Lo presentado.
  if public._conta_traida_libros_presentado(emp, h) is not null then raise exception 'PRUEBA TLA1 · 6: hoy parece presentado: %', public._conta_traida_libros_presentado(emp, h); end if;
  if public._conta_traida_libros_presentado(emp, '2025-12-31', '2026-01-02') is null or public._conta_traida_libros_presentado(emp, '2026-03-31', '2026-04-21') is null
     or public._conta_traida_libros_presentado(emp, '2026-03-31', '2026-04-20') is not null or public._conta_traida_libros_presentado(emp, '2026-12-31', '2027-01-30') is not null
     or public._conta_traida_libros_presentado(emp, '2026-12-31', '2027-01-31') is null then raise exception 'PRUEBA TLA1 · 6: el plazo no se mira bien.'; end if;
  insert into public.conta_modelo_fraccionado (account_id, company_id, modelo, ejercicio, trimestre, estado, casillas, presentado_el, presentado_en) values (a, emp, '130', an, extract(quarter from h)::int, 'presentado', '{}', h, now());
  n := pg_temp.libros();
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 960, 'S-960', 80));
  if g->>'estado' <> 'retenido' or g->>'motivo' not like 'El 130 del%ya está presentado.' or pg_temp.libros() <> n then raise exception 'PRUEBA TLA1 · 6: %', g; end if;
  delete from public.conta_modelo_fraccionado where company_id = emp;

  -- 7 · El ritmo y las firmas.
  g := public.conta_erp10_traida_libros_reservar();
  if g->>'company_id' <> emp::text or not (g->>'entera')::boolean or g->>'modo' <> 'encendido' then raise exception 'PRUEBA TLA1 · 7: reserva %', g; end if;
  if public.conta_erp10_traida_libros_reservar() is not null then raise exception 'PRUEBA TLA1 · 7: se reserva dos veces.'; end if;
  perform public.conta_erp10_traida_libros_vistos(emp, pg_temp.ficha('emitida', pg_temp.doc('emitida', 970, '1/970')));
  perform public.conta_erp10_traida_libros_acabar(emp, null, array['emitida|' || an, 'recibida|' || an], array[format('emitida|%s|1|970', an), format('recibida|%s|1|952', an)], jsonb_build_object('emitida|' || an, '2/970', 'recibida|' || an, '9/960'), true);
  select firmas into g from public.conta_erp10_traida_libros where company_id = emp;
  if g <> jsonb_build_object('recibida|' || an, '9/960') then raise exception 'PRUEBA TLA1 · 7: con algo esperando se guarda la firma: %', g; end if;
  -- Lo que esperaba de un ejercicio que ya no se mira se dice, no se queda esperando.
  insert into public.conta_erp10_traida_libros_doc (company_id, account_id, clave, tipo, numero) values (emp, a, 'recibida|2020|1|1', 'recibida', '1');
  perform public.conta_erp10_traida_libros_acabar(emp, p_sin_leer => jsonb_build_object('bien|0', 2));
  if (select estado from public.conta_erp10_traida_libros_doc where company_id = emp and clave = 'recibida|2020|1|1') <> 'retenido' then raise exception 'PRUEBA TLA1 · 7: lo de 2020 sigue esperando.'; end if;
  delete from public.conta_erp10_traida_libros_doc where company_id = emp and clave = 'recibida|2020|1|1';
  -- La 953 y la 960 ya no las da ERP10: resueltas. La 952 sigue apartada.
  if exists (select 1 from public.conta_erp10_traida_libros_doc where company_id = emp and tipo = 'recibida' and numero in ('953', '960') and estado <> 'resuelto')
     or (select estado from public.conta_erp10_traida_libros_doc where company_id = emp and tipo = 'recibida' and numero = '952') <> 'retenido' then raise exception 'PRUEBA TLA1 · 7: lo que deja de faltar.'; end if;
  update public.conta_erp10_traida_libros set ultima_en = now() - interval '7 minutes' where company_id = emp;
  if exists (select 1 from public._conta_traida_libros_toca()) then raise exception 'PRUEBA TLA1 · 7: toca a los siete minutos.'; end if;
  update public.conta_erp10_traida_libros set ultima_en = now() - interval '9 minutes' where company_id = emp;
  if not exists (select 1 from public._conta_traida_libros_toca()) then raise exception 'PRUEBA TLA1 · 7: lo que espera no toca a los nueve.'; end if;
  update public.conta_erp10_traida_libros set fallos = 3, ultima_en = now() - interval '70 minutes' where company_id = emp;
  if exists (select 1 from public._conta_traida_libros_toca()) then raise exception 'PRUEBA TLA1 · 7: con tres fallos vuelve antes de 80 minutos.'; end if;
  perform public.conta_erp10_traida_libros_acabar(emp, 'ERP10 contesta 500.');
  if (select fallos from public.conta_erp10_traida_libros where company_id = emp) <> 3 then raise exception 'PRUEBA TLA1 · 7: el fallo se olvida.'; end if;

  -- 8 · El correo.
  update public.conta_erp10_traida_libros_doc set retenido_en = now() - interval '2 hours' where company_id = emp and estado = 'retenido';
  select sum(importe) into g from public.conta_erp10_traida_libros_doc where company_id = emp and estado = 'retenido';
  d := public.conta_erp10_traida_libros_avisar();
  if not (d->>'enviado')::boolean or (d->>'importe')::numeric <> (g #>> '{}')::numeric or (d->>'documentos')::int <> (select count(*) from public.conta_erp10_traida_libros_doc where company_id = emp and estado = 'retenido') then raise exception 'PRUEBA TLA1 · 8: % (%)', d, g; end if;
  if (public.conta_erp10_traida_libros_avisar()->>'enviado')::boolean then raise exception 'PRUEBA TLA1 · 8: el correo se repite.'; end if;
  -- Apagado: ni se mira ni se mete.
  update public.conta_erp10_traida_libros_cuenta set modo = 'apagado' where account_id = a;
  if public.conta_erp10_traida_libros_reservar() is not null then raise exception 'PRUEBA TLA1 · 8: apagado, y mira.'; end if;
  begin perform public.conta_erp10_traida_libros_vistos(emp, '[]'); raise exception 'PRUEBA TLA1 · 8: apagado, y apunta.'; exception when check_violation then null; end;
  raise notice 'PRUEBA TLA1: en verde (1 a 8).';
end $$;

-- 9 · La vuelta atrás.
\i supabase/vuelta-atras/20261223T0010_a0ulh1_tla1_traida_libros.down.sql
do $$ begin
  if exists (select 1 from pg_proc where proname like '%traida_libros%') or to_regclass('public.conta_erp10_traida_libros_doc') is not null then raise exception 'PRUEBA TLA1 · 9: queda algo.'; end if;
  if (select count(*) from public.conta_estimacion_erp10 where company_id = 'c0e2a1a1-0000-4000-8000-0000000000e1') = 0 then raise exception 'PRUEBA TLA1 · 9: se ha llevado lo traído.'; end if;
  raise notice 'PRUEBA TLA1: en verde (9).';
end $$;
rollback;

-- supabase/staging/sql/20261225_37z6yz_sub1_subida_sola_sin_duplicar_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261225T0200 (SUB1), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- Dos autónomos INVENTADOS en la gestoría de ejemplo del núcleo. «Nunca duplicar», en los dos sentidos:
--   1. De Cegid a Sumied: la tecleada con el número corto (o con la fecha por número) se casa con la de Sumied y no entra otra.
--   2. De Cegid a Sumied: lo que deja duda se aparta (dos candidatas, otro proveedor, otro importe, un gasto igual, la que Sumied ya subió).
--   3. De Cegid a Sumied: lo que es otra (la cuota del mes siguiente) entra.
--   4. De Sumied a Cegid: solo con Cegid recién leído, y nada que se parezca a algo de allí.
--   5. Encender: con lo que falta, no; con todo, desde el 01/10/2026; al que una persona se la apaga, no; con «todos», también el nuevo.
--   6. Quién puede. Y la vuelta atrás.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA SUB1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
\i supabase/migrations/20261225T0200_37z6yz_sub1_subida_sola_sin_duplicar.sql
\i supabase/migrations/20261225T0200_37z6yz_sub1_subida_sola_sin_duplicar.sql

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
declare emp constant uuid := 'c0e2b2b2-0000-4000-8000-0000000000e1'; k text := pg_temp.clave(p_tipo, d); f jsonb := pg_temp.ficha(p_tipo, d);
begin
  if public.conta_erp10_traida_libros_faltan(emp, array[k]) <> jsonb_build_array(k) then raise exception 'PRUEBA SUB1: % no falta.', k; end if;
  if public.conta_erp10_traida_libros_vistos(emp, f) <> '[]'::jsonb then raise exception 'PRUEBA SUB1: % entra la primera vez que se ve.', k; end if;
  update public.conta_erp10_traida_libros_doc set primero_en = now() - interval '9 minutes' where company_id = emp and clave = k;
  if public.conta_erp10_traida_libros_vistos(emp, f) <> jsonb_build_array(k) then raise exception 'PRUEBA SUB1: % no está listo a los nueve minutos.', k; end if;
  return public.conta_erp10_traida_libros_meter(emp, k, d, '[{"numero":1,"actividad_id":"c0e2b2b2-0000-4000-8000-0000000000a1"}]', p_vistos || k);
end $f$;
-- Una recibida guardada en Sumied hace tres horas, con su grupo y su número del libro. Devuelve su id.
create function pg_temp.sumied(p_n int, p_numero text, p_total numeric, p_fecha date, p_nif text default 'B00000000') returns uuid language plpgsql as $f$
declare emp constant uuid := 'c0e2b2b2-0000-4000-8000-0000000000e1'; a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v uuid := ('c0e2b2b2-0000-4000-8000-0000000f' || lpad(p_n::text, 4, '0'))::uuid;
begin
  insert into public.supplier_invoice (id, account_id, company_id, doc_kind, invoice_number, invoice_date, status, source, grand_total, tax_base_total, tax_total, needs_review, vat_non_deductible, issuer_name, issuer_tax_id, raw_document_url)
  values (v, a, emp, case when p_total < 0 then 'credit_note' else 'invoice' end, p_numero, p_fecha, 'aprobada', 'ocr', p_total, p_total, 0, false, false, 'Proveedor Inventado', p_nif, 'inventado/' || p_n || '.pdf');
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero, cambiado_en) values (a, emp, 'recibida', v, '14', p_n, now())
  on conflict (documento, documento_id) do update set grupo = '14', numero = excluded.numero;
  set local session_replication_role = replica;
  update public.supplier_invoice set created_at = now() - interval '3 hours', updated_at = now() - interval '3 hours' where id = v;
  update public.conta_estimacion_grupo set cambiado_en = now() - interval '3 hours', numero = p_n where documento_id = v;
  set local session_replication_role = origin;
  return v;
end $f$;
create function pg_temp.salen() returns text language sql as $f$
  select coalesce(string_agg(si.invoice_number, '|' order by si.invoice_number), 'nada') from public.conta_erp10_recibidas_pendientes(50) p join public.supplier_invoice si on si.id = p.invoice_id where p.company_id = 'c0e2b2b2-0000-4000-8000-0000000000e1' $f$;
create function pg_temp.espera(p_paso text, p_es text, p_que text) returns void language plpgsql as $f$
begin
  if p_es is null or p_es not like p_que then raise exception 'PRUEBA SUB1 · %: sale «%», y se esperaba «%».', p_paso, p_es, p_que; end if;
  raise notice 'PRUEBA SUB1 · %. OK', p_paso;
end $f$;
create function pg_temp.unida(p_clave text) returns text language sql as $f$
  select coalesce((select i.invoice_number || ' ' || k.como from public.conta_estimacion_erp10 k join public.supplier_invoice i on i.id = k.documento_id
     where k.company_id = 'c0e2b2b2-0000-4000-8000-0000000000e1' and concat_ws('|', k.tipo, k.ejercicio, k.actividad, k.numero) = p_clave), 'sin unir') $f$;

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e2b2b2-0000-4000-8000-0000000000e1'; dos constant uuid := 'c0e2b2b2-0000-4000-8000-0000000000e2';
  h constant date := pg_temp.hoy(); y constant text := extract(year from h)::text; g jsonb; d jsonb; n bigint; v uuid; t text; v_lote uuid; v_item uuid;
begin
  delete from public.conta_erp10_traida_libros_cuenta;
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active) values
    (emp, a, 'AUTONOMO DE PRUEBA SUB1', '00000000T', 'nif_es', 'self_employed', true), (dos, a, 'AUTONOMO DOS DE PRUEBA SUB1', '00000001R', 'nif_es', 'self_employed', true);
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (emp, a, 'directa_simplificada'), (dos, a, 'directa_simplificada');
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, erp10_number, started_on, income_group, expense_group) values
    ('c0e2b2b2-0000-4000-8000-0000000000a1', a, emp, 'professional', 'ACTIVIDAD DE PRUEBA SUB1', true, 1, '2020-01-01', '01', '14'), ('c0e2b2b2-0000-4000-8000-0000000000a2', a, dos, 'professional', 'ACTIVIDAD DOS SUB1', true, 3, '2020-01-01', '01', '14');
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde) values (emp, a, true, '99001', 8, h), (dos, a, false, '99002', 8, h);
  insert into public.conta_erp10_traida_libros_cuenta (account_id, modo) values (a, 'encendido');
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- 1 · Se casan solas.
  perform pg_temp.sumied(1, 'AP26014229', 121, h);
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 501, '4229'));
  perform pg_temp.espera('1 · la tecleada con sus últimas cifras se casa', concat_ws(' ', g->>'estado', pg_temp.unida('recibida|' || y || '|1|501')), 'entrado AP26014229 %');
  perform pg_temp.sumied(2, 'INV-0442', 242, h - 10);
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 502, '0442', 200, h));
  perform pg_temp.espera('1 · y con diez días de diferencia', concat_ws(' ', g->>'estado', pg_temp.unida('recibida|' || y || '|1|502')), 'entrado INV-0442 %');
  perform pg_temp.sumied(3, 'ZZ-2026-0009911', 363, h);
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 503, '151226', 300));
  perform pg_temp.espera('1 · la que lleva la fecha por número, del mismo día', concat_ws(' ', g->>'estado', pg_temp.unida('recibida|' || y || '|1|503')), 'entrado ZZ-2026-0009911 %');
  -- La que aún está por revisar en Sumied (sin guardar en los libros): se guarda con lo de Cegid (la pasada de REV1 la da por aprobada después).
  v := pg_temp.sumied(10, '05092-56903986', 11.99, h); delete from public.conta_estimacion_grupo where documento_id = v; update public.supplier_invoice set status = 'en_revision', needs_review = true where id = v;
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 509, '3986', 9.91) || '{"total": 11.99}');
  perform pg_temp.espera('1 · la que estaba por revisar se guarda con lo de Cegid', concat_ws(' ', g->>'estado', pg_temp.unida('recibida|' || y || '|1|509'), (select i.status || ' ' || gr.grupo from public.supplier_invoice i join public.conta_estimacion_grupo gr on gr.documento_id = i.id where i.id = v)), 'entrado 05092-56903986 casada % 14');
  select count(*) into n from public.supplier_invoice where company_id = emp;
  perform pg_temp.espera('1 · y no ha entrado ninguna otra', n::text, '4');
  perform pg_temp.espera('1 · la de Sumied sigue como estaba', (select concat_ws(' ', invoice_number, grand_total, source, status) from public.supplier_invoice where company_id = emp and invoice_number = 'AP26014229'), 'AP26014229 121% ocr aprobada');

  -- 2 · Con duda, se aparta.
  perform pg_temp.sumied(4, 'AA-77001', 484, h); perform pg_temp.sumied(5, 'BB-77001', 484, h);
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 504, '7001', 400));
  perform pg_temp.espera('2 · dos candidatas', concat_ws(' ', g->>'estado', g->>'motivo'), 'retenido Se parece a la factura recibida %77001%');
  perform pg_temp.sumied(6, 'CC-1000001', 605, h, 'B11111111');
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 505, 'OTRO-555', 500));
  perform pg_temp.espera('2 · el mismo día e importe con otro proveedor', concat_ws(' ', g->>'estado', g->>'motivo'), 'retenido Se parece a la factura recibida CC-1000001%otro proveedor%');
  perform pg_temp.sumied(7, 'DD-2000002', 726, h);
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 506, '00002', 610));
  perform pg_temp.espera('2 · el número corto con otro importe', concat_ws(' ', g->>'estado', g->>'motivo'), 'retenido Se parece a%DD-2000002%');
  perform pg_temp.sumied(8, 'EE-3000003', 847, h);
  g := pg_temp.pasa('otro_gasto', pg_temp.doc('otro_gasto', 507, 'GASTO', 847, h - 1));
  perform pg_temp.espera('2 · metida como otro gasto', concat_ws(' ', g->>'estado', g->>'motivo'), 'retenido Se parece a%EE-3000003%');
  v := pg_temp.sumied(9, 'FF-4000004', 968, h);
  perform public.conta_erp10_vinculo_apuntar(emp, 'estimacion', 'recibida', 'supplier_invoice', v, 'sumied', y::int, null, 1, 900);
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 508, '0004', 800), array['recibida|' || y || '|1|900']);
  perform pg_temp.espera('2 · la que Sumied ya subió, tecleada otra vez', concat_ws(' ', g->>'estado', g->>'motivo'), 'retenido Está dos veces en ERP10: la subió Sumied con el n.º 900 %Borra allí la n.º 508.');
  if public.conta_erp10_traida_libros_faltan(emp, array['recibida|' || y || '|1|900']) <> '[]'::jsonb then raise exception 'PRUEBA SUB1 · 2: la que subió Sumied vuelve a entrar.'; end if;
  select count(*) into n from public.supplier_invoice where company_id = emp;
  perform pg_temp.espera('2 · no ha entrado ninguna', n::text, '10');

  -- 3 · La que es otra, entra.
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 510, 'CUOTA-2026-0010', 70, h - 30));
  g := pg_temp.pasa('recibida', pg_temp.doc('recibida', 511, 'CUOTA-2026-0011', 70, h));
  perform pg_temp.espera('3 · la cuota del mes siguiente entra', concat_ws(' ', g->>'estado', pg_temp.unida('recibida|' || y || '|1|511')), 'entrado CUOTA-2026-0011 nueva');

  -- 4 · De Sumied a Cegid.
  delete from public.conta_erp10_libro_ingresos where company_id = emp;
  insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo, actividad) values (emp, a, 'libro_ingresos', 1);
  update public.conta_erp10_salida_empresa set recibidas_solas = true, desde = '2026-10-01' where company_id = emp;
  insert into public.account_connector (account_id, connector_id, scope, company_id, status, external_account_id)
    select a, k.id, 'company', x.c, 'connected', x.cod from public.connector k, (values (emp, '99001'), (dos, '99002')) x(c, cod) where k.code = 'erp10';
  perform pg_temp.sumied(20, 'GG-5000005', 55.55, h); perform pg_temp.sumied(21, 'CUOTA-2026-0012', 84.70, h - 2);
  delete from public.conta_erp10_traida_libros where company_id = emp;
  perform pg_temp.espera('4 · sin leer Cegid, no sale nada', pg_temp.salen(), 'nada');
  insert into public.conta_erp10_traida_libros (company_id, account_id, ultima_bien_en, entera_en) values (emp, a, now() - interval '4 hours', now());
  perform pg_temp.espera('4 · leído hace cuatro horas, tampoco', pg_temp.salen(), 'nada');
  update public.conta_erp10_traida_libros set ultima_bien_en = now() - interval '1 hour', sin_leer = jsonb_build_object('recibida|' || y, 1) where company_id = emp;
  perform pg_temp.espera('4 · con algo allí que no se sabe leer, tampoco', pg_temp.salen(), 'nada');
  update public.conta_erp10_traida_libros set sin_leer = '{}' where company_id = emp;
  -- Las que tienen algo parecido apartado (4, 5, 6, 7 y 8) no salen; la nueva y la cuota de este mes, sí.
  perform pg_temp.espera('4 · leído, salen las dos limpias', pg_temp.salen(), 'CUOTA-2026-0012|GG-5000005');
  update public.conta_erp10_traida_libros_doc set estado = 'descartado' where company_id = emp and estado = 'retenido';
  perform pg_temp.espera('4 · las descartadas siguen contando', pg_temp.salen(), 'CUOTA-2026-0012|GG-5000005');
  insert into public.conta_erp10_traida_libros_doc (company_id, account_id, clave, tipo, numero, fecha, factura, tercero, importe, estado) values (emp, a, 'recibida|' || y || '|1|600', 'recibida', 600, h - 5, 'XX', 'INVENTADO', 55.55, 'espera');
  perform pg_temp.espera('4 · la que alguien acaba de teclear la frena', pg_temp.salen(), 'CUOTA-2026-0012');
  perform pg_temp.espera('4 · y se dice cuál', public._conta_erp10_recibida_duda('c0e2b2b2-0000-4000-8000-0000000f0020'), 'puede ser la XX del %55.55%');
  delete from public.conta_erp10_traida_libros_doc where company_id = emp and clave like '%|600';
  v := pg_temp.sumied(22, '26000001', 121, h);
  update public.supplier_invoice set invoice_number = '014229' where id = v;
  perform pg_temp.espera('4 · una segunda copia de la que ya está allí, no', public._conta_erp10_recibida_duda(v), 'se parece a la AP26014229 %');
  update public.supplier_invoice set not_duplicate_confirmed_at = now() where id = v;
  perform pg_temp.espera('4 · salvo que alguien haya dicho que no es la misma', coalesce(public._conta_erp10_recibida_duda(v), 'nada'), 'nada');
  delete from public.conta_estimacion_grupo where documento_id = v; delete from public.supplier_invoice where id = v;
  v := pg_temp.sumied(23, '000005', 55.55, h); update public.supplier_invoice set created_at = now() + interval '1 second' where id = v;
  perform pg_temp.espera('4 · dos copias por subir: solo la primera', concat_ws(' ', coalesce(public._conta_erp10_recibida_duda('c0e2b2b2-0000-4000-8000-0000000f0020'), 'sube'), public._conta_erp10_recibida_duda(v)), 'sube se parece a la GG-5000005 %los libros de Sumied%');
  delete from public.conta_estimacion_grupo where documento_id = v; delete from public.supplier_invoice where id = v;
  insert into public.conta_erp10_recibida_cola (invoice_id, account_id, company_id, estado, intentos, cambiado_en) values ('c0e2b2b2-0000-4000-8000-0000000f0020', a, emp, 'parada', 1, now() - interval '2 days');
  perform pg_temp.espera('4 · la parada vuelve como nueva, no como cortada', (select reintento::text from public.conta_erp10_recibidas_pendientes(50) where invoice_id = 'c0e2b2b2-0000-4000-8000-0000000f0020'), 'false');
  update public.conta_erp10_recibida_cola set estado = 'fallo';
  perform pg_temp.espera('4 · la que se cortó, sí', (select reintento::text from public.conta_erp10_recibidas_pendientes(50) where invoice_id = 'c0e2b2b2-0000-4000-8000-0000000f0020'), 'true');
  delete from public.conta_erp10_recibida_cola;

  -- 5 · Encender.
  perform pg_temp.espera('5 · sin elegir, no se enciende', public.conta_erp10_subida_repasar()::text, '%"esperan": 0%"encendidas": 0%');
  update public.conta_erp10_salida_empresa set subida_elegida = true where company_id = dos;
  perform pg_temp.espera('5 · con la salida apagada por una persona', public.conta_erp10_subida_repasar()::text, '%Tiene apagada la salida a ERP10%');
  insert into public.conta_alta_bloque (account_id, n_items, ok_por, ok_por_nombre, ok_texto) values (a, 1, 'c0e20000-0000-4000-8000-0000000000e1', 'Prueba', 'Prueba') returning id into v_lote;
  insert into public.conta_alta_bloque_item (lote_id, account_id, codigo, orden, regimen, leido_en, company_id, estado, alta_en) values (v_lote, a, '99002', 1, 'simplificada', now(), dos, 'en_prueba', now()) returning id into v_item;
  update public.conta_erp10_salida_empresa set en_prueba_item = v_item, libro_sola = true where company_id = dos;
  perform pg_temp.espera('5 · elegido, pero sin leer su Cegid', public.conta_erp10_subida_repasar()::text, '%No consta leído entero su ERP10%');
  insert into public.conta_erp10_traida_libros (company_id, account_id, ultima_bien_en, entera_en) values (dos, a, now(), now());
  insert into public.conta_erp10_traida_libros_doc (company_id, account_id, clave, tipo, numero, fecha, factura, tercero, importe, estado) values (dos, a, 'recibida|' || y || '|3|1', 'recibida', 1, h, 'XX', 'INVENTADO', 1, 'espera');
  perform pg_temp.espera('5 · con algo de allí sin entrar', public.conta_erp10_subida_repasar()::text, '%aún no ha entrado en Sumied%');
  delete from public.conta_erp10_traida_libros_doc where company_id = dos;
  perform pg_temp.espera('5 · sin cuadrar', public.conta_erp10_subida_repasar()::text, '%Todavía no se ha cuadrado con ERP10%');
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, ejercicios, niveles, libros, estado, diferencias) values (a, dos, h, 'noche', array[2026], array[1], array['recibida'], 'no_cuadra', 2) returning id into v;
  insert into public.conta_erp10_cuadre_diferencia (account_id, company_id, clave, nivel, libro, ejercicio, trimestre, campo, gravedad, vista_desde, vista_ultima, pasada_id) values (a, dos, 'x1', 1, 'recibida', 2026, 4, 'sin_numero', 1, h, h, v), (a, dos, 'x2', 1, 'recibida', 2026, 4, 'total', 1, h, h, v), (a, dos, 'x3', 1, 'recibida', 2026, 2, 'total', 1, h, h, v);
  perform pg_temp.espera('5 · con una diferencia del 4.º trimestre', public.conta_erp10_subida_repasar()::text, '%diferencias del 4.º trimestre%');
  update public.conta_erp10_cuadre_diferencia set resuelta_en = h where company_id = dos and clave = 'x2';
  perform pg_temp.espera('5 · con todo, se enciende', public.conta_erp10_subida_repasar()::text, '%"encendidas": 1%');
  perform pg_temp.espera('5 · desde el 01/10/2026 y con su actividad', (select concat_ws(' ', z.encendida, z.recibidas_solas, z.libro_sola, z.desde, m.modo, m.actividad, m.grupos, i.estado, i.cuadre_diferencias) from public.conta_erp10_salida_empresa z join public.conta_erp10_libro_ingresos m using (company_id) join public.conta_alta_bloque_item i on i.id = v_item where z.company_id = dos), 't t f 2026-10-01 libro_ingresos 3 {"*": "01"} en_salida 2');
  perform pg_temp.espera('5 · su Cegid se mira cada media hora', (select cada::text from public._conta_traida_libros_vivas() where company_id = dos), '00:30:00');
  update public.conta_erp10_salida_empresa set recibidas_solas = false where company_id = dos;
  update public.conta_erp10_traida_libros_cuenta set subida = 'todos' where account_id = a;
  perform pg_temp.espera('5 · la que una persona apaga no se vuelve a encender', public.conta_erp10_subida_repasar()::text, '%"encendidas": 0%');
  perform pg_temp.espera('5 · la que ya subía con su libro, como estaba', (select concat_ws(' ', recibidas_solas, recibidas_solas_en is null, desde) from public.conta_erp10_salida_empresa where company_id = emp), 't t 2026-10-01');
  update public.conta_erp10_salida_empresa set recibidas_solas_en = null, encendida = false, subida_elegida = false, desde = h, libro_sola = true, en_prueba_item = v_item where company_id = dos;
  update public.conta_alta_bloque_item set estado = 'en_prueba' where id = v_item;
  delete from public.conta_erp10_libro_ingresos where company_id = dos;
  perform pg_temp.espera('5 · con «todos», el nuevo se enciende sin elegirlo', public.conta_erp10_subida_repasar()::text, '%"encendidas": 1%');
  perform pg_temp.espera('5 · y la segunda vuelta no hace nada', public.conta_erp10_subida_repasar()::text, '%"esperan": 0%"encendidas": 0%');

  -- 6 · Quién.
  foreach t in array array['_conta_traida_libros_la_misma(uuid,text,jsonb)', '_conta_traida_libros_dudosa(uuid,text,jsonb,uuid)', '_conta_erp10_recibida_duda(uuid)', '_conta_erp10_subida_porque_no(uuid)', '_conta_erp10_subida_encender(uuid,text)', 'conta_erp10_subida_repasar()', 'conta_erp10_recibidas_pendientes(integer)'] loop
    if has_function_privilege('authenticated', 'public.' || t, 'execute') or has_function_privilege('anon', 'public.' || t, 'execute') then raise exception 'PRUEBA SUB1 · 6: con sesión se puede llamar a %.', t; end if;
  end loop;
  raise notice 'PRUEBA SUB1 · 6 · con sesión no se llama a nada. OK';
end $$;

\i supabase/vuelta-atras/20261225T0200_37z6yz_sub1_subida_sola_sin_duplicar.down.sql
do $$ begin
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and (prosrc like '%SUB1%' or proname ~ '^(_conta_erp10_subida|conta_erp10_subida|_conta_numero_corto|_conta_erp10_recibida_duda)')) then raise exception 'PRUEBA SUB1 · 6: la vuelta atrás deja algo.'; end if;
  perform pg_temp.espera('6 · el que encendió Sumied, como estaba', (select concat_ws(' ', z.encendida, z.recibidas_solas, z.libro_sola, z.desde = pg_temp.hoy(), i.estado, (select count(*) from public.conta_erp10_libro_ingresos m where m.company_id = z.company_id)) from public.conta_erp10_salida_empresa z join public.conta_alta_bloque_item i on i.id = z.en_prueba_item where z.company_id = 'c0e2b2b2-0000-4000-8000-0000000000e2'), 'f f t t en_prueba 0');
  if exists (select 1 from public.conta_erp10_traida_libros_cuenta where modo = 'encendido') then raise exception 'PRUEBA SUB1 · 6: la vuelta atrás deja algo encendido.'; end if;
  raise notice 'PRUEBA SUB1 · 6 · la vuelta atrás. OK';
end $$;
rollback;

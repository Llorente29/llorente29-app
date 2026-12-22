-- supabase/staging/sql/20261222_fi09qz_esp6_traida_sola_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261222T2330 (ESP6), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- Lo que cambia: public.conta_traer_lo_nuevo_conocidos y public.conta_traer_lo_nuevo (el botón), que llaman ahora a su cuerpo de dentro.
-- En la empresa del núcleo (semilla K02), con el día de inicio el 01/11/2026 y documentos de ERP10 INVENTADOS. Los caminos:
--   1. Quién: sin sesión de la cuenta, el botón no deja; encenderla, solo un administrador; lo de dentro no se llama con sesión.
--   2. El botón, igual que antes: trae, y otra vez lo mismo no entra.
--   3. La primera vez que se ve un documento, espera; pasados ocho minutos, entra solo, entero y validado; y el mes queda leído.
--   4. Contra los duplicados: la emitida y la recibida que Sumied ya tiene, el asiento de Sumied sin salir, y el que cambió de número en ERP10,
--      se apartan con su porqué y no entra nada. Lo que alguien dijo que metió a mano, ni se aparta ni se avisa.
--   5. Dos asientos iguales el mismo día, los dos vivos en ERP10: son dos, y entran los dos.
--   6. Mientras Sumied manda algo a ERP10, no entra nada.
--   7. Lo que no cuadra se aparta; y el pago o el cobro de una factura traída, que llega aparte, baja lo pendiente de la suya y de ninguna otra.
--   8. Lo que ya no falta queda resuelto. El correo dice cuántos y cuánto, y no se repite.
--   9. La vuelta atrás deja el botón como estaba.

-- sin usuario: casi todo lo hace el servicio, que no tiene sesión; el botón y el interruptor (1) sí se prueban como «authenticated», dentro del bloque.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ESP6: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table esp6_antes on commit drop as
  select f.firma, coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261222T2330_fi09qz_esp6_traida_sola' and r.firma = f.firma),
                           md5(pg_get_functiondef(f.firma::regprocedure))) as huella
    from (values ('public.conta_traer_lo_nuevo_conocidos(uuid, date, date)'), ('public.conta_traer_lo_nuevo(uuid, date, date, jsonb, text)')) f(firma);
\i supabase/migrations/20261222T2330_fi09qz_esp6_traida_sola.sql
\i supabase/migrations/20261222T2330_fi09qz_esp6_traida_sola.sql

-- Un documento de ERP10 en la forma de la carga: emitida, recibida o cobro, de 100 + IVA por defecto.
create function pg_temp.doc(p_que text, p_doc text, p_fecha text, p_factura text default null, p_base int default 10000, p_serie text default '1') returns jsonb language sql as $f$
  with k as (select p_base as b, round(p_base * 0.21)::int as i, p_serie || '.' || p_doc as clave)
  select jsonb_build_object('version', 1,
    'asientos', jsonb_build_array(jsonb_build_object('clave', clave, 'serie', p_serie, 'documento', p_doc, 'fecha', p_fecha, 'concepto', 'Inventado ESP6 ' || p_doc, 'apuntes',
      case p_que when 'emitida' then jsonb_build_array(
          jsonb_build_object('cuenta', '43000905', 'concepto', 'x', 'debe', b + i, 'haber', 0), jsonb_build_object('cuenta', '70500000', 'concepto', 'x', 'debe', 0, 'haber', b),
          jsonb_build_object('cuenta', '47700000', 'concepto', 'x', 'debe', 0, 'haber', i, 'iva', jsonb_build_object('tipo', 21, 'base', b, 'libro', 'issued')))
        when 'recibida' then jsonb_build_array(
          jsonb_build_object('cuenta', '62900000', 'concepto', 'x', 'debe', b, 'haber', 0), jsonb_build_object('cuenta', '47200000', 'concepto', 'x', 'debe', i, 'haber', 0, 'iva', jsonb_build_object('tipo', 21, 'base', b, 'libro', 'received')),
          jsonb_build_object('cuenta', '41000905', 'concepto', 'x', 'debe', 0, 'haber', b + i))
        else jsonb_build_array(jsonb_build_object('cuenta', '57200000', 'concepto', 'x', 'debe', b, 'haber', 0), jsonb_build_object('cuenta', '43000905', 'concepto', 'x', 'debe', 0, 'haber', b)) end)),
    'facturas', case when p_que in ('emitida', 'recibida') then jsonb_build_array(jsonb_build_object('libro', case p_que when 'emitida' then 'expedidas' else 'recibidas' end,
        'numero', p_factura, 'serie', 'ESP6', 'numeroSolo', p_doc, 'fecha', p_fecha, 'nif', case p_que when 'emitida' then null else 'B00000000' end,
        'nombre', case p_que when 'emitida' then 'CLIENTE INVENTADO ESP6' else 'ACREEDOR INVENTADO ESP6' end, 'tramos', jsonb_build_array(jsonb_build_object('base', b, 'tipo', 21, 'cuota', i)),
        'base', b, 'cuota', i, 'total', b + i, 'retencion', null, 'asiento', clave || '|' || p_fecha, 'pendiente', b + i)) else '[]'::jsonb end,
    'cuentas', jsonb_build_array(jsonb_build_object('codigo', '43000905', 'nombre', 'CLIENTE INVENTADO ESP6'), jsonb_build_object('codigo', '41000905', 'nombre', 'ACREEDOR INVENTADO ESP6'),
      jsonb_build_object('codigo', '70500000', 'nombre', 'Servicios'), jsonb_build_object('codigo', '47700000', 'nombre', 'IVA'), jsonb_build_object('codigo', '62900000', 'nombre', 'Otros'),
      jsonb_build_object('codigo', '47200000', 'nombre', 'IVA'), jsonb_build_object('codigo', '57200000', 'nombre', 'Bancos')),
    'terceros', jsonb_build_array(jsonb_build_object('clase', 'cliente', 'codigo', '43000905', 'nombre', 'CLIENTE INVENTADO ESP6', 'nombreComercial', '', 'nif', null),
      jsonb_build_object('clase', 'proveedor', 'codigo', '41000905', 'nombre', 'ACREEDOR INVENTADO ESP6', 'nombreComercial', '', 'nif', 'B00000000'))) from k $f$;
-- Lo que hace la función con un documento: verlo, hacer que pasen nueve minutos, verlo otra vez y meterlo.
create function pg_temp.pasa(p_datos jsonb, p_que text, p_vistos text[] default '{}') returns jsonb language plpgsql as $f$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; a jsonb := p_datos->'asientos'->0; v_clave text; v_docs jsonb; v_imp bigint;
begin
  v_clave := left(a->>'fecha', 4) || '|' || (a->>'serie') || '|' || (a->>'documento');
  select sum((y->>'debe')::bigint) into v_imp from jsonb_array_elements(a->'apuntes') y;
  v_docs := jsonb_build_array(jsonb_build_object('clave', v_clave, 'fecha', a->>'fecha', 'numero', (a->>'serie') || '/' || (a->>'documento'), 'importe', v_imp));
  if public.conta_erp10_traida_sola_vistos(emp, v_docs) <> '[]'::jsonb then raise exception 'PRUEBA ESP6: % entra la primera vez que se ve.', v_clave; end if;
  update public.conta_erp10_traida_sola_doc set primero_en = now() - interval '9 minutes' where company_id = emp and clave = v_clave;
  if public.conta_erp10_traida_sola_vistos(emp, v_docs) <> jsonb_build_array(v_clave) then raise exception 'PRUEBA ESP6: % no está listo a los nueve minutos.', v_clave; end if;
  return public.conta_erp10_traida_sola_meter(emp, v_clave, p_datos, jsonb_build_object('que', p_que, 'factura', p_datos->'facturas'->0->>'numero', 'tercero', 'INVENTADO', 'importe', v_imp), p_vistos || v_clave);
end $f$;

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  adm constant text := '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}'; otro constant text := '{"sub":"00000000-0000-4000-8000-0000000e5b00","role":"authenticated"}';
  ok1 boolean := false; ok2 boolean := false; ok3 boolean := false; r jsonb; n int; n0 int; v_y uuid; v_e uuid; v_id uuid; v record; v_t numeric;
begin
  perform set_config('request.jwt.claims', adm, true);
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-12-04' between starts_on and ends_on;
  if v_y is null then raise exception 'PRUEBA ESP6 · 0: falta el ejercicio 2026 del núcleo (semilla K02).'; end if;
  delete from public.conta_erp10_libro_ingresos where company_id = emp;
  update public.bank_settings set cutover_date = null where company_id = emp;
  perform public.conta_fijar_corte(emp, date '2026-10-31', 'erp10');
  if public.conta_dia_de_inicio(emp) is distinct from date '2026-11-01' then raise exception 'PRUEBA ESP6 · 0: el día de inicio no ha quedado el 01/11/2026.'; end if;
  update public.conta_erp10_traida_sola set encendida = false where company_id <> emp;

  -- 1 · Quién
  perform set_config('request.jwt.claims', otro, true);
  perform set_config('role', 'authenticated', true);
  begin perform public.conta_traer_lo_nuevo_conocidos(emp, '2026-11-01', '2026-11-30'); exception when sqlstate 'P0002' then ok1 := true; end;
  begin perform public.conta_traer_lo_nuevo(emp, '2026-11-01', '2026-11-30', pg_temp.doc('cobro', '9000', '2026-11-10')); exception when sqlstate '42501' then ok2 := true; end;
  begin perform public.conta_erp10_traida_sola_poner(emp, true); exception when sqlstate 'P0002' then ok3 := true; end;
  perform set_config('role', 'none', true);
  if not (ok1 and ok2 and ok3) then raise exception 'PRUEBA ESP6 · 1: sin sesión de la cuenta no para (% % %).', ok1, ok2, ok3; end if;
  for v in select p.oid::regprocedure::text as f from pg_proc p where p.pronamespace = 'public'::regnamespace
             and (p.proname in ('_conta_traer_lo_nuevo', '_conta_traer_lo_nuevo_conocidos', '_conta_erp10_parecido', '_conta_traida_sola_casar') or p.proname like '\_conta\_erp10\_traida\_sola\_%' or p.proname like 'conta\_erp10\_traida\_sola\_%')
             and p.proname not in ('conta_erp10_traida_sola_ver', 'conta_erp10_traida_sola_poner') loop
    if has_function_privilege('authenticated', v.f, 'execute') or has_function_privilege('anon', v.f, 'execute') then raise exception 'PRUEBA ESP6 · 1: % se puede llamar con sesión.', v.f; end if;
  end loop;
  perform set_config('request.jwt.claims', adm, true);
  perform set_config('role', 'authenticated', true);
  r := public.conta_erp10_traida_sola_poner(emp, true, 'Prueba ESP6');
  if r->>'texto' not like 'Encendido:%' or (public.conta_erp10_traida_sola_ver(emp)->>'encendida')::boolean is not true then raise exception 'PRUEBA ESP6 · 1: no se enciende: %', r; end if;
  perform set_config('role', 'none', true);
  raise notice 'PRUEBA ESP6 · 1: el botón y el interruptor miran la sesión; lo de dentro, solo el servicio. OK';

  -- 2 · El botón, igual que antes
  r := public.conta_traer_lo_nuevo(emp, '2026-11-01', '2026-11-30', pg_temp.doc('emitida', '9001', '2026-11-03', 'ESP6-9001'), 'Prueba ESP6');
  if (r->>'asientos')::int <> 1 or (r->>'emitidas')::int <> 1 then raise exception 'PRUEBA ESP6 · 2: el botón no trae: %', r; end if;
  r := public.conta_traer_lo_nuevo(emp, '2026-11-01', '2026-11-30', pg_temp.doc('emitida', '9001', '2026-11-03', 'ESP6-9001'), 'Prueba ESP6');
  if (r->>'asientos')::int <> 0 or (r->>'saltados')::int <> 1 then raise exception 'PRUEBA ESP6 · 2: el botón repite: %', r; end if;
  if not (public.conta_traer_lo_nuevo_conocidos(emp, '2026-11-01', '2026-11-30')->'traidos') @> '["2026|1|9001"]'::jsonb then raise exception 'PRUEBA ESP6 · 2: lo conocido no dice lo traído.'; end if;
  raise notice 'PRUEBA ESP6 · 2: el botón hace lo mismo que hacía. OK';

  -- De aquí en adelante, como el servicio: sin sesión.
  perform set_config('request.jwt.claims', '', true);

  insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo) values (emp, a, 'libro_ingresos');
  if public.conta_erp10_traida_sola_reservar() is not null then raise exception 'PRUEBA ESP6 · 3: una empresa con libro de ingresos se sigue mirando.'; end if;
  delete from public.conta_erp10_libro_ingresos where company_id = emp;

  -- 3 · Solo: espera, y entra entero
  r := public.conta_erp10_traida_sola_reservar();
  if (r->>'company_id')::uuid is distinct from emp or (r->>'inicio')::date <> date '2026-11-01' or public.conta_erp10_traida_sola_reservar() is not null then raise exception 'PRUEBA ESP6 · 3: la reserva no es de una en una: %', r; end if;
  r := pg_temp.pasa(pg_temp.doc('recibida', '9010', '2026-11-05', 'R-ESP6-1', 5000, '2'), 'recibida');
  if r->>'estado' <> 'entrado' then raise exception 'PRUEBA ESP6 · 3: no entra: %', r; end if;
  select count(*) into n from public.journal_entry j join public.supplier_invoice si on si.journal_entry_id = j.id join public.conta_erp10_traida_sola_doc d on d.import_run_id = j.import_run_id
   where j.company_id = emp and j.external_series = '2' and j.external_number = '9010' and j.status = 'validado' and si.invoice_number = 'R-ESP6-1' and si.grand_total = 60.50 and d.estado = 'entrado' and d.que = 'recibida' and d.importe = 60.50;
  if n <> 1 then raise exception 'PRUEBA ESP6 · 3: no ha entrado validada con su factura.'; end if;
  perform public.conta_erp10_traida_sola_mes_cerrar(emp, '2026-11-01', 40, '{}');
  perform public.conta_erp10_traida_sola_acabar(emp);
  if (select lineas from public.conta_erp10_traida_sola_mes where company_id = emp and mes = '2026-11-01') is distinct from 40 or public.conta_erp10_traida_sola_reservar() is not null then
    raise exception 'PRUEBA ESP6 · 3: el mes no queda leído, o la pasada siguiente no espera a su turno.';
  end if;
  raise notice 'PRUEBA ESP6 · 3: la primera vez espera; a los ocho minutos entra sola, validada y con su factura. OK';

  -- 4 · Contra los duplicados
  select count(*) into n0 from public.journal_entry where company_id = emp;
  r := pg_temp.pasa(pg_temp.doc('emitida', '9020', '2026-11-03', 'ESP6/9001'), 'emitida');
  if r->>'estado' <> 'retenido' or r->>'motivo' not like 'Sumied ya tiene la factura emitida ESP6-9001%' then raise exception 'PRUEBA ESP6 · 4: la emitida repetida no se aparta: %', r; end if;
  insert into public.supplier_invoice (account_id, company_id, supplier_id, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, issuer_tax_id)
  select a, emp, supplier_id, 'R ESP6 2', '2026-11-20', 'en_revision', 'ocr', 70, 14.70, 84.70, 'B-00000000' from public.supplier_invoice where company_id = emp and invoice_number = 'R-ESP6-1';
  r := pg_temp.pasa(pg_temp.doc('recibida', '9021', '2026-11-20', 'R-ESP6-2', 7000, '2'), 'recibida');
  if r->>'estado' <> 'retenido' or r->>'motivo' not like '%sin contabilizar.' then raise exception 'PRUEBA ESP6 · 4: la recibida sin contabilizar no se aparta: %', r; end if;
  -- Un cobro de Sumied que no ha salido, dos días antes.
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status, confidence, reason)
  values (a, emp, v_y, 3, '2026-11-24', 'Cobro inventado de Sumied ESP6', 'manual', 'propuesto', 'seguro', 'prueba') returning id into v_e;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept)
  select a, emp, v_e, x.p, c.id, x.d, x.h, 'x' from (values (1, '57200000', 33.00, 0), (2, '43000905', 0, 33.00)) x(p, k, d, h) join public.company_account c on c.company_id = emp and c.code = x.k;
  r := pg_temp.pasa(pg_temp.doc('cobro', '9022', '2026-11-26', null, 3300, '3'), 'asiento');
  if r->>'estado' <> 'retenido' or r->>'motivo' not like 'Se parece a un asiento de Sumied del 24/11/2026%' then raise exception 'PRUEBA ESP6 · 4: el cobro de Sumied sin salir no aparta: %', r; end if;
  -- El mismo, con otro número y ERP10 ya sin el de antes.
  r := pg_temp.pasa(pg_temp.doc('cobro', '9023', '2026-11-12', null, 4400, '3'), 'asiento');
  if r->>'estado' <> 'entrado' then raise exception 'PRUEBA ESP6 · 4: un cobro nuevo no entra: %', r; end if;
  r := pg_temp.pasa(pg_temp.doc('cobro', '9024', '2026-11-12', null, 4400, '3'), 'asiento');
  if r->>'estado' <> 'retenido' or r->>'motivo' not like 'Es igual que el asiento 3/9023 de ERP10%' then raise exception 'PRUEBA ESP6 · 4: el renumerado no se aparta: %', r; end if;
  select count(*) into n from public.journal_entry where company_id = emp;
  if n <> n0 + 2 then raise exception 'PRUEBA ESP6 · 4: ha entrado algo que ya estaba (% → %).', n0, n; end if;
  -- Lo que alguien dijo que metió a mano en ERP10: ni entra ni avisa, y la lectura siguiente no lo vuelve a empezar.
  insert into public.conta_erp10_a_mano (account_id, company_id, entry_id) values (a, emp, v_e);
  r := pg_temp.pasa(pg_temp.doc('cobro', '9025', '2026-11-27', null, 3300, '3'), 'asiento');
  if r->>'estado' <> 'a_mano' or public.conta_erp10_traida_sola_vistos(emp, '[{"clave":"2026|3|9025","fecha":"2026-11-27","numero":"3/9025","importe":3300}]') <> '[]'::jsonb
     or (select estado from public.conta_erp10_traida_sola_doc where company_id = emp and clave = '2026|3|9025') <> 'a_mano' then raise exception 'PRUEBA ESP6 · 4: lo metido a mano: %', r; end if;
  raise notice 'PRUEBA ESP6 · 4: lo que Sumied ya tiene se aparta con su porqué, y no entra dos veces. OK';

  -- 5 · Dos iguales el mismo día, los dos en ERP10
  r := pg_temp.pasa(pg_temp.doc('cobro', '9027', '2026-11-12', null, 4400, '3'), 'asiento', array['2026|3|9023']);
  if r->>'estado' <> 'entrado' then raise exception 'PRUEBA ESP6 · 5: dos asientos iguales vivos en ERP10 son dos: %', r; end if;
  raise notice 'PRUEBA ESP6 · 5: dos iguales que ERP10 tiene, entran los dos. OK';

  -- 6 · Mientras Sumied manda algo
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, intentos) values (a, emp, v_e, 'asiento', 'enviando', 1) returning id into v_id;
  r := public.conta_erp10_traida_sola_vistos(emp, '[{"clave":"2026|3|9022","fecha":"2026-11-26","numero":"3/9022","importe":3300}]');
  if r <> '[]'::jsonb then raise exception 'PRUEBA ESP6 · 6: entra mientras se manda: %', r; end if;
  delete from public.conta_erp10_envio where id = v_id;
  raise notice 'PRUEBA ESP6 · 6: mientras Sumied manda a ERP10, no entra nada. OK';

  -- 7 · Lo que no cuadra, y el IVA presentado
  r := pg_temp.pasa(jsonb_set(pg_temp.doc('cobro', '9026', '2026-11-28', null, 5500, '3'), '{asientos,0,apuntes,0,debe}', '5499'), 'asiento');
  if r->>'estado' <> 'retenido' or r->>'motivo' not like '%no cuadra%' then raise exception 'PRUEBA ESP6 · 7: lo que no cuadra no se aparta: %', r; end if;
  raise notice 'PRUEBA ESP6 · 7: lo que no cuadra se aparta («%»). OK', r->>'motivo';

  -- El pago de una recibida, aparte: la deja pagada; uno que no la nombra ni es por su importe, no toca nada.
  r := pg_temp.pasa(jsonb_set(jsonb_set(pg_temp.doc('cobro', '9030', '2026-11-29', null, 6000, '4'), '{asientos,0,apuntes,0,cuenta}', '"41000905"'), '{asientos,0,apuntes,1,cuenta}', '"57200000"'), 'asiento');
  if r->>'estado' <> 'entrado' or (select import_pending from public.supplier_invoice where company_id = emp and invoice_number = 'R-ESP6-1') <> 60.50 then raise exception 'PRUEBA ESP6 · 7: un pago de otro importe baja la factura: %', r; end if;
  r := pg_temp.pasa(jsonb_set(jsonb_set(jsonb_set(pg_temp.doc('cobro', '9031', '2026-11-29', null, 2050, '4'), '{asientos,0,apuntes,0,cuenta}', '"41000905"'), '{asientos,0,apuntes,1,cuenta}', '"57200000"'), '{asientos,0,apuntes,0,concepto}', '"Pago R-ESP6-1"'), 'asiento');
  r := pg_temp.pasa(jsonb_set(jsonb_set(pg_temp.doc('cobro', '9032', '2026-11-30', null, 4000, '4'), '{asientos,0,apuntes,0,cuenta}', '"41000905"'), '{asientos,0,apuntes,1,cuenta}', '"57200000"'), 'asiento');
  if (select import_pending = 0 and status = 'pagada' from public.supplier_invoice where company_id = emp and invoice_number = 'R-ESP6-1') is not true then
    raise exception 'PRUEBA ESP6 · 7: los pagos no dejan pagada la recibida: %', (select import_pending || status from public.supplier_invoice where company_id = emp and invoice_number = 'R-ESP6-1'); end if;
  -- El cobro de una emitida; y una factura cuyo cobro, que la nombra, entró antes.
  r := pg_temp.pasa(pg_temp.doc('cobro', '9033', '2026-11-30', null, 12100, '4'), 'asiento');
  if (select import_pending from public.customer_invoice where company_id = emp and number_text = 'ESP6-9001') <> 0 then raise exception 'PRUEBA ESP6 · 7: el cobro no baja la emitida.'; end if;
  r := pg_temp.pasa(jsonb_set(pg_temp.doc('cobro', '9034', '2026-11-30', null, 24200, '4'), '{asientos,0,apuntes,1,concepto}', '"Cobro ESP6-9035"'), 'asiento');
  r := pg_temp.pasa(pg_temp.doc('emitida', '9035', '2026-11-30', 'ESP6-9035', 20000), 'emitida');
  if r->>'estado' <> 'entrado' or (select import_pending from public.customer_invoice where company_id = emp and number_text = 'ESP6-9035') <> 0 then raise exception 'PRUEBA ESP6 · 7: la emitida cobrada antes entra pendiente: %', r; end if;
  raise notice 'PRUEBA ESP6 · 7b: el pago o el cobro que llega solo baja lo pendiente de su factura. OK';

  -- 8 · Lo que ya no falta, y el correo
  perform public.conta_erp10_traida_sola_mes_cerrar(emp, '2026-11-01', 60, array['2026|1|9020', '2026|2|9021', '2026|3|9022']);
  if (select count(*) from public.conta_erp10_traida_sola_doc where company_id = emp and estado = 'retenido') <> 3 or (select estado from public.conta_erp10_traida_sola_doc where company_id = emp and clave = '2026|3|9026') <> 'resuelto' then
    raise exception 'PRUEBA ESP6 · 8: lo que ERP10 ya no tiene no queda resuelto.';
  end if;
  if (public.conta_erp10_traida_sola_avisar()->>'documentos')::int <> 0 then raise exception 'PRUEBA ESP6 · 8: avisa antes de una hora.'; end if;
  update public.conta_erp10_traida_sola_doc set retenido_en = now() - interval '2 hours' where company_id = emp and estado = 'retenido';
  select sum(importe) into v_t from public.conta_erp10_traida_sola_doc where company_id = emp and estado = 'retenido';
  r := public.conta_erp10_traida_sola_avisar();
  if (r->>'documentos')::int <> 3 or (r->>'importe')::numeric <> v_t or v_t <> 121 + 84.70 + 33 then raise exception 'PRUEBA ESP6 · 8: el correo no cuadra con lo apartado: % (%)', r, v_t; end if;
  -- Lo que se mete después con el botón deja de reclamarse, sin esperar a leer ERP10.
  perform set_config('request.jwt.claims', adm, true);
  perform public.conta_traer_lo_nuevo(emp, '2026-11-01', '2026-11-30', pg_temp.doc('cobro', '9022', '2026-11-26', null, 3300, '3'), 'Prueba ESP6');
  if jsonb_array_length(public.conta_erp10_traida_sola_ver(emp)->'retenidos') <> 2 then raise exception 'PRUEBA ESP6 · 8: lo que ya ha entrado se sigue reclamando.'; end if;
  perform set_config('request.jwt.claims', '', true);
  update public.conta_erp10_traida_sola_doc set mirado_en = null where company_id = emp and clave = '2026|3|9022';
  if public.conta_erp10_traida_sola_vistos(emp, '[{"clave":"2026|3|9022","fecha":"2026-12-28","numero":"3/9022","importe":3300}]') <> '[]'::jsonb
     or public.conta_erp10_traida_sola_meter(emp, '2026|3|9022', pg_temp.doc('cobro', '9022', '2026-12-28', null, 3300, '3'), '{"que":"asiento"}', '{}')->>'estado' <> 'resuelto' then
    raise exception 'PRUEBA ESP6 · 8: lo que ya entró, con otra fecha, entra otra vez.'; end if;
  if (r->>'enviado')::boolean then
    raise notice 'PRUEBA ESP6 · 8: %', (select q.subject || E'\n' || q.message from public.system_alert_queue q where q.kind = 'erp10_sin_entrar_sumied' order by q.created_at desc limit 1);
    if (public.conta_erp10_traida_sola_avisar()->>'enviado')::boolean then raise exception 'PRUEBA ESP6 · 8: el correo se repite.'; end if;
  end if;
  raise notice 'PRUEBA ESP6 · 8: lo que ya no falta, resuelto; el correo, con cuántos y cuánto. OK';
end $$;

\i supabase/vuelta-atras/20261222T2330_fi09qz_esp6_traida_sola.down.sql
do $$ begin
  if exists (select 1 from esp6_antes b where md5(pg_get_functiondef(b.firma::regprocedure)) <> b.huella) then raise exception 'PRUEBA ESP6 · 9: el botón no queda como estaba.'; end if;
  if to_regclass('public.conta_erp10_traida_sola') is not null or to_regprocedure('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)') is not null then raise exception 'PRUEBA ESP6 · 9: queda algo de la 2330.'; end if;
  raise notice 'PRUEBA ESP6 · 9: la vuelta atrás deja el botón como estaba y quita lo demás. OK';
end $$;
rollback;

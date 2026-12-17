-- supabase/staging/sql/20261217_2kf1vh_drive_gastos_prueba.sql
--
-- SOLO STAGING O LOCAL. Prueba del DRV1 (20261217T1630_2kf1vh_drive_gastos). Todo en una transacción con ROLLBACK, en la
-- empresa A de las semillas de staging y con un proveedor y unas lecturas inventadas (T11). Nombra lo nuevo:
-- public.conta_drive_carpetas(uuid), public.conta_drive_carpeta_guardar(uuid,text,text,date,boolean,text),
-- public.conta_drive_puede_pasar(uuid), public._conta_drive_llegada(uuid,jsonb),
-- public._conta_drive_factura_desde_lectura(uuid,uuid,uuid), public._conta_drive_tomar(uuid,text),
-- public._conta_drive_apuntar(uuid,jsonb), public._conta_drive_acabar(uuid,jsonb) y public._conta_drive_despertar().
-- Por sus CAMINOS:
--   1. (En el 3.) Entra como una llegada por correo de «Google Drive», con email_id «drive:<id>».
--   2. Una persona sin cuenta no ve ni guarda carpetas; la carpeta nace apagada; un enlace raro no se guarda.
--   3. La llegada: entra con canal drive y su historia dice «desde la carpeta de Drive»; el mismo contenido otra vez
--      (o el que ya llegó por correo) devuelve la que estaba, con su estado.
--   4. Una factura anterior al «desde»: «descartado», con su porqué, y sin recibida.
--   5. Una factura posterior: recibida en revisión (conta_factura_desde_lectura), como por correo.
--   6. La misma factura en otro PDF: «repetida».
--   7. Una factura de un mes bloqueado: entra en revisión con la nota de mes bloqueado en su historia.
--   8. Una pasada a la vez; apuntar dos veces el mismo fichero suma intentos; acabar deja el texto en la carpeta.
--   9. El reloj no hace nada sin carpetas encendidas.

-- sin usuario: lo de una persona (conta_drive_carpetas y conta_drive_carpeta_guardar) se prueba en el 2 con los claims de alguien
-- sin cuenta, y se niega; todo lo demás lo llama solo la edge conta-drive-gastos, con la clave de servicio.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA DRV1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_drive_llegada(uuid,jsonb)') is null then raise exception 'PRUEBA DRV1 · 0: falta la 1630 delante.'; end if;
end $$;
set local statement_timeout = '120s';

do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v_e uuid := (select id from public.company where account_id = v_acc order by created_at limit 1);
  v_car uuid; v_p uuid; v_s uuid; v_in uuid; v_in2 uuid; v_r jsonb; v_pas uuid; k int; t text;
  lect jsonb := '{"factura":{"proveedor":{"nombre":"Telefonía Inventada DRV1, S.L.","nif":"B00000171"},"numero":"DRV1-0001","fecha":"2026-11-20","vencimiento":null,"clase":"completa","tipos":[{"tipo":21,"base":33.06,"cuota":6.94,"recargoTipo":null,"recargo":0}],"base":33.06,"cuota":6.94,"recargo":0,"retencion":null,"total":40.00},"comprobaciones":[{"id":"suma","ok":true,"grave":true,"texto":"Cuadra."}],"confianza":"seguro","porque":["Prueba DRV1."]}';
  ses jsonb := '{"document":{},"lines":[]}';
begin
  if v_e is null then raise exception 'PRUEBA DRV1: falta la empresa A de las semillas.'; end if;

  -- 2 · Sin cuenta, nada; la carpeta nace apagada (como servicio: la función no deja a quien no es de la cuenta)
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  begin
    perform public.conta_drive_carpetas(v_e);
    raise exception 'DRV1 · 2: alguien sin cuenta ve las carpetas';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.conta_drive_carpeta_guardar(v_e, 'CarpetaInventadaDRV1x', null, date '2026-11-01', true, null);
    raise exception 'DRV1 · 2: alguien sin cuenta guarda una carpeta';
  exception when insufficient_privilege then null;
  end;
  -- Lo demás, como la edge: con la clave de servicio.
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  insert into public.conta_drive_carpeta (account_id, company_id, folder_id, nombre, desde) values (v_acc, v_e, 'CarpetaInventadaDRV1x', 'GASTOS PRUEBA', date '2026-11-01')
  returning id into v_car;
  if (select activa from public.conta_drive_carpeta where id = v_car) then raise exception 'DRV1 · 2: nace encendida'; end if;
  begin
    insert into public.conta_drive_carpeta (account_id, company_id, folder_id, desde) values (v_acc, v_e, 'no vale/esto', date '2026-11-01');
    raise exception 'DRV1 · 2: guarda un id de carpeta raro';
  exception when check_violation then null;
  end;
  raise notice '2 · sin cuenta no ve ni guarda; nace apagada; un id raro no entra';

  -- 3 · La llegada
  v_r := public._conta_drive_llegada(v_car, jsonb_build_object('ruta', v_acc || '/drive/prueba/a.pdf', 'nombre', 'digi-noviembre.pdf', 'tipo', 'application/pdf',
           'bytes', 1000, 'sha256', repeat('a', 64), 'drive_id', 'driveA', 'ruta_drive', 'NOVIEMBRE'));
  v_in := (v_r->>'id')::uuid;
  if (v_r->>'ya_estaba')::boolean then raise exception 'DRV1 · 3: la primera vez ya estaba'; end if;
  if (select channel || '|' || email_id || '|' || email_from || '|' || email_subject from public.document_inbox where id = v_in)
     <> 'correo|drive:driveA|Google Drive|NOVIEMBRE / digi-noviembre.pdf' then
    raise exception 'DRV1 · 1: %', (select row_to_json(d) from public.document_inbox d where id = v_in);
  end if;
  select text into t from public.document_activity where inbox_id = v_in and action = 'recibida';
  if t is distinct from 'Ha llegado digi-noviembre.pdf desde la carpeta de Drive «GASTOS PRUEBA».' then raise exception 'DRV1 · 3: %', t; end if;
  v_r := public._conta_drive_llegada(v_car, jsonb_build_object('ruta', v_acc || '/drive/prueba/b.pdf', 'nombre', 'copia.pdf', 'tipo', 'application/pdf',
           'bytes', 1000, 'sha256', repeat('a', 64), 'drive_id', 'driveB', 'ruta_drive', 'DICIEMBRE'));
  if not (v_r->>'ya_estaba')::boolean or (v_r->>'id')::uuid <> v_in or v_r->>'estado' <> 'recibido' then raise exception 'DRV1 · 3: la copia: %', v_r; end if;
  raise notice '1 y 3 · llega como correo de Google Drive, con su historia; la copia devuelve la que estaba (%)', v_r->>'estado';

  -- 4 · Anterior al «desde»
  insert into public.goods_receipt_ai_session (account_id, kind, input_files, parsed_result, validation, ai_model, status)
  values (v_acc, 'pdf', '[]', ses, jsonb_build_object('factura', jsonb_set(lect, '{factura,fecha}', '"2026-10-20"')), 'prueba', 'pending_review') returning id into v_s;
  v_r := public._conta_drive_factura_desde_lectura(v_car, v_in, v_s);
  if v_r->>'estado' <> 'fuera' then raise exception 'DRV1 · 4: %', v_r; end if;
  if (select status from public.document_inbox where id = v_in) <> 'descartado' or (select supplier_invoice_id from public.document_inbox where id = v_in) is not null then
    raise exception 'DRV1 · 4: la de octubre no queda descartada y sin recibida';
  end if;
  raise notice '4 · %', (select reason from public.document_inbox where id = v_in);

  -- 5 · Posterior: recibida en revisión
  v_r := public._conta_drive_llegada(v_car, jsonb_build_object('ruta', v_acc || '/drive/prueba/c.pdf', 'nombre', 'digi-nov.pdf', 'tipo', 'application/pdf',
           'bytes', 1000, 'sha256', repeat('a', 64), 'drive_id', 'driveC', 'ruta_drive', ''));
  if (v_r->>'ya_estaba')::boolean then raise exception 'DRV1 · 5: una descartada no debería tapar el mismo contenido'; end if;
  v_in := (v_r->>'id')::uuid;
  insert into public.goods_receipt_ai_session (account_id, kind, input_files, parsed_result, validation, ai_model, status)
  values (v_acc, 'pdf', '[]', ses, jsonb_build_object('factura', lect), 'prueba', 'pending_review') returning id into v_s;
  v_r := public._conta_drive_factura_desde_lectura(v_car, v_in, v_s);
  if v_r->>'estado' <> 'factura' or (v_r ? 'mes_bloqueado') then raise exception 'DRV1 · 5: %', v_r; end if;
  if (select status from public.supplier_invoice where id = (v_r->>'factura_id')::uuid) <> 'en_revision' then raise exception 'DRV1 · 5: no queda en revisión'; end if;
  raise notice '5 · recibida en revisión: %', v_r->>'texto';

  -- 6 · La misma factura en otro PDF
  v_r := public._conta_drive_llegada(v_car, jsonb_build_object('ruta', v_acc || '/drive/prueba/d.pdf', 'nombre', 'digi-nov-2.pdf', 'tipo', 'application/pdf',
           'bytes', 1200, 'sha256', repeat('b', 64), 'drive_id', 'driveD', 'ruta_drive', ''));
  v_in2 := (v_r->>'id')::uuid;
  insert into public.goods_receipt_ai_session (account_id, kind, input_files, parsed_result, validation, ai_model, status)
  values (v_acc, 'pdf', '[]', ses, jsonb_build_object('factura', lect), 'prueba', 'pending_review') returning id into v_s;
  v_r := public._conta_drive_factura_desde_lectura(v_car, v_in2, v_s);
  if v_r->>'estado' <> 'repetida' then raise exception 'DRV1 · 6: %', v_r; end if;
  raise notice '6 · %', v_r->>'texto';

  -- 7 · Mes bloqueado
  -- Las semillas no traen ejercicio: se crea el 2026 de la empresa A si no está (dentro del ROLLBACK).
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
  select v_acc, v_e, '2026', date '2026-01-01', date '2026-12-31'
   where not exists (select 1 from public.fiscal_year y where y.company_id = v_e and date '2026-11-01' between y.starts_on and y.ends_on);
  insert into public.fiscal_period_lock (account_id, company_id, fiscal_year_id, month, kind)
  select v_acc, v_e, y.id, date '2026-11-01', 'tax_filed' from public.fiscal_year y
   where y.company_id = v_e and date '2026-11-01' between y.starts_on and y.ends_on
  on conflict do nothing;
  if not exists (select 1 from public.fiscal_period_lock where company_id = v_e and month = date '2026-11-01' and reopened_at is null) then
    raise exception 'DRV1 · 7: la empresa A de las semillas no tiene el ejercicio 2026 para bloquear noviembre';
  end if;
  v_r := public._conta_drive_llegada(v_car, jsonb_build_object('ruta', v_acc || '/drive/prueba/e.pdf', 'nombre', 'otra.pdf', 'tipo', 'application/pdf',
           'bytes', 1300, 'sha256', repeat('c', 64), 'drive_id', 'driveE', 'ruta_drive', ''));
  v_in2 := (v_r->>'id')::uuid;
  insert into public.goods_receipt_ai_session (account_id, kind, input_files, parsed_result, validation, ai_model, status)
  values (v_acc, 'pdf', '[]', ses, jsonb_build_object('factura', jsonb_set(jsonb_set(lect, '{factura,numero}', '"DRV1-0002"'), '{factura,fecha}', '"2026-11-25"')), 'prueba', 'pending_review')
  returning id into v_s;
  v_r := public._conta_drive_factura_desde_lectura(v_car, v_in2, v_s);
  if v_r->>'estado' <> 'factura' or not coalesce((v_r->>'mes_bloqueado')::boolean, false) then raise exception 'DRV1 · 7: %', v_r; end if;
  select count(*) into k from public.document_activity where inbox_id = v_in2 and text like 'Ojo: es del 25/11/2026, un mes ya bloqueado%';
  if k <> 1 then raise exception 'DRV1 · 7: falta la nota de mes bloqueado'; end if;
  raise notice '7 · mes bloqueado: %', v_r->>'texto';

  -- 8 · La pasada
  v_pas := public._conta_drive_tomar(v_car, 'persona');
  if v_pas is null then raise exception 'DRV1 · 8: no se toma'; end if;
  if public._conta_drive_tomar(v_car, 'reloj') is not null then raise exception 'DRV1 · 8: dos pasadas a la vez'; end if;
  perform public._conta_drive_apuntar(v_car, jsonb_build_object('drive_id', 'driveX', 'md5', 'm', 'nombre', 'x.pdf', 'ruta', '', 'estado', 'error', 'texto', 'Drive ha contestado 500.'));
  perform public._conta_drive_apuntar(v_car, jsonb_build_object('drive_id', 'driveX', 'md5', 'm', 'nombre', 'x.pdf', 'ruta', '', 'estado', 'factura', 'texto', 'ok', 'inbox_id', v_in));
  if (select intentos || estado from public.conta_drive_fichero where carpeta_id = v_car and drive_id = 'driveX') <> '2factura' then raise exception 'DRV1 · 8: apuntar dos veces'; end if;
  perform public._conta_drive_acabar(v_pas, jsonb_build_object('en_drive', 5, 'nuevos', 1, 'facturas', 1, 'repetidas', 0, 'fuera', 0, 'otros', 0, 'fallos', 0, 'quedan', 0,
          'texto', '1 factura nueva para revisar.'));
  if (select pasando_at is not null or ultimo_texto <> '1 factura nueva para revisar.' from public.conta_drive_carpeta where id = v_car) then raise exception 'DRV1 · 8: acabar'; end if;
  if public._conta_drive_tomar(v_car, 'reloj') is null then raise exception 'DRV1 · 8: no se toma después de acabar'; end if;
  raise notice '8 · una pasada a la vez; intentos; el texto queda en la carpeta';

  -- 9 · El reloj sin carpetas encendidas no llama a nadie (y no falla)
  perform public._conta_drive_despertar();
  raise notice '9 · el reloj, apagado, no hace nada';
end $$;

rollback;

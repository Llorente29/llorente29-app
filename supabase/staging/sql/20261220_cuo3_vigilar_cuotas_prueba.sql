-- supabase/staging/sql/20261220_cuo3_vigilar_cuotas_prueba.sql
--
-- SOLO STAGING. Prueba de CUO3 (20261220T0230_bp84de_cuo3_vigilar_cuotas), con CB5 y CUO2 puestas delante.
-- Todo en una transacción con ROLLBACK. Datos INVENTADOS (T11). Dos clientes inventados, A y B.
--   1 · noche 1 todo en orden: un correo («primera noche»), foto de 2 clientes.   2 · noche 2 igual: «Todo igual que ayer: 2 cuotas, 181,50 €».   3 · pasarla otra vez: no duplica correo.
--   4 · noche 3: B no cuadra con GoCardless y cambia de importe: «NO CUADRAN», «CAMBIOS» con quién y correo «critico».
--   5 · con aprobación vigente: A cambia de importe: «CAMBIADO RESPECTO A LO APROBADO»; una fila abierta de «cambiada tras aprobar» sale con su quién.
--   6 · tras el aviso: nota ≠ avisado, cargo de GoCardless ≠ avisado, suscripción pausada por Sumied y activa, cargo suelto: todo en «DESPUÉS DEL AVISO».
--   7 · pausada: no compara con GoCardless.   8 · fuera de la ventana (cuotas_hasta) no hace nada.   9 · permisos: solo el servicio.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CUO3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cuotas_vigilar_guardar(uuid,text,date,jsonb,jsonb,boolean,jsonb)') is null then raise exception 'PRUEBA CUO3 · 0: falta la migración.'; end if;
  if to_regclass('public.conta_cuota_aprobacion') is null then raise exception 'PRUEBA CUO3 · 0: falta CUO2 delante.'; end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.role', 'service_role', true);

do $$
declare
  a uuid := 'cc300000-0000-4000-8000-000000000001'; e uuid := 'cc300000-0000-4000-8000-000000000002';
  pa uuid; pb uuid; la uuid := 'cc300000-0000-4000-8000-0000000000a1'; lb uuid := 'cc300000-0000-4000-8000-0000000000b1';
  j jsonb; t text; ra uuid; cl jsonb; ap uuid;
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba CUO3', 'prueba-cuo3');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Autónoma de Prueba CUO3', 'self_employed');
  insert into public.party (account_id, name, tax_id) values (a, 'Ana Lista Inventada SL', 'B00000071') returning id into pa;
  insert into public.party (account_id, name, tax_id) values (a, 'Berta Cambia Inventada SL', 'B00000072') returning id into pb;
  insert into public.conta_cobro_vigilancia_config (company_id, account_id, mes, desde, hasta) values (e, a, '2027-01', date '2026-12-22', date '2026-12-24');
  insert into public.conta_cuota_vigilancia_hasta (company_id, hasta) values (e, date '2026-12-28');

  cl := jsonb_build_array(
    jsonb_build_object('party_id', pa, 'cliente', 'Ana Lista Inventada SL', 'cobrar_cent', 12100, 'gc_cent', 12100, 'pausada', false,
      'lineas', jsonb_build_array(jsonb_build_object('asignacionId', la, 'texto', 'Gestión inventada', 'importeCent', 12100))),
    jsonb_build_object('party_id', pb, 'cliente', 'Berta Cambia Inventada SL', 'cobrar_cent', 6050, 'gc_cent', 6050, 'pausada', false,
      'lineas', jsonb_build_array(jsonb_build_object('asignacionId', lb, 'texto', 'Laboral inventado', 'importeCent', 6050))));

  -- 1 · noche 1
  j := public.conta_cuotas_vigilar_guardar(e, '2027-01', date '2026-12-22', cl, '[]', false);
  if not (j ->> 'hace')::boolean or (j ->> 'clientes')::int <> 2 or (j ->> 'total_cent')::bigint <> 18150 or (j ->> 'avisos')::int <> 0 then raise exception 'PRUEBA CUO3 · 1a: %', j; end if;
  if (select count(*) from public.conta_cuota_vigilancia_foto where company_id = e and noche = date '2026-12-22') <> 2 then raise exception 'PRUEBA CUO3 · 1b: la foto no tiene 2 clientes.'; end if;
  if (select subject from public.system_alert_queue where debounce_kind = 'cuotas_vigilar-' || e || '-2026-12-22') not like '%primera noche%' then raise exception 'PRUEBA CUO3 · 1c: el asunto no dice primera noche.'; end if;

  -- 2 · noche 2 igual
  j := public.conta_cuotas_vigilar_guardar(e, '2027-01', date '2026-12-23', cl, '[]', false);
  select message into t from public.system_alert_queue where debounce_kind = 'cuotas_vigilar-' || e || '-2026-12-23';
  if t not like 'Todo igual que ayer: 2 cuotas, 181,50 €.%' then raise exception 'PRUEBA CUO3 · 2: %', t; end if;
  if (select subject from public.system_alert_queue where debounce_kind = 'cuotas_vigilar-' || e || '-2026-12-23') not like '%todo igual que ayer' then raise exception 'PRUEBA CUO3 · 2b'; end if;

  -- 3 · pasarla otra vez no duplica
  perform public.conta_cuotas_vigilar_guardar(e, '2027-01', date '2026-12-23', cl, '[]', false);
  if (select count(*) from public.system_alert_queue where debounce_kind = 'cuotas_vigilar-' || e || '-2026-12-23') <> 1 then raise exception 'PRUEBA CUO3 · 3: correo duplicado.'; end if;
  if (select count(*) from public.conta_cuota_vigilancia_foto where company_id = e and noche = date '2026-12-23') <> 2 then raise exception 'PRUEBA CUO3 · 3b: foto duplicada.'; end if;

  -- 4 · noche 3: B cambia a 70,00 y GoCardless dice 60,50
  insert into public.conta_gestoria_cambio (account_id, tabla, registro_id, accion, antes, despues, quien_name) values (a, 'conta_linea', lb, 'cambio', '{"importe":60.5}', '{"importe":70}', 'Persona Inventada');
  update public.conta_cuota_vigilancia_foto set foto_at = now() - interval '1 hour' where company_id = e and noche = date '2026-12-23';
  insert into public.conta_gestoria_cambio (account_id, tabla, registro_id, accion, antes, despues, quien_name) values (a, 'conta_linea', lb, 'cambio', '{"importe":60.5}', '{"importe":70}', 'Persona Inventada');
  cl := jsonb_set(jsonb_set(cl, '{1,cobrar_cent}', '7000'), '{1,lineas,0,importeCent}', '7000');
  j := public.conta_cuotas_vigilar_guardar(e, '2027-01', date '2026-12-24', cl,
    jsonb_build_array(jsonb_build_object('cliente', 'Berta Cambia Inventada SL', 'concepto', null, 'motivo', 'Sumied cobraría 70,00 € y GoCardless 60,50 €')), false);
  select message into t from public.system_alert_queue where debounce_kind = 'cuotas_vigilar-' || e || '-2026-12-24';
  if (j ->> 'avisos')::int <> 1 or (j ->> 'cambios')::int <> 1 then raise exception 'PRUEBA CUO3 · 4a: %', j; end if;
  if t not like '%NO CUADRAN CON GOCARDLESS (1)%Sumied cobraría 70,00 € y GoCardless 60,50 €%' then raise exception 'PRUEBA CUO3 · 4b: %', t; end if;
  if t not like '%CAMBIOS DESDE LA NOCHE DEL 23/12/2026 (1)%Berta Cambia Inventada SL%antes 60,50 €%ahora 70,00 €%quién: Persona Inventada%' then raise exception 'PRUEBA CUO3 · 4c: %', t; end if;
  if (select severity from public.system_alert_queue where debounce_kind = 'cuotas_vigilar-' || e || '-2026-12-24') <> 'critico' then raise exception 'PRUEBA CUO3 · 4d'; end if;
  if t like '%Ana Lista%' then raise exception 'PRUEBA CUO3 · 4e: Ana no ha cambiado y sale.'; end if;

  -- 5 · aprobación vigente (la de A y B a 121,00 y 60,50): hoy A cuesta 130,00 y B sigue en 70,00; una fila abierta de «cambiada tras aprobar»
  insert into public.conta_cuota_aprobacion (account_id, company_id, mes, aprobada_por_name, clientes, huella, total_cent, n, n_cuotas)
  values (a, e, '2027-01', 'Aprobadora Inventada', jsonb_build_array(
      jsonb_build_object('party_id', pa, 'cliente', 'Ana Lista Inventada SL', 'cobrar_cent', 12100, 'gc_cent', 12100, 'lineas', jsonb_build_array(jsonb_build_object('asignacionId', la, 'texto', 'Gestión inventada', 'importeCent', 12100))),
      jsonb_build_object('party_id', pb, 'cliente', 'Berta Cambia Inventada SL', 'cobrar_cent', 6050, 'gc_cent', 6050, 'lineas', jsonb_build_array(jsonb_build_object('asignacionId', lb, 'texto', 'Laboral inventado', 'importeCent', 6050)))),
    '[]', 18150, 2, 2) returning id into ap;
  insert into public.conta_cuota_cambio_tras_aprobar (account_id, company_id, mes, aprobacion_id, tabla, linea_id, party_id, origen, antes, despues, quien_name)
  values (a, e, '2027-01', ap, 'conta_linea', la, pa, 'persona', '{"importe":121}', '{"importe":130}', 'Aprobadora Inventada');
  cl := jsonb_set(jsonb_set(cl, '{0,cobrar_cent}', '13000'), '{0,lineas,0,importeCent}', '13000');
  j := public.conta_cuotas_vigilar_guardar(e, '2027-01', date '2026-12-25', cl, '[]', false);
  select message into t from public.system_alert_queue where debounce_kind = 'cuotas_vigilar-' || e || '-2026-12-25';
  if t not like '%CAMBIADO RESPECTO A LO APROBADO (2)%Ana Lista Inventada SL: aprobado 121,00 €, ahora 130,00 €%Berta Cambia Inventada SL: aprobado 60,50 €, ahora 70,00 €%' then raise exception 'PRUEBA CUO3 · 5a: %', t; end if;
  if t not like '%CAMBIADAS TRAS APROBAR (1)%Cambiada tras aprobar · Ana Lista Inventada SL · conta_linea (persona, Aprobadora Inventada)%' then raise exception 'PRUEBA CUO3 · 5b: %', t; end if;
  if t like '%NO CUADRAN%' then raise exception 'PRUEBA CUO3 · 5c'; end if;

  -- 6 · tras el aviso: A avisada por 99,99 (la nota dice 130,00), con cargo de 125,00 en GoCardless; B con suscripción pausada por Sumied y activa; un cargo suelto de 15,00
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, total_cent, cobrar_cent, numero, emitida_at, gc_cobro_id, estado)
  values (a, e, pa, '2027-01', 'recibo:' || e || ':' || pa || ':2027-01', 13000, 13000, 'NC-2027-00071', now(), 'PAGOA', 'enviado') returning id into ra;
  insert into public.conta_recibo_evento (recibo_id, account_id, company_id, tipo, texto, detalle) values (ra, a, e, 'aviso_cargo', 'Aviso inventado', '{"total_cent": 9999, "cargo_el": "2027-01-04"}');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, suscripcion_gc_id, estado, fecha, importe) values
    (e, 'PAGOA', a, 'MDA', null, 'pending_submission', date '2027-01-04', 125.00),
    (e, 'PAGOX', a, 'MDX', null, 'pending_submission', date '2027-01-04', 15.00);
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, mandato_gc_id, nombre, importe, estado, al_mes) values (e, 'SUBB', a, 'CUB', 'MDB', 'Laboral inventado', 70, 'active', 70);
  insert into public.conta_cobro_pausa (lote, company_id, account_id, entorno, accion, estado, gc_suscripcion_id, cliente, quien_name) values (gen_random_uuid(), e, a, 'pruebas', 'pausar', 'hecha', 'SUBB', 'Berta Cambia Inventada SL', 'Sumied');
  j := public.conta_cuotas_vigilar_guardar(e, '2027-01', date '2026-12-26', cl, '[]', false);
  select message into t from public.system_alert_queue where debounce_kind = 'cuotas_vigilar-' || e || '-2026-12-26';
  if t not like '%DESPUÉS DEL AVISO%Ana Lista Inventada SL (NC-2027-00071): se avisó por 99,99 € y la nota dice 130,00 €%' then raise exception 'PRUEBA CUO3 · 6a: %', t; end if;
  if t not like '%se avisó por 99,99 € y el cargo en GoCardless es de 125,00 €%' then raise exception 'PRUEBA CUO3 · 6b: %', t; end if;
  if t not like '%Berta Cambia Inventada SL: la suscripción «Laboral inventado» la pausó Sumied y hoy está activa en GoCardless%' then raise exception 'PRUEBA CUO3 · 6c: %', t; end if;
  if t not like '%cargo de 15,00 € el 04/01 en GoCardless que no es de ninguna nota de Sumied%' then raise exception 'PRUEBA CUO3 · 6d: %', t; end if;

  -- 7 · pausada: no compara con GoCardless, aunque lleguen «problemas»
  j := public.conta_cuotas_vigilar_guardar(e, '2027-01', date '2026-12-27', cl, jsonb_build_array(jsonb_build_object('cliente', 'X', 'motivo', 'no debería salir')), true);
  select message into t from public.system_alert_queue where debounce_kind = 'cuotas_vigilar-' || e || '-2026-12-27';
  if t like '%NO CUADRAN%' or t not like '%ya pausó las suscripciones%' then raise exception 'PRUEBA CUO3 · 7: %', t; end if;

  -- 7b · notas paradas con GoCardless y nota ≠ aprobado, y la primera noche de otro mes no compara con el mes anterior
  j := public.conta_cuotas_vigilar_guardar(e, '2027-01', date '2026-12-28', cl, '[]', false, jsonb_build_array(jsonb_build_object('cliente', 'Carla Parada Inventada SL', 'motivo', 'su nota está parada y GoCardless le cobra 50,00 €')));
  select message into t from public.system_alert_queue where debounce_kind = 'cuotas_vigilar-' || e || '-2026-12-28';
  if t not like '%NOTAS PARADAS CON COBRO EN GOCARDLESS (1)%Carla Parada Inventada SL%' then raise exception 'PRUEBA CUO3 · 7b: %', t; end if;

  -- 8 · ventana: el 28 sí, el 29 no (cuotas_hasta manda sobre hasta)
  if not (public.conta_cuotas_vigilar_guardar(e, '2027-01', date '2026-12-28', cl, '[]', false) ->> 'hace')::boolean then raise exception 'PRUEBA CUO3 · 8a: el 28 debería vigilar.'; end if;
  if (public.conta_cuotas_vigilar_guardar(e, '2027-01', date '2026-12-29', cl, '[]', false) ->> 'hace')::boolean then raise exception 'PRUEBA CUO3 · 8b: el 29 no debería vigilar.'; end if;
  if (public.conta_cuotas_vigilar_guardar(e, '2027-02', date '2026-12-24', cl, '[]', false) ->> 'hace')::boolean then raise exception 'PRUEBA CUO3 · 8c: otro mes no se vigila.'; end if;
end $$;

-- 9 · permisos: solo el servicio
do $$
begin
  set local role authenticated;
  begin
    perform public.conta_cuotas_vigilar_guardar('cc300000-0000-4000-8000-000000000002', '2027-01', date '2026-12-22', '[]', '[]', false, '[]');
    raise exception 'PRUEBA CUO3 · 9a: un usuario ha podido pasar la vigilancia.';
  exception when insufficient_privilege then null; end;
  begin
    perform public.conta_pantalla_clientes_servicio('cc300000-0000-4000-8000-000000000002');
    raise exception 'PRUEBA CUO3 · 9b: un usuario ha podido leer por la puerta del servicio.';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;
-- 10 · la vuelta atrás (dentro de la transacción) deja la base como estaba
\i supabase/vuelta-atras/20261220T0230_bp84de_cuo3_vigilar_cuotas.down.sql
do $$ begin
  if to_regprocedure('public.conta_cuotas_vigilar_guardar(uuid,text,date,jsonb,jsonb,boolean,jsonb)') is not null or to_regclass('public.conta_cuota_vigilancia_foto') is not null or to_regclass('public.conta_cuota_vigilancia_hasta') is not null then
    raise exception 'PRUEBA CUO3 · 10: la vuelta atrás no deja la base como estaba.';
  end if;
end $$;
select 'CUO3 · prueba en verde' as resultado;
rollback;

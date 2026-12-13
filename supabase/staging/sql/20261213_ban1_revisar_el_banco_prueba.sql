-- supabase/staging/sql/20261213_ban1_revisar_el_banco_prueba.sql
--
-- SOLO STAGING. Prueba del BAN1 (20261213T1217_ban1_revisar_el_banco), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia.
-- Lo que añade: las tablas public.conta_banco_regla_est, public.conta_banco_peticion y public.conta_banco_revision, y las
-- funciones public.conta_banco_est_pasada, public.conta_banco_est_procesar, public.conta_banco_est_deshacer,
-- public.conta_banco_est_regla_guardar, public.conta_banco_est_regla_cambiar y public.conta_banco_est_contador.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como su usuario. Todo inventado (T11). Por sus CAMINOS
-- (regla 10: la escritura toca dinero del libro):
--   (Todo en 2031: lejos de los movimientos de las semillas.)
--   1. La pasada: casa lo seguro (una recibida guardada y una expedida por el mismo importe, únicas) sin añadir nada al
--      libro y poniendo el pago de la recibida; una regla que aprueba sola, dentro del margen, mete el otro gasto en el
--      libro; fuera del margen, «Por aprobar» con su porqué y fuera del libro; una regla que solo propone, «Por aprobar».
--   2. Procesar en bloque: aprobar como gasto (al libro, con el pago casado), personal, buscar (casar con una recibida del
--      libro: solo la marca pagada), pedir (correo PREPARADO, no enviado), aprobar lo propuesto, y «los próximos iguales»
--      (una regla que aprueba sola, con quién y cuándo). Todo o nada: una línea mala no deja ninguna.
--   3. Deshacer el lote: fuera del libro lo que puso, la regla creada borrada, y cada movimiento como estaba.
--   4. Deshacer lo de una regla: queda «sin casar» y la pasada no lo vuelve a aprobar.
--   5. Sin duplicados: la factura pedida que llega completa ESE cargo (por aprobar con esa recibida); al aprobarla se guarda
--      la recibida en el libro y NO se crea otro gasto.
--   6. Los contadores; quitar la aprobación de una regla; sin ser de la cuenta, no escribe.
--   7. La vuelta atrás (el fichero de verdad): no queda nada de lo añadido.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA BAN1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_banco_est_procesar(uuid,jsonb,jsonb,text)') is null then
    raise exception 'PRUEBA BAN1 · 0: falta la 20261213T1217 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 0 · Una actividad, un extracto con sus movimientos, una recibida guardada en el libro, otra sin guardar (la pedida que
--     llegará) y una expedida, inventados, de la empresa de la gestoría de ejemplo.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  tes constant uuid := 'c0e20000-0000-4000-8000-0000000000b0'; ext constant uuid := 'ba110000-0000-4000-8000-0000000000e1';
begin
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, erp10_number, vat_regime, income_group, expense_group)
  values ('ba110000-0000-4000-8000-0000000000a1', a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA BAN1',
          not exists (select 1 from public.company_activity where company_id = emp and is_main), 1, 'general', '01', '27');
  insert into public.bank_statement (id, account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (ext, a, emp, tes, 'fichero', 'excel', '2031-10-01', '2031-12-12', 10, 10, 0, 'sin_saldo', 'PRUEBA BAN1: sin saldos');
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, bank_concept, clean_concept, fingerprint, soft_fingerprint)
  select ('ba110000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, a, emp, tes, ext, f::date, f::date, imp, c, c, 'ban1-' || n, 'ban1s-' || n
    from (values (1, '2031-10-30', -310.50, 'RECIBO TESORERIA GENERAL SEGURIDAD SOCIAL'),
                 (2, '2031-11-30', -96.30, 'RECIBO TESORERIA GENERAL SEGURIDAD SOCIAL REGULARIZ'),
                 (3, '2031-10-31', -6.00, 'COMISION MANTENIMIENTO CUENTA'),
                 (4, '2031-12-05', -50.00, 'ADEUDO TELEFONIA DE MUESTRA SA'),
                 (5, '2031-12-05', 810.90, 'TRANSF. DE AGENCIA DE MUESTRA SA'),
                 (6, '2031-10-20', -14.52, 'ADEUDO DOMINIOS EJEMPLO SL RENOV ANUAL'),
                 (7, '2031-11-02', -200.00, 'REINTEGRO CAJERO OF. 0000'),
                 (8, '2031-11-15', -48.40, 'ADEUDO COWORKING EJEMPLO SL'),
                 (9, '2031-12-09', -145.20, 'TRANSF. A ASESORIA DE EJEMPLO SL'),
                 (10, '2031-11-20', -28.56, 'PAGO TARJ PAPELERIA EJEMPLO')) v(n, f, imp, c);
  -- La recibida de teléfono (50,00), guardada en el libro; las dos de la asesoría (72,60 + 72,60), guardadas; la de la
  -- papelería (28,56), sin guardar: es la que llegará después de pedirla.
  insert into public.supplier_invoice (id, account_id, company_id, status, invoice_number, invoice_date, issuer_name, issuer_tax_id, tax_base_total, tax_total, grand_total)
  values ('ba110000-0000-4000-8000-0000000002f1', a, emp, 'aprobada', 'TEL-52', '2031-12-01', 'TELEFONIA DE MUESTRA, S.A.', 'A00000099', 41.32, 8.68, 50.00),
         ('ba110000-0000-4000-8000-0000000002f2', a, emp, 'aprobada', '2026/A/0110', '2031-11-01', 'ASESORIA DE EJEMPLO, S.L.', 'B00000088', 60.00, 12.60, 72.60),
         ('ba110000-0000-4000-8000-0000000002f3', a, emp, 'aprobada', '2026/A/0120', '2031-12-01', 'ASESORIA DE EJEMPLO, S.L.', 'B00000088', 60.00, 12.60, 72.60),
         ('ba110000-0000-4000-8000-0000000002f4', a, emp, 'aprobada', 'PAP-77', '2031-11-20', 'PAPELERIA DE EJEMPLO, S.L.', 'B00000077', 23.60, 4.96, 28.56);
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero)
  values (a, emp, 'recibida', 'ba110000-0000-4000-8000-0000000002f1', '15', 1),
         (a, emp, 'recibida', 'ba110000-0000-4000-8000-0000000002f2', '14', 2),
         (a, emp, 'recibida', 'ba110000-0000-4000-8000-0000000002f3', '14', 3);
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, surcharge, surcharge_amount, withholding_amount, total, import_repeated)
  values ('ba110000-0000-4000-8000-0000000003f1', a, emp, 'emitida', 'factura', 'a_mano', 'BAN1', 2031, 35, 'BAN1/35', '2031-11-28',
          '{"nombre":"AGENCIA DE MUESTRA, S.A.","nif":"A00000022"}'::jsonb, 765, 160.65, false, 0, 114.75, 810.90, false);
end $$;
set constraints all immediate;

-- Como el usuario de la gestoría de ejemplo
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

do $$ begin
  if not public.current_user_is_admin_or_manager_of('c0e20000-0000-4000-8000-0000000000e0') then
    raise exception 'PRUEBA BAN1 · 0: el usuario de la gestoría de ejemplo no es administrador ni encargado de su cuenta en staging.';
  end if;
end $$;

-- 1 · Las reglas y la pasada
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; v public.conta_banco_revision; n int; v_regla uuid;
  m constant text := 'ba110000-0000-4000-8000-0000000001';
begin
  -- Una regla que aprueba sola (como si la hubiera creado «los próximos iguales»): la cuota de 310,50 ± 5 %.
  r := public.conta_banco_est_procesar(emp, jsonb_build_array(jsonb_build_object('movimiento', m || '01', 'accion', 'gasto', 'grupo', '08',
         'concepto', 'Cuota de autónomos', 'proximos', jsonb_build_object('contiene', 'TESORERIA GENERAL', 'margen', 5))));
  if r ->> 'texto' not like 'Procesados 1 movimiento: aprobados 1 gasto · 310,50 €%' then raise exception 'PRUEBA BAN1 · 1a: la frase no dice lo aprobado: %', r ->> 'texto'; end if;
  select * into v from public.conta_banco_revision where movement_id = (m || '01')::uuid;
  if v.estado <> 'aprobado' or v.otro_id is null or v.regla_creada_id is null then raise exception 'PRUEBA BAN1 · 1b: la cuota no quedó aprobada en el libro con su regla.'; end if;
  if not exists (select 1 from public.conta_otro_movimiento o join public.conta_otro_movimiento_linea l on l.movimiento_id = o.id
                  where o.id = v.otro_id and o.tipo = 'gasto' and o.fecha = '2031-10-30' and l.grupo = '08' and l.importe = 310.50 and o.cobro_medio = 'Cargo en cuenta') then
    raise exception 'PRUEBA BAN1 · 1c: el otro gasto del libro no es la cuota con su pago casado.';
  end if;
  select * into v_regla from public.conta_banco_regla_est where id = v.regla_creada_id and aprueba and aprobada_en is not null and aprobada_por_nombre is not null and margen_pct = 5;
  -- Una que solo propone: la comisión.
  r := public.conta_banco_est_regla_guardar(emp, jsonb_build_object('contiene', 'COMISION MANTENIMIENTO', 'signo', 'cargo', 'salida', 'gasto', 'grupo', '21', 'concepto', 'Comisión de mantenimiento'));
  if r ->> 'texto' not like '%solo propone%' then raise exception 'PRUEBA BAN1 · 1d: la regla que propone no lo dice: %', r ->> 'texto'; end if;

  r := public.conta_banco_est_pasada(emp, '2031-10-01', '2031-12-31');
  -- La regularización (96,30) se sale del ± 5 % de 310,50: por aprobar, con su porqué, y fuera del libro.
  select * into v from public.conta_banco_revision where movement_id = (m || '02')::uuid;
  if v.estado <> 'por_aprobar' or not v.fuera_margen or v.otro_id is not null or v.porque not like '%se sale del margen%' then
    raise exception 'PRUEBA BAN1 · 1e: la regularización fuera del margen no quedó por aprobar: % %', v.estado, v.porque;
  end if;
  select * into v from public.conta_banco_revision where movement_id = (m || '03')::uuid;
  if v.estado <> 'por_aprobar' or v.propuesta ->> 'grupo' <> '21' or v.otro_id is not null then raise exception 'PRUEBA BAN1 · 1f: la comisión no quedó por aprobar.'; end if;
  -- Lo seguro: el teléfono (50,00) con su recibida del libro, con el pago puesto; la transferencia (810,90) con la expedida.
  select * into v from public.conta_banco_revision where movement_id = (m || '04')::uuid;
  if v.estado <> 'casado' or v.documento <> 'recibida' or not v.cobro_puesto or v.fuente <> 'sumied' then raise exception 'PRUEBA BAN1 · 1g: el teléfono no se casó con su recibida.'; end if;
  if not exists (select 1 from public.conta_estimacion_grupo where documento_id = 'ba110000-0000-4000-8000-0000000002f1' and cobro_fecha = '2031-12-05' and cobro_importe = 50) then
    raise exception 'PRUEBA BAN1 · 1h: casar no marcó pagada la recibida.';
  end if;
  select * into v from public.conta_banco_revision where movement_id = (m || '05')::uuid;
  if v.estado <> 'casado' or v.documento <> 'emitida' then raise exception 'PRUEBA BAN1 · 1i: la transferencia no se casó con la expedida.'; end if;
  -- Las dos de la asesoría son del mismo importe (72,60): no hay una sola, no se casa sola. Ni nada más se ha aprobado.
  select count(*) into n from public.conta_banco_revision where company_id = emp and estado = 'aprobado';
  if n <> 1 then raise exception 'PRUEBA BAN1 · 1j: la pasada aprobó algo que no era de una regla aprobada (% aprobados).', n; end if;
  -- Pasar dos veces no cambia nada.
  r := public.conta_banco_est_pasada(emp, '2031-10-01', '2031-12-31');
  if (r ->> 'casados')::int + (r ->> 'por_regla')::int + (r ->> 'propuestos')::int + (r ->> 'fuera_margen')::int <> 0 then raise exception 'PRUEBA BAN1 · 1k: la segunda pasada volvió a hacer cosas: %', r; end if;
end $$;

-- 2 · Procesar en bloque, y que sea todo o nada
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; v public.conta_banco_revision; n int; v_otros int; m constant text := 'ba110000-0000-4000-8000-0000000001';
  v_lote uuid;
begin
  select count(*) into v_otros from public.conta_otro_movimiento where company_id = emp;
  -- Una mala (buscar con facturas que no cuadran) para todas.
  begin
    perform public.conta_banco_est_procesar(emp, jsonb_build_array(
      jsonb_build_object('movimiento', m || '07', 'accion', 'personal'),
      jsonb_build_object('movimiento', m || '09', 'accion', 'buscar', 'documento', 'recibida', 'facturas', jsonb_build_array('ba110000-0000-4000-8000-0000000002f2'))));
    raise exception 'PRUEBA BAN1 · 2a: casar 145,20 con 72,60 no paró.';
  exception when sqlstate '22023' then
    if sqlerrm not like '%no cuadra%No se ha procesado ninguno%' then raise exception 'PRUEBA BAN1 · 2a: la frase no dice por qué: %', sqlerrm; end if;
  end;
  if exists (select 1 from public.conta_banco_revision where movement_id = (m || '07')::uuid) then raise exception 'PRUEBA BAN1 · 2b: el bloque malo dejó una línea hecha.'; end if;

  r := public.conta_banco_est_procesar(emp, jsonb_build_array(
      jsonb_build_object('movimiento', m || '06', 'accion', 'gasto', 'grupo', '18', 'concepto', 'Renovación del dominio', 'tercero', 'DOMINIOS EJEMPLO, S.L.'),
      jsonb_build_object('movimiento', m || '07', 'accion', 'personal'),
      jsonb_build_object('movimiento', m || '09', 'accion', 'buscar', 'documento', 'recibida', 'facturas', jsonb_build_array('ba110000-0000-4000-8000-0000000002f2', 'ba110000-0000-4000-8000-0000000002f3')),
      jsonb_build_object('movimiento', m || '08', 'accion', 'pedir'),
      jsonb_build_object('movimiento', m || '10', 'accion', 'pedir'),
      jsonb_build_object('movimiento', m || '03', 'accion', 'aprobar')),
    jsonb_build_object('para', 'titular@ejemplo.es', 'asunto', 'Nos faltan 2 facturas de tu banco', 'cuerpo', 'Hola: nos faltan estas facturas.', 'recordatorio', true));
  v_lote := (r ->> 'lote')::uuid;
  if r ->> 'texto' not like 'Procesados 6 movimientos: aprobados 2 gastos · 20,52 €; apartados 1 · 200,00 €; casados con facturas del libro 1 · 145,20 €; 2 facturas pedidas en un correo preparado para titular@ejemplo.es (no se ha enviado%' then
    raise exception 'PRUEBA BAN1 · 2c: la frase no dice lo hecho: %', r ->> 'texto';
  end if;
  select count(*) into n from public.conta_otro_movimiento where company_id = emp;
  if n <> v_otros + 2 then raise exception 'PRUEBA BAN1 · 2d: tenían que entrar 2 otros gastos en el libro (el dominio y la comisión), entraron %.', n - v_otros; end if;
  if not exists (select 1 from public.conta_banco_peticion where id = (r ->> 'peticion')::uuid and estado = 'preparada' and cardinality(movimientos) = 2 and enviada_en is null and recordatorio_el is not null) then
    raise exception 'PRUEBA BAN1 · 2e: el correo no quedó preparado y sin enviar con sus 2 cargos y su recordatorio.';
  end if;
  if (select count(*) from public.conta_estimacion_grupo where documento_id in ('ba110000-0000-4000-8000-0000000002f2', 'ba110000-0000-4000-8000-0000000002f3') and cobro_fecha = '2031-12-09') <> 2 then
    raise exception 'PRUEBA BAN1 · 2f: casar no marcó pagadas las dos de la asesoría.';
  end if;
  -- Lo ya decidido no se vuelve a procesar.
  begin
    perform public.conta_banco_est_procesar(emp, jsonb_build_array(jsonb_build_object('movimiento', m || '07', 'accion', 'no_gasto')));
    raise exception 'PRUEBA BAN1 · 2g: procesar dos veces el mismo no paró.';
  exception when sqlstate '22023' then null; end;
  -- Un gasto no se aprueba en un abono; no se casa una factura ya casada.
  begin
    perform public.conta_banco_est_procesar(emp, jsonb_build_array(jsonb_build_object('movimiento', m || '02', 'accion', 'buscar', 'documento', 'recibida',
      'facturas', jsonb_build_array('ba110000-0000-4000-8000-0000000002f1'))));
    raise exception 'PRUEBA BAN1 · 2h: casar con una factura de otro importe ya casada no paró.';
  exception when sqlstate '22023' then null; end;

  -- 3 · Deshacer el lote: todo como estaba.
  r := public.conta_banco_est_deshacer(emp, v_lote, null);
  if (r ->> 'deshechos')::int <> 6 then raise exception 'PRUEBA BAN1 · 3a: el lote no se deshizo entero: %', r; end if;
  select count(*) into n from public.conta_otro_movimiento where company_id = emp;
  if n <> v_otros then raise exception 'PRUEBA BAN1 · 3b: deshacer no quitó del libro los otros gastos.'; end if;
  select * into v from public.conta_banco_revision where movement_id = (m || '03')::uuid;
  if v.estado <> 'por_aprobar' or v.propuesta ->> 'grupo' <> '21' then raise exception 'PRUEBA BAN1 · 3c: la comisión no volvió a «Por aprobar».'; end if;
  if exists (select 1 from public.conta_banco_revision where movement_id in ((m || '06')::uuid, (m || '07')::uuid, (m || '08')::uuid, (m || '09')::uuid, (m || '10')::uuid)) then
    raise exception 'PRUEBA BAN1 · 3d: deshacer dejó filas de lo que estaba sin casar.';
  end if;
  if exists (select 1 from public.conta_estimacion_grupo where documento_id in ('ba110000-0000-4000-8000-0000000002f2', 'ba110000-0000-4000-8000-0000000002f3') and cobro_fecha is not null) then
    raise exception 'PRUEBA BAN1 · 3e: deshacer no quitó el pago de las dos de la asesoría.';
  end if;
  if not exists (select 1 from public.conta_banco_peticion where company_id = emp and estado = 'anulada' and cardinality(movimientos) = 1) then raise exception 'PRUEBA BAN1 · 3f: el correo preparado no quedó anulado.'; end if;
end $$;

-- 4 · Deshacer lo de una regla: «sin casar», y la pasada no lo vuelve a aprobar. Quitar la aprobación.
-- Un cargo nuevo de la cuota (315,00, dentro del ± 5 %), como si llegara en el extracto siguiente (lo mete la importación,
-- no la persona: sin su papel).
reset role;
insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, bank_concept, clean_concept, fingerprint, soft_fingerprint)
values ('ba110000-0000-4000-8000-000000000111', 'c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e3', 'c0e20000-0000-4000-8000-0000000000b0',
        'ba110000-0000-4000-8000-0000000000e1', '2031-11-30', '2031-11-30', -315.00, 'RECIBO TESORERIA GENERAL SEGURIDAD SOCIAL', 'RECIBO TESORERIA GENERAL SEGURIDAD SOCIAL', 'ban1-11', 'ban1s-11');
set local role authenticated;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; v public.conta_banco_revision; v_regla uuid; m constant text := 'ba110000-0000-4000-8000-0000000001';
begin
  -- La pasada: lo aprueba la regla, dentro del margen.
  r := public.conta_banco_est_pasada(emp, '2031-10-01', '2031-12-31');
  select * into v from public.conta_banco_revision where movement_id = (m || '11')::uuid;
  if v.estado <> 'aprobado' or v.fuente <> 'regla' or v.otro_id is null or v.porque not like 'Regla %dentro del margen. La aprobó %' then
    raise exception 'PRUEBA BAN1 · 4a: la regla no aprobó la cuota dentro del margen: % %', v.estado, v.porque;
  end if;
  v_regla := v.regla_id;
  r := public.conta_banco_est_deshacer(emp, null, array[(m || '11')::uuid]);
  select * into v from public.conta_banco_revision where movement_id = (m || '11')::uuid;
  if v.estado <> 'sin_casar' or exists (select 1 from public.conta_otro_movimiento o where o.company_id = emp and o.fecha = '2031-11-30') then
    raise exception 'PRUEBA BAN1 · 4b: deshacer lo de la regla no lo dejó sin casar y fuera del libro.';
  end if;
  r := public.conta_banco_est_pasada(emp, '2031-10-01', '2031-12-31');
  if (select estado from public.conta_banco_revision where movement_id = (m || '11')::uuid) <> 'sin_casar' then raise exception 'PRUEBA BAN1 · 4c: la pasada volvió a aprobar lo deshecho.'; end if;
  r := public.conta_banco_est_regla_cambiar(emp, v_regla, 'quitar_aprobacion');
  if r ->> 'texto' not like '%solo propone%' or not exists (select 1 from public.conta_banco_regla_est where id = v_regla and not aprueba and quitada_en is not null) then
    raise exception 'PRUEBA BAN1 · 4d: quitar la aprobación no la dejó en solo propone.';
  end if;
end $$;

-- 5 · Sin duplicados: la pedida que llega completa ese cargo
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; r jsonb; v public.conta_banco_revision; v_otros int; m constant text := 'ba110000-0000-4000-8000-0000000001';
begin
  r := public.conta_banco_est_procesar(emp, jsonb_build_array(jsonb_build_object('movimiento', m || '10', 'accion', 'pedir')),
    jsonb_build_object('para', 'titular@ejemplo.es', 'asunto', 'Nos falta 1 factura', 'cuerpo', 'Hola.', 'recordatorio', false));
  r := public.conta_banco_est_pasada(emp, '2031-10-01', '2031-12-31');
  if (r ->> 'llegadas')::int <> 1 then raise exception 'PRUEBA BAN1 · 5a: la factura de la papelería no se vio llegar: %', r; end if;
  select * into v from public.conta_banco_revision where movement_id = (m || '10')::uuid;
  if v.estado <> 'por_aprobar' or v.propuesta ->> 'destino' <> 'recibida' or v.propuesta ->> 'documento_id' <> 'ba110000-0000-4000-8000-0000000002f4' then
    raise exception 'PRUEBA BAN1 · 5b: la pedida que llegó no quedó por aprobar con su factura.';
  end if;
  select count(*) into v_otros from public.conta_otro_movimiento where company_id = emp;
  r := public.conta_banco_est_procesar(emp, jsonb_build_array(jsonb_build_object('movimiento', m || '10', 'accion', 'aprobar', 'grupo', '03')));
  if (select count(*) from public.conta_otro_movimiento where company_id = emp) <> v_otros then raise exception 'PRUEBA BAN1 · 5c: al aprobar la pedida se creó otro gasto (duplicado).'; end if;
  if not exists (select 1 from public.conta_estimacion_grupo where documento = 'recibida' and documento_id = 'ba110000-0000-4000-8000-0000000002f4' and grupo = '03' and cobro_fecha = '2031-11-20' and numero is not null) then
    raise exception 'PRUEBA BAN1 · 5d: la recibida de la papelería no entró en el libro con su pago.';
  end if;
  -- Deshacerlo la saca del libro y vuelve a «Por aprobar» con la factura.
  r := public.conta_banco_est_deshacer(emp, null, array[(m || '10')::uuid]);
  if exists (select 1 from public.conta_estimacion_grupo where documento_id = 'ba110000-0000-4000-8000-0000000002f4') then raise exception 'PRUEBA BAN1 · 5e: deshacer no sacó la recibida del libro.'; end if;
  if (select estado from public.conta_banco_revision where movement_id = (m || '10')::uuid) <> 'por_aprobar' then raise exception 'PRUEBA BAN1 · 5f: no volvió a «Por aprobar».'; end if;
end $$;

-- 6 · Los contadores y sin ser de la cuenta
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; c jsonb;
begin
  c := public.conta_banco_est_contador(emp, '2031-10-01', '2031-12-31');
  -- Sin gasto: dominio 14,52 + cajero 200 + coworking 48,40 + asesoría 145,20 + la cuota deshecha 315 = 723,12 (5).
  -- Por aprobar: regularización 96,30 + comisión 6,00 + papelería 28,56 = 130,86 (3). Abonos sin ingreso: 0.
  if (c -> 'cargos_sin_gasto' ->> 'n')::int <> 5 or (c -> 'cargos_sin_gasto' ->> 'importe')::numeric <> 723.12
     or (c -> 'por_aprobar' ->> 'n')::int <> 3 or (c -> 'por_aprobar' ->> 'importe')::numeric <> 130.86 or (c -> 'abonos_sin_ingreso' ->> 'n')::int <> 0 then
    raise exception 'PRUEBA BAN1 · 6a: los contadores no cuadran: %', c;
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000dead","role":"authenticated"}', true);
do $$ begin
  begin
    perform public.conta_banco_est_procesar('c0e20000-0000-4000-8000-0000000000e3', jsonb_build_array(jsonb_build_object('movimiento', 'ba110000-0000-4000-8000-000000000107', 'accion', 'personal')));
    raise exception 'PRUEBA BAN1 · 6b: alguien de fuera de la cuenta procesó un movimiento.';
  exception when sqlstate 'P0002' or sqlstate '42501' then null; end;
end $$;
reset role;

-- 7 · La vuelta atrás, con datos dentro
\i supabase/vuelta-atras/20261213T1217_ban1_revisar_el_banco.down.sql
do $$ begin
  if to_regclass('public.conta_banco_revision') is not null or to_regclass('public.conta_banco_regla_est') is not null or to_regclass('public.conta_banco_peticion') is not null
     or to_regprocedure('public.conta_banco_est_procesar(uuid,jsonb,jsonb,text)') is not null or to_regprocedure('public._conta_banco_est_eur(numeric)') is not null then
    raise exception 'PRUEBA BAN1 · 7: la vuelta atrás dejó algo.';
  end if;
  if to_regprocedure('public.conta_estimacion_guardar(uuid,text,uuid,text,uuid,jsonb,text)') is null then raise exception 'PRUEBA BAN1 · 7: la vuelta atrás se llevó lo del AUT1b.'; end if;
end $$;

rollback;

-- supabase/staging/sql/20261213_ban2_remesas_gocardless_prueba.sql
--
-- SOLO STAGING. Prueba del BAN2 (20261213T1835_ban2_remesas_gocardless), que el ensayo de staging pone delante en la misma
-- sesión. Todo en una transacción con ROLLBACK: staging no cambia.
-- Lo que añade: la columna public.conta_banco_revision.gc_payout_id (con su índice conta_banco_revision_payout), la tabla
-- public.conta_banco_comision y las funciones public.conta_banco_est_remesas_casar, public.conta_banco_est_comision_procesar
-- y public.conta_banco_est_deshacer_remesas.
--
-- En la gestoría de ejemplo del núcleo (semillas K02, K04 y K05), como su usuario. Todo inventado (T11), en 2031. Por sus
-- CAMINOS (regla 10: la comisión es dinero del libro):
--   1. Casar: dos remesas casan con su payout (con las facturas emitidas de sus cobros, sin añadir nada al libro) y su
--      comisión queda «Por aprobar»; una sin ninguna factura, un importe distinto y un payout ya usado se saltan con su
--      porqué; pasar dos veces no cambia nada.
--   2. Comisión aprobada: entra en el libro como otro gasto (grupo 21, GoCardless); todo o nada si una línea falla.
--   3. Comisión apartada junto con una línea de BAN1, en un solo lote; Deshacer el lote devuelve las dos.
--   4. Deshacer una comisión aprobada la saca del libro y vuelve a «Por aprobar».
--   5. Deshacer el casado de una remesa se lleva su comisión (y su gasto) y libera el payout; ese abono no se vuelve a casar
--      solo.
--   6. Sin ser de la cuenta, no escribe.
--   7. La vuelta atrás (el fichero de verdad): no queda nada de lo añadido, y lo de BAN1 sigue.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA BAN2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_banco_est_remesas_casar(uuid,jsonb)') is null then
    raise exception 'PRUEBA BAN2 · 0: falta la 20261213T1835 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 0 · Una actividad, un extracto con sus abonos de GoCardless, tres remesas con sus cobros y tres facturas emitidas,
--     inventados, de la empresa de la gestoría de ejemplo.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  tes constant uuid := 'c0e20000-0000-4000-8000-0000000000b0'; ext constant uuid := 'ba220000-0000-4000-8000-0000000000e1';
begin
  insert into public.company_activity (id, account_id, company_id, kind, cnae_version, description, is_main, erp10_number, vat_regime, income_group, expense_group)
  values ('ba220000-0000-4000-8000-0000000000a1', a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA BAN2',
          not exists (select 1 from public.company_activity where company_id = emp and is_main), 1, 'general', '01', '27');
  insert into public.bank_statement (id, account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (ext, a, emp, tes, 'fichero', 'excel', '2031-11-01', '2031-11-30', 6, 6, 0, 'sin_saldo', 'PRUEBA BAN2: sin saldos');
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, bank_concept, clean_concept, fingerprint, soft_fingerprint)
  select ('ba220000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, a, emp, tes, ext, f::date, f::date, imp, c, c, 'ban2-' || n, 'ban2s-' || n
    from (values (21, '2031-11-18', 166.88, 'TRANSFER INMEDIATA · GOCARDLESS SAS'),
                 (22, '2031-11-19', 157.89, 'TRANSFER INMEDIATA · GOCARDLESS SAS'),
                 (23, '2031-11-20', 73.07, 'TRANSFER INMEDIATA · GOCARDLESS SAS'),
                 (24, '2031-11-21', 99.00, 'TRANSFER INMEDIATA · GOCARDLESS SAS'),
                 (25, '2031-11-19', 166.88, 'TRANSFER INMEDIATA · GOCARDLESS SAS'),
                 (26, '2031-11-22', -40.00, 'REINTEGRO CAJERO OF. 0000')) v(n, f, imp, c);
  insert into public.conta_gc_payout (company_id, gc_id, account_id, estado, llegada, importe, comision, moneda, referencia)
  values (emp, 'PO-BAN2-T1', a, 'paid', '2031-11-18', 166.88, 2.72, 'EUR', 'EJEMPLO-T1'),
         (emp, 'PO-BAN2-T2', a, 'paid', '2031-11-19', 157.89, 2.61, 'EUR', 'EJEMPLO-T2'),
         (emp, 'PO-BAN2-T3', a, 'paid', '2031-11-20', 73.07, 1.13, 'EUR', 'EJEMPLO-T3');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda, payout_gc_id, descripcion)
  values (emp, 'PM-BAN2-1A', a, 'paid_out', '2031-11-14', 53.00, 'EUR', 'PO-BAN2-T1', 'Cuota de ejemplo'),
         (emp, 'PM-BAN2-1B', a, 'paid_out', '2031-11-14', 53.00, 'EUR', 'PO-BAN2-T1', 'Cuota de ejemplo'),
         (emp, 'PM-BAN2-1C', a, 'paid_out', '2031-11-14', 63.60, 'EUR', 'PO-BAN2-T1', 'Cuota sin factura'),
         (emp, 'PM-BAN2-2A', a, 'paid_out', '2031-11-15', 160.50, 'EUR', 'PO-BAN2-T2', 'Cuota de ejemplo'),
         (emp, 'PM-BAN2-3A', a, 'paid_out', '2031-11-16', 74.20, 'EUR', 'PO-BAN2-T3', 'Cuota sin factura');
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, surcharge, surcharge_amount, withholding_amount, total, import_repeated)
  values ('ba220000-0000-4000-8000-0000000003f1', a, emp, 'emitida', 'factura', 'a_mano', 'BAN2', 2031, 1, 'BAN2/1', '2031-11-01', '{"nombre":"ALUMNO DE EJEMPLO UNO","nif":"00000000T"}'::jsonb, 43.80, 9.20, false, 0, 0, 53.00, false),
         ('ba220000-0000-4000-8000-0000000003f2', a, emp, 'emitida', 'factura', 'a_mano', 'BAN2', 2031, 2, 'BAN2/2', '2031-11-01', '{"nombre":"ALUMNA DE EJEMPLO DOS","nif":"00000000T"}'::jsonb, 43.80, 9.20, false, 0, 0, 53.00, false),
         ('ba220000-0000-4000-8000-0000000003f3', a, emp, 'emitida', 'factura', 'a_mano', 'BAN2', 2031, 3, 'BAN2/3', '2031-11-01', '{"nombre":"AGENCIA DE MUESTRA, S.A.","nif":"A00000022"}'::jsonb, 132.64, 27.86, false, 0, 0, 160.50, false);
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id)
  values (emp, a, 'PM-BAN2-1A', 'ba220000-0000-4000-8000-0000000003f1'), (emp, a, 'PM-BAN2-1B', 'ba220000-0000-4000-8000-0000000003f2'),
         (emp, a, 'PM-BAN2-2A', 'ba220000-0000-4000-8000-0000000003f3');
end $$;
set constraints all immediate;

-- Como el usuario de la gestoría de ejemplo
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;

-- 1 · Casar las remesas
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; m constant text := 'ba220000-0000-4000-8000-0000000001'; r jsonb; v public.conta_banco_revision;
  c public.conta_banco_comision; v_otros int;
begin
  select count(*) into v_otros from public.conta_otro_movimiento where company_id = emp;
  r := public.conta_banco_est_remesas_casar(emp, jsonb_build_array(
    jsonb_build_object('movimiento', m || '21', 'payout', 'PO-BAN2-T1'), jsonb_build_object('movimiento', m || '22', 'payout', 'PO-BAN2-T2'),
    jsonb_build_object('movimiento', m || '23', 'payout', 'PO-BAN2-T3'), jsonb_build_object('movimiento', m || '24', 'payout', 'PO-BAN2-T1'),
    jsonb_build_object('movimiento', m || '25', 'payout', 'PO-BAN2-T1')));
  if (r ->> 'casadas')::int <> 2 or (r ->> 'comisiones')::int <> 2 or jsonb_array_length(r -> 'saltadas') <> 3 then raise exception 'PRUEBA BAN2 · 1a: no casó lo que tocaba: %', r; end if;
  if r ->> 'texto' <> '2 remesas de GoCardless casadas con sus cobros (las facturas ya están en el libro) y 2 comisiones por aprobar.' then raise exception 'PRUEBA BAN2 · 1b: la frase: %', r ->> 'texto'; end if;
  if (select string_agg(x ->> 'porque', ' | ' order by x ->> 'movimiento') from jsonb_array_elements(r -> 'saltadas') x)
     <> 'su único cobro no tiene una factura en el libro | GoCardless abonó 166,88 € y el movimiento es de 99,00 € | esa remesa ya está casada con otro movimiento' then
    raise exception 'PRUEBA BAN2 · 1c: los porqués de lo saltado: %', r -> 'saltadas';
  end if;
  select * into v from public.conta_banco_revision where movement_id = (m || '21')::uuid;
  if v.estado <> 'casado' or v.fuente <> 'sumied' or v.documento <> 'emitida' or v.gc_payout_id <> 'PO-BAN2-T1'
     or v.documento_ids @> array['ba220000-0000-4000-8000-0000000003f1'::uuid, 'ba220000-0000-4000-8000-0000000003f2'::uuid] is not true or cardinality(v.documento_ids) <> 2
     or v.porque <> 'Remesa de GoCardless del 18/11 · 2 cobros de facturas que ya están en el libro' then
    raise exception 'PRUEBA BAN2 · 1d: la remesa del 18/11 no quedó casada con sus facturas: % %', v.estado, v.porque;
  end if;
  select * into c from public.conta_banco_comision where movement_id = (m || '21')::uuid;
  if c.estado <> 'por_aprobar' or c.importe <> 2.72 or c.grupo <> '21' or c.otro_id is not null or c.concepto <> 'Comisión GoCardless · remesa 18/11' then
    raise exception 'PRUEBA BAN2 · 1e: la comisión no quedó por aprobar: %', to_jsonb(c);
  end if;
  if (select count(*) from public.conta_otro_movimiento where company_id = emp) <> v_otros then raise exception 'PRUEBA BAN2 · 1f: casar añadió algo al libro.'; end if;
  if exists (select 1 from public.conta_banco_revision where movement_id in ((m || '23')::uuid, (m || '24')::uuid, (m || '25')::uuid)) then
    raise exception 'PRUEBA BAN2 · 1g: lo saltado dejó una revisión.';
  end if;
  -- Dos veces: nada.
  r := public.conta_banco_est_remesas_casar(emp, jsonb_build_array(jsonb_build_object('movimiento', m || '21', 'payout', 'PO-BAN2-T1')));
  if (r ->> 'casadas')::int <> 0 or (r ->> 'comisiones')::int <> 0 then raise exception 'PRUEBA BAN2 · 1h: la segunda pasada volvió a casar: %', r; end if;
end $$;

-- 2 · Comisión aprobada, y todo o nada
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; m constant text := 'ba220000-0000-4000-8000-0000000001'; r jsonb;
  c1 uuid; c2 uuid; c public.conta_banco_comision;
begin
  select id into c1 from public.conta_banco_comision where movement_id = (m || '21')::uuid;
  select id into c2 from public.conta_banco_comision where movement_id = (m || '22')::uuid;
  r := public.conta_banco_est_comision_procesar(emp, jsonb_build_array(jsonb_build_object('comision', c1, 'accion', 'aprobar')));
  if r ->> 'texto' <> 'Procesado: 1 comisión de GoCardless aprobada en el libro · 2,72 €.' then raise exception 'PRUEBA BAN2 · 2a: la frase: %', r ->> 'texto'; end if;
  select * into c from public.conta_banco_comision where id = c1;
  if c.estado <> 'aprobado' or c.otro_id is null or c.lote is null or c.quien_nombre is null then raise exception 'PRUEBA BAN2 · 2b: no quedó aprobada con quién.'; end if;
  if not exists (select 1 from public.conta_otro_movimiento o join public.conta_otro_movimiento_linea l on l.movimiento_id = o.id
                  where o.id = c.otro_id and o.tipo = 'gasto' and o.fecha = '2031-11-18' and o.tercero_nombre = 'GoCardless' and l.grupo = '21' and l.importe = 2.72
                    and o.cobro_medio = 'Descontado de la remesa') then
    raise exception 'PRUEBA BAN2 · 2c: el otro gasto del libro no es la comisión.';
  end if;
  -- Una mala (la ya aprobada) para todas: la del 19/11 sigue por aprobar.
  begin
    perform public.conta_banco_est_comision_procesar(emp, jsonb_build_array(jsonb_build_object('comision', c2, 'accion', 'aprobar'), jsonb_build_object('comision', c1, 'accion', 'aprobar')));
    raise exception 'PRUEBA BAN2 · 2d: aprobó dos veces la misma comisión.';
  exception when sqlstate '22023' then null; end;
  if (select estado from public.conta_banco_comision where id = c2) <> 'por_aprobar' then raise exception 'PRUEBA BAN2 · 2e: no fue todo o nada.'; end if;
  if (select count(*) from public.conta_otro_movimiento o join public.conta_banco_comision k on k.otro_id = o.id where k.company_id = emp) <> 1 then raise exception 'PRUEBA BAN2 · 2f: quedó un gasto de más.'; end if;
end $$;

-- 3 · Comisión apartada junto con una línea de BAN1, y Deshacer el lote
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; m constant text := 'ba220000-0000-4000-8000-0000000001'; r jsonb; c2 uuid; v_lote uuid;
begin
  select id into c2 from public.conta_banco_comision where movement_id = (m || '22')::uuid;
  r := public.conta_banco_est_comision_procesar(emp, jsonb_build_array(jsonb_build_object('comision', c2, 'accion', 'no_gasto')),
         jsonb_build_array(jsonb_build_object('movimiento', m || '26', 'accion', 'personal')));
  v_lote := (r ->> 'lote')::uuid;
  if r ->> 'texto' not like 'Procesados 1 movimiento: apartados 1 · 40,00 €. Y 1 comisión apartada (no es un gasto) · 2,61 €.' then raise exception 'PRUEBA BAN2 · 3a: la frase: %', r ->> 'texto'; end if;
  if (select estado from public.conta_banco_comision where id = c2) <> 'apartado' or (select lote from public.conta_banco_comision where id = c2) <> v_lote
     or (select lote from public.conta_banco_revision where movement_id = (m || '26')::uuid) <> v_lote then
    raise exception 'PRUEBA BAN2 · 3b: no quedaron en el mismo lote.';
  end if;
  r := public.conta_banco_est_deshacer_remesas(emp, v_lote);
  if (select estado from public.conta_banco_comision where id = c2) <> 'por_aprobar' or exists (select 1 from public.conta_banco_revision where movement_id = (m || '26')::uuid) then
    raise exception 'PRUEBA BAN2 · 3c: deshacer el lote no devolvió las dos: %', r ->> 'texto';
  end if;
  if r ->> 'texto' <> 'Deshecho: 1 movimiento vuelve como estaba; 1 comisión de GoCardless otra vez por aprobar; lo que había entrado en el libro ya no está.' then
    raise exception 'PRUEBA BAN2 · 3d: la frase: %', r ->> 'texto';
  end if;
end $$;

-- 4 · Deshacer una comisión aprobada
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; m constant text := 'ba220000-0000-4000-8000-0000000001'; c public.conta_banco_comision; r jsonb;
begin
  select * into c from public.conta_banco_comision where movement_id = (m || '21')::uuid;
  r := public.conta_banco_est_deshacer_remesas(emp, null, null, array[c.id]);
  if exists (select 1 from public.conta_otro_movimiento where id = c.otro_id) then raise exception 'PRUEBA BAN2 · 4a: el gasto de la comisión sigue en el libro.'; end if;
  if (select estado from public.conta_banco_comision where id = c.id) <> 'por_aprobar' then raise exception 'PRUEBA BAN2 · 4b: no volvió a «Por aprobar».'; end if;
  if (select estado from public.conta_banco_revision where movement_id = (m || '21')::uuid) <> 'casado' then raise exception 'PRUEBA BAN2 · 4c: deshacer la comisión deshizo la remesa.'; end if;
end $$;

-- 5 · Deshacer el casado de una remesa (con su comisión aprobada)
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; m constant text := 'ba220000-0000-4000-8000-0000000001'; c public.conta_banco_comision; r jsonb; v public.conta_banco_revision;
begin
  select * into c from public.conta_banco_comision where movement_id = (m || '21')::uuid;
  perform public.conta_banco_est_comision_procesar(emp, jsonb_build_array(jsonb_build_object('comision', c.id, 'accion', 'aprobar')));
  select * into c from public.conta_banco_comision where id = c.id;
  r := public.conta_banco_est_deshacer_remesas(emp, null, array[(m || '21')::uuid]);
  if r ->> 'texto' <> 'Deshecho: 1 movimiento vuelve como estaba; 1 comisión de esas remesas fuera; lo que había entrado en el libro ya no está.' then
    raise exception 'PRUEBA BAN2 · 5a: la frase: %', r ->> 'texto';
  end if;
  select * into v from public.conta_banco_revision where movement_id = (m || '21')::uuid;
  if v.estado <> 'sin_casar' or v.gc_payout_id is not null then raise exception 'PRUEBA BAN2 · 5b: el abono no quedó sin casar y sin remesa: % %', v.estado, v.gc_payout_id; end if;
  if exists (select 1 from public.conta_banco_comision where id = c.id) or exists (select 1 from public.conta_otro_movimiento where id = c.otro_id) then
    raise exception 'PRUEBA BAN2 · 5c: la comisión o su gasto siguen.';
  end if;
  -- No se vuelve a casar solo; y el payout queda libre para otro abono.
  r := public.conta_banco_est_remesas_casar(emp, jsonb_build_array(jsonb_build_object('movimiento', m || '21', 'payout', 'PO-BAN2-T1'),
         jsonb_build_object('movimiento', m || '25', 'payout', 'PO-BAN2-T1')));
  if (r ->> 'casadas')::int <> 1 or (select gc_payout_id from public.conta_banco_revision where movement_id = (m || '25')::uuid) <> 'PO-BAN2-T1'
     or (r -> 'saltadas' -> 0 ->> 'porque') <> 'ya está revisado' then
    raise exception 'PRUEBA BAN2 · 5d: %', r;
  end if;
end $$;

-- 6 · Sin ser de la cuenta, no escribe
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000dead","role":"authenticated"}', true);
do $$ begin
  begin
    perform public.conta_banco_est_remesas_casar('c0e20000-0000-4000-8000-0000000000e3', jsonb_build_array(jsonb_build_object('movimiento', 'ba220000-0000-4000-8000-000000000123', 'payout', 'PO-BAN2-T3')));
    raise exception 'PRUEBA BAN2 · 6: alguien de fuera de la cuenta casó una remesa.';
  exception when sqlstate 'P0002' or sqlstate '42501' then null; end;
end $$;
reset role;

-- 7 · La vuelta atrás, con datos dentro
\i supabase/vuelta-atras/20261213T1835_ban2_remesas_gocardless.down.sql
do $$ begin
  if to_regclass('public.conta_banco_comision') is not null or to_regprocedure('public.conta_banco_est_remesas_casar(uuid,jsonb)') is not null
     or to_regprocedure('public.conta_banco_est_comision_procesar(uuid,jsonb,jsonb,jsonb)') is not null
     or to_regprocedure('public.conta_banco_est_deshacer_remesas(uuid,uuid,uuid[],uuid[])') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_banco_revision' and column_name = 'gc_payout_id') then
    raise exception 'PRUEBA BAN2 · 7: la vuelta atrás dejó algo.';
  end if;
  if to_regprocedure('public.conta_banco_est_procesar(uuid,jsonb,jsonb,text)') is null then raise exception 'PRUEBA BAN2 · 7: la vuelta atrás se llevó lo del BAN1.'; end if;
end $$;

rollback;

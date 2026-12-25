-- supabase/staging/sql/20261225_1kw71x_banco_octubre_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261225T1900 y la 1910 en ROLLBACK: staging no cambia.
-- Lo que cambia: public.conta_banco_est_pasada y public.conta_banco_est_procesar, con la misma firma. En la gestoría de ejemplo del núcleo, como su usuario, y
-- todo inventado (T11), en 2031:
--   1. La pasada no casa un recibo con una factura de otro solo por el importe; sí con la que nombra el banco, aunque el nombre esté solo en la ficha.
--   2. Con dos facturas del mismo importe, casa la de quien nombra el banco. En un abono hacen falta tres palabras del cliente, o todas: con
--      el nombre de pila, o los apellidos de un familiar, no basta. Y si hay otra igual que vino de Cegid, no se casa sola: no se sabe de qué mes es.
--   3. Un abono se casa a mano con una emitida que vino de Cegid, sola o junto a una de Sumied; si no suma, si es de otra empresa o si ya está casada, no.
--   4. Una factura pedida que ya está en el libro no se casa sola si el banco no nombra a su proveedor.
--   5. La 1910 es de datos de producción: sin esa empresa no hace nada, dos veces. Y las vueltas atrás.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id in ('dc43e21d-2992-4eb3-a378-c867f86d6644', '58e574ec-012a-4483-9f5b-3501cc023ba4')) then raise exception 'PRUEBA 1kw71x: esta base tiene la empresa de producción. No se toca nada.'; end if;
end $$;
set local statement_timeout = '60s';
create temp table _antes on commit drop as select proname, md5(prosrc) h from pg_proc where pronamespace = 'public'::regnamespace and proname in ('conta_banco_est_pasada', 'conta_banco_est_procesar');
\i supabase/migrations/20261225T1900_1kw71x_banco_nombre_y_emitidas_de_cegid.sql
\i supabase/migrations/20261225T1900_1kw71x_banco_nombre_y_emitidas_de_cegid.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
  tes constant uuid := 'c0e20000-0000-4000-8000-0000000000b0'; ext constant uuid := 'ba240000-0000-4000-8000-0000000000e1';
begin
  insert into public.bank_statement (id, account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (ext, a, emp, tes, 'fichero', 'excel', '2031-10-01', '2031-10-31', 10, 10, 0, 'sin_saldo', 'PRUEBA 1kw71x: sin saldos');
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, bank_concept, clean_concept, fingerprint, soft_fingerprint)
  select ('ba240000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, a, emp, tes, ext, f::date, f::date, imp, c, c, '1kw-' || n, '1kws-' || n
    from (values (1, '2031-10-05', -41.11, 'ADEUDO COLEGIO INVENTADO'),
                 (2, '2031-10-06', -42.22, 'ADEUDO LUZDEPRUEBA SA REF 0000'),
                 (3, '2031-10-07', -43.33, 'ADEUDO AGUADEPRUEBA SL'),
                 (4, '2031-10-08', 44.44, 'TRANSF. DE MARIANA OTRACOSA'),
                 (5, '2031-10-09', 45.55, 'TRANSF. DE FULANITA INVENTADA'),
                 (6, '2031-10-10', 100.00, 'BIZUM RECIBIDO'),
                 (7, '2031-10-11', 100.00, 'BIZUM RECIBIDO'),
                 (8, '2031-10-12', 30.00, 'BIZUM RECIBIDO'),
                 (9, '2031-10-09', 46.66, 'TRANSF. DE FULANITA INVENTADA'),
                 (10, '2031-10-09', 47.77, 'TRANSF. DE FULANITA INVENTADA')) v(n, f, imp, c);
  insert into public.supplier (id, account_id, name) values ('ba240000-0000-4000-8000-0000000005a1', a, 'LUZDEPRUEBA ENERGIA');
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, status, invoice_number, invoice_date, issuer_name, tax_base_total, tax_total, grand_total)
  values ('ba240000-0000-4000-8000-0000000004f1', a, emp, null, 'aprobada', '1KW-TEL', '2031-10-01', 'TELEFONODEPRUEBA SL', 41.11, 0, 41.11),
         ('ba240000-0000-4000-8000-0000000004f2', a, emp, 'ba240000-0000-4000-8000-0000000005a1', 'aprobada', '1KW-LUZ', '2031-10-01', null, 42.22, 0, 42.22),
         ('ba240000-0000-4000-8000-0000000004f3', a, emp, null, 'aprobada', '1KW-AGUA', '2031-10-01', 'AGUADEPRUEBA, S.L.', 43.33, 0, 43.33),
         ('ba240000-0000-4000-8000-0000000004f4', a, emp, null, 'aprobada', '1KW-OTRA', '2031-10-01', 'TELEFONODEPRUEBA SL', 43.33, 0, 43.33);
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero)
  select a, emp, 'recibida', ('ba240000-0000-4000-8000-0000000004f' || n)::uuid, '15', 9000 + n from generate_series(1, 4) n;
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, customer, base, tax, surcharge, surcharge_amount, withholding_amount, total, import_repeated)
  values ('ba240000-0000-4000-8000-0000000003f1', a, emp, 'emitida', 'factura', 'a_mano', '1KW', 2031, 1, '1KW/1', '2031-10-01', '{"nombre":"INVENTADA GARCIDEPRUEBA, MARIANA"}'::jsonb, 44.44, 0, false, 0, 0, 44.44, false),
         ('ba240000-0000-4000-8000-0000000003f2', a, emp, 'emitida', 'factura', 'a_mano', '1KW', 2031, 2, '1KW/2', '2031-10-01', '{"nombre":"INVENTADA, FULANITA"}'::jsonb, 45.55, 0, false, 0, 0, 45.55, false),
         ('ba240000-0000-4000-8000-0000000003f4', a, emp, 'emitida', 'factura', 'a_mano', '1KW', 2031, 4, '1KW/4', '2031-10-10', '{"nombre":"INVENTADA, FULANITA"}'::jsonb, 46.66, 0, false, 0, 0, 46.66, false),
         ('ba240000-0000-4000-8000-0000000003f3', a, emp, 'emitida', 'factura', 'a_mano', '1KW', 2031, 3, '1KW/3', '2031-10-01', '{"nombre":"CLIENTE DE EJEMPLO"}'::jsonb, 60, 0, false, 0, 0, 60, false);
  insert into public.conta_estimacion_emitida (id, account_id, company_id, ejercicio, numero, factura, fecha, actividad_erp10, cliente_nombre, grupo, tramos, base, iva, recargo, retencion, total)
  values ('ba240000-0000-4000-8000-0000000006f1', a, emp, 2031, 9001, '1KW/C1', '2031-10-01', 1, 'CLIENTE DE EJEMPLO UNO', '01', '[]'::jsonb, 100, 0, 0, 0, 100),
         ('ba240000-0000-4000-8000-0000000006f2', a, emp, 2031, 9002, '1KW/C2', '2031-10-01', 1, 'CLIENTE DE EJEMPLO DOS', '01', '[]'::jsonb, 40, 0, 0, 0, 40),
         ('ba240000-0000-4000-8000-0000000006f4', a, emp, 2031, 9004, '1KW/C4', '2031-09-30', 1, 'INVENTADA, FULANITA', '01', '[]'::jsonb, 46.66, 0, 0, 0, 46.66),
         ('ba240000-0000-4000-8000-0000000006f5', a, emp, 2031, 9005, '1KW/C5', '2031-10-01', 1, 'INVENTADA, FULANITA', '01', '[]'::jsonb, 47.77, 0, 0, 0, 47.77);
end $$;
set constraints all immediate;

select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; m constant text := 'ba240000-0000-4000-8000-0000000001'; f constant text := 'ba240000-0000-4000-8000-000000000';
  r jsonb; v_otros int; ok boolean;
begin
  select count(*) into v_otros from public.conta_otro_movimiento where company_id = emp;
  r := public.conta_banco_est_pasada(emp, '2031-10-05', '2031-10-09');
  if exists (select 1 from public.conta_banco_revision where movement_id = (m || '01')::uuid) then raise exception 'PRUEBA 1kw71x · 1a: casó el colegio con la factura del teléfono, solo por el importe.'; end if;
  if not exists (select 1 from public.conta_banco_revision where movement_id = (m || '02')::uuid and estado = 'casado' and documento_ids = array[(f || '4f2')::uuid]) then
    raise exception 'PRUEBA 1kw71x · 1b: no casó la luz, que lleva el nombre en la ficha del proveedor: %', r;
  end if;
  if not exists (select 1 from public.conta_banco_revision where movement_id = (m || '03')::uuid and estado = 'casado' and documento_ids = array[(f || '4f3')::uuid]) then
    raise exception 'PRUEBA 1kw71x · 2a: con dos facturas del mismo importe no casó la del que nombra el banco: %', r;
  end if;
  if exists (select 1 from public.conta_banco_revision where movement_id = (m || '04')::uuid) then raise exception 'PRUEBA 1kw71x · 2b: casó un cobro solo por el nombre de pila.'; end if;
  if not exists (select 1 from public.conta_banco_revision where movement_id = (m || '05')::uuid and estado = 'casado' and documento_ids = array[(f || '3f2')::uuid]) then raise exception 'PRUEBA 1kw71x · 2c: no casó el cobro con el nombre entero: %', r; end if;
  if exists (select 1 from public.conta_banco_revision where movement_id = (m || '09')::uuid) then raise exception 'PRUEBA 1kw71x · 2d: casó una cuota habiendo otra igual, del mes anterior, que vino de Cegid.'; end if;
  if not exists (select 1 from public.conta_banco_revision where movement_id = (m || '10')::uuid and estado = 'casado' and documento_ids = array[(f || '6f5')::uuid] and porque like '%1KW/C5%') then
    raise exception 'PRUEBA 1kw71x · 2e: no casó sola con la única, que vino de Cegid: %', r;
  end if;

  -- 3 · A mano, con las que vinieron de Cegid.
  perform public.conta_banco_est_procesar(emp, jsonb_build_array(jsonb_build_object('movimiento', m || '06', 'accion', 'buscar', 'documento', 'emitida', 'facturas', jsonb_build_array(f || '6f1'))));
  perform public.conta_banco_est_procesar(emp, jsonb_build_array(jsonb_build_object('movimiento', m || '07', 'accion', 'buscar', 'documento', 'emitida', 'facturas', jsonb_build_array(f || '6f2', f || '3f3'))));
  if (select count(*) from public.conta_banco_revision where movement_id in ((m || '06')::uuid, (m || '07')::uuid) and estado = 'casado' and documento = 'emitida') <> 2 then raise exception 'PRUEBA 1kw71x · 3a: no casó con las de Cegid.'; end if;
  if (select count(*) from public.conta_otro_movimiento where company_id = emp) <> v_otros then raise exception 'PRUEBA 1kw71x · 3b: casar añadió algo al libro.'; end if;
  ok := false; begin perform public.conta_banco_est_procesar(emp, jsonb_build_array(jsonb_build_object('movimiento', m || '08', 'accion', 'buscar', 'documento', 'emitida', 'facturas', jsonb_build_array(f || '6f2'))));
  exception when others then ok := sqlerrm like '%no cuadra%'; end;
  if not ok then raise exception 'PRUEBA 1kw71x · 3c: casó una factura que no suma.'; end if;
  ok := false; begin perform public.conta_banco_est_procesar(emp, jsonb_build_array(jsonb_build_object('movimiento', m || '08', 'accion', 'buscar', 'documento', 'emitida', 'facturas', jsonb_build_array(f || '6f9'))));
  exception when others then ok := sqlerrm like '%no es de esta empresa%'; end;
  if not ok then raise exception 'PRUEBA 1kw71x · 3d: admitió una factura que no es de la empresa.'; end if;

  -- 4 · La pedida: el colegio no se casa con el teléfono al llegar una factura de su importe.
  perform public.conta_banco_est_procesar(emp, jsonb_build_array(jsonb_build_object('movimiento', m || '01', 'accion', 'pedir')), jsonb_build_object('para', 'titular@ejemplo.test', 'asunto', 'a', 'cuerpo', 'b'));
  r := public.conta_banco_est_pasada(emp, '2031-10-05', '2031-10-09');
  if (select estado from public.conta_banco_revision where movement_id = (m || '01')::uuid) <> 'pedida' then raise exception 'PRUEBA 1kw71x · 4: casó la pedida con la factura de otro: %', r; end if;
end $$;
do $$ begin
  begin
    perform public._conta_banco_est_nombra('A', 'B', 1);
  exception when insufficient_privilege then return; end;
  raise exception 'PRUEBA 1kw71x · 3e: la función de dentro la puede llamar cualquiera.';
end $$;
reset role;

-- 5 · Los datos de producción, aquí, nada; y las vueltas atrás.
create temp table _rev on commit drop as select md5(coalesce(string_agg(to_jsonb(v)::text, '|' order by movement_id), '')) h from public.conta_banco_revision v;
\i supabase/migrations/20261225T1910_1kw71x_banco_octubre_autonoma.sql
\i supabase/migrations/20261225T1910_1kw71x_banco_octubre_autonoma.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_1kw71x_banco) or (select h from _rev) <> (select md5(coalesce(string_agg(to_jsonb(v)::text, '|' order by movement_id), '')) from public.conta_banco_revision v) then
    raise exception 'PRUEBA 1kw71x · 5: sin la empresa ha tocado algo.';
  end if;
end $$;
\i supabase/vuelta-atras/20261225T1910_1kw71x_banco_octubre_autonoma.down.sql
\i supabase/vuelta-atras/20261225T1900_1kw71x_banco_nombre_y_emitidas_de_cegid.down.sql
do $$ begin
  if to_regclass('public.conta_respaldo_1kw71x_banco') is not null or to_regprocedure('public._conta_banco_est_nombra(text,text,integer)') is not null
     or exists (select 1 from _antes a join pg_proc p on p.proname = a.proname and p.pronamespace = 'public'::regnamespace where md5(p.prosrc) <> a.h) then
    raise exception 'PRUEBA 1kw71x · 5: la vuelta atrás no deja las dos funciones como estaban.';
  end if;
end $$;
do $$ begin
  raise notice 'PRUEBA 1kw71x · OK';
end $$;
rollback;

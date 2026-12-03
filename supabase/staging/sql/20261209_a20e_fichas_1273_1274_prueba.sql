-- supabase/staging/sql/20261209_a20e_fichas_1273_1274_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T0500 (A20e · la dirección de la ficha del 1273 y la ficha del 1274, dada de alta y atada,
-- con su cobro de 338,80 €), con \i dentro de la transacción y ROLLBACK: staging no cambia. La 0500 solo actúa en la empresa de
-- QBO; aquí, DENTRO de la transacción, se crean la cuenta y la empresa con esos ids y, en ellas, como estaba producción el 03/12
-- con la A20d puesta: la ficha del 1273 (id que nombra la 0500) atada al 1273, con su customer_fiscal sin dirección; lo leído de
-- Cegid del 1273 y el 1274; el cobro de 338,80 € «sin cliente» con la decisión de Julio al 1274 en 2 líneas; y lo que necesita
-- «Comprobar» de «Emitir las facturas» (la serie 1 con la numeración de QBO, su contador, el visto bueno y las líneas mandadas a
-- Cegid de los dos). Todo INVENTADO (T11: nombres, NIF y direcciones de prueba). Con a1 de administrador de esa cuenta (solo
-- aquí), para comprobar como un usuario.
--
--   1. Sin la empresa de QBO, la 0500 no hace nada.
--   2. Antes (como a1): conta_qbo_comprobar no deja emitir: el 1273, «le falta la dirección»; el 1274, «no tiene ficha».
--   3. La guarda: sin la A20d (el 1273 sin atar), con una ficha que ya tiene el NIF del 1274, con el 1274 ya en otra ficha y con
--      el NIF de la ficha del 542 distinto del de Cegid, PARA sin tocar nada.
--   4. La 0500: el nombre fiscal y la dirección del 1273 son los de Cegid, con sus 5 apuntes; el nombre fiscal del 542 es el de
--      Cegid (su party.name no cambia), con su apunte; la ficha del 1274, con lo de su Cegid, cliente y atada «a mano»; el cobro,
--      de esa ficha por decisión de una persona; lo demás, igual.
--   5. Después (como a1): conta_qbo_comprobar da las dos facturas por buenas («se pueden emitir»), sin ningún fallo.
--   6. Otra vez: PARA sin tocar nada.
--   (Las líneas de los dos cobros ya están mandadas a Cegid, sin retirar, como en producción el 03/12 a las 15:15.)
--   7. La vuelta atrás: con las líneas del cobro retiradas de Cegid, PARA; sin él, todo como en el paso 0, fila a fila (salvo el updated_at de las
--      filas de customer_fiscal), y sin respaldo.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20e: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '180s';
create temp table _a20e (k text primary key, v text) on commit drop;
grant all on _a20e to authenticated;
create function pg_temp.v(k text) returns text language sql as $$ select v from _a20e where _a20e.k = $1 $$;
create function pg_temp.foto() returns table (t text, k text, v text) language sql as $$
  select 'party', id::text, to_jsonb(p)::text from public.party p where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'rol', party_id::text || '/' || role, (to_jsonb(r) - 'id' - 'created_at')::text from public.party_role r where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'cf', party_id::text, (to_jsonb(f) - 'updated_at')::text from public.customer_fiscal f where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'cc', company_id::text || '/' || party_id::text, to_jsonb(c)::text from public.conta_cobro_cliente c where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'atado', id::text, to_jsonb(a)::text from public.conta_cegid_atado a where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'cambio', id::text, to_jsonb(d)::text from public.conta_cliente_dato_cambio d where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'cobro', movement_id::text, to_jsonb(b)::text from public.conta_banco_cobro b where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'dec', clave, to_jsonb(d)::text from public.conta_banco_decision d where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'lin', clave || '#' || n, to_jsonb(l)::text from public.conta_banco_decision_linea l where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'pend', id::text, to_jsonb(p)::text from public.conta_factura_pendiente p where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all select 'inc', id::text, to_jsonb(i)::text from public.conta_cegid_incidencia i where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
$$;
-- Las dos facturas de M, como las pide «Emitir las facturas»: el 1273 en 4 líneas (629,20 €) y el 1274 en 2 (338,80 €).
create function pg_temp.facturas() returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('cliente', 1273, 'nombre', 'Cliente de prueba A20e 1273', 'total_cent', 62920, 'cobros', '["mov:11f66ee7-a01f-481f-8aae-63c772d1c089", "mov:11f66ee7-a01f-481f-8aae-63c772d1c089:l2", "mov:11f66ee7-a01f-481f-8aae-63c772d1c089:l3", "mov:11f66ee7-a01f-481f-8aae-63c772d1c089:l4"]'::jsonb,
      'lineas', jsonb_build_array(jsonb_build_object('concepto', 'Trámite 1', 'base_cent', 10000, 'iva_cent', 2100), jsonb_build_object('concepto', 'Trámite 2', 'base_cent', 15000, 'iva_cent', 3150),
                                  jsonb_build_object('concepto', 'Trámite 3', 'base_cent', 12000, 'iva_cent', 2520), jsonb_build_object('concepto', 'Servicios', 'base_cent', 15000, 'iva_cent', 3150)),
      'suplidos', '[]'::jsonb,
      'pdf', jsonb_build_object('filas', jsonb_build_array(jsonb_build_object('tipo', 'linea', 'nombre', 'Trámites y servicios', 'cantidad', 1, 'precioCent', 52000, 'importeCent', 52000)),
        'pago', jsonb_build_object('forma', 'Transferencia', 'detalle', null), 'pagado', null)),
    jsonb_build_object('cliente', 1274, 'nombre', 'Cliente de prueba A20e 1274', 'total_cent', 33880, 'cobros', '["mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b", "mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b:l2"]'::jsonb,
      'lineas', jsonb_build_array(jsonb_build_object('concepto', 'Servicios 1', 'base_cent', 14000, 'iva_cent', 2940), jsonb_build_object('concepto', 'Servicios 2', 'base_cent', 14000, 'iva_cent', 2940)),
      'suplidos', '[]'::jsonb,
      'pdf', jsonb_build_object('filas', jsonb_build_array(jsonb_build_object('tipo', 'linea', 'nombre', 'Servicios', 'cantidad', 2, 'precioCent', 14000, 'importeCent', 28000)),
        'pago', jsonb_build_object('forma', 'Transferencia', 'detalle', null), 'pagado', null)))
$$;
grant execute on function pg_temp.v(text), pg_temp.facturas() to authenticated;

-- 1 · Sin la empresa de QBO, nada.
create temp table _cuenta1 on commit drop as select (select count(*) from public.party) p, (select count(*) from public.customer_fiscal) f, (select count(*) from public.conta_cobro_cliente) c;
\i supabase/migrations/20261209T0500_a20e_fichas_1273_1274.sql
do $$ begin
  if (select p from _cuenta1) <> (select count(*) from public.party) or (select f from _cuenta1) <> (select count(*) from public.customer_fiscal)
     or (select c from _cuenta1) <> (select count(*) from public.conta_cobro_cliente) or exists (select 1 from public.conta_respaldo_a20e) then
    raise exception 'PRUEBA A20e · 1: la 0500 ha escrito algo sin la empresa de QBO.'; end if;
  raise notice 'PRUEBA A20e · 1: sin la empresa de QBO, la 0500 no hace nada. OK';
end $$;

-- 0 · Como en producción el 03/12 con la A20d puesta, con datos inventados; y lo que necesita «Comprobar».
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_mov constant uuid := '1d892b74-cfa9-4fea-b8f1-6174d9c6c99b'; v_mov2 constant uuid := '11f66ee7-a01f-481f-8aae-63c772d1c089';
  v_p1273 constant uuid := 'e9619c04-e050-4406-be2c-8cb36a4cf7a5';
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_ini date; v_mes text; v_anio int; v_ta uuid; v_st uuid;
begin
  -- M: el mes de antes del 1 al 15 (si es del mismo año); si no, el mes en curso (como la prueba del A20a).
  v_ini := case when extract(day from v_hoy) <= 15 and extract(month from v_hoy) > 1 then (date_trunc('month', v_hoy) - interval '1 month')::date
                else date_trunc('month', v_hoy)::date end;
  v_mes := to_char(v_ini, 'YYYY-MM'); v_anio := extract(year from v_hoy)::int;
  insert into _a20e values ('mes', v_mes);
  insert into public.conta_provincia_cp (prefijo, provincia) values ('28', 'Madrid') on conflict do nothing;
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba A20e', 'prueba-a20e-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (v_e, v_acc, 'Empresa de prueba A20e', 'B00000950');
  insert into public.user_profiles (user_id, account_id, role, active) values ('c01a0000-0000-4000-8000-0000000000a1', v_acc, 'admin', true);
  insert into public.treasury_account (account_id, company_id, kind, name) values (v_acc, v_e, 'cash', 'Banco (prueba A20e)') returning id into v_ta;
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (v_acc, v_e, v_ta, 'fichero', 'csv', '2026-11-01', '2026-11-30', 2, 2, 0, 'sin_saldo', 'Prueba A20e') returning id into v_st;
  -- Lo leído de Cegid: el 1273 y el 1274, con NIF y direcciones inventados.
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nombre_comercial, nif, direccion, codigo_postal, poblacion, provincia, email) values
    (v_e, v_acc, 1273, 'CLIENTE DE PRUEBA A20e 1273, S.L.', 'CLIENTE DE PRUEBA A20e 1273, S.L.', 'B00001273', 'CL INVENTADA 1273', '28001', 'MADRID', 'MADRID', null),
    (v_e, v_acc, 1274, 'CLIENTE DE PRUEBA A20e 1274 SL', 'CLIENTE DE PRUEBA A20e 1274 SL', 'B00001274', 'AV INVENTADA 1274, 2º', '28051', 'MADRID', 'MADRID', 'prueba-1274@example.invalid');
  -- El 542: en Cegid, su nombre fiscal; en Sumied, su ficha atada al 542 con el mismo NIF y un nombre comercial antiguo.
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values (v_e, v_acc, 542, 'CLIENTE DE PRUEBA A20e 542 SL', 'B00000542');
  insert into public.party (id, account_id, name, tax_id) values ('69d555fa-a0b3-4858-86f8-9c485c15713d', v_acc, 'Nombre comercial antiguo A20e 542', 'B00000542');
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city)
  values ('69d555fa-a0b3-4858-86f8-9c485c15713d', v_acc, 'Nombre comercial antiguo A20e 542', 'Calle Inventada 542', '28000', 'Madrid');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, '69d555fa-a0b3-4858-86f8-9c485c15713d', v_acc, 542);
  -- La ficha del 1273, atada al 1273 (lo de la A20d), con su customer_fiscal sin dirección.
  insert into public.party (id, account_id, name, tax_id, source, created_by_name) values (v_p1273, v_acc, 'Ficha de prueba A20e 1273', 'B00001273', 'crm', 'Bitrix24');
  insert into public.customer_fiscal (party_id, account_id, legal_name, entity_kind) values (v_p1273, v_acc, 'Ficha de prueba A20e 1273', 'company');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, forma_cobro, updated_at, updated_by_name)
  values (v_e, v_p1273, v_acc, 1273, 'gocardless', timestamptz '2026-12-03 15:00:00+00', 'QBO vía Julio (03/12, A20d)');
  insert into public.conta_cegid_atado (company_id, account_id, party_id, codigo, codigo_antes, como, quien) values (v_e, v_acc, v_p1273, 1273, null, 'a_mano', 'QBO vía Julio (03/12, A20d)');
  -- Los dos cobros: el del 1273, de su ficha (A20d); el del 1274, «sin cliente».
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
  values (v_mov, v_acc, v_e, v_ta, v_st, '2026-11-16', '2026-11-16', 338.80, 'pa20e-' || v_mov, 'pa20e-' || v_mov),
         (v_mov2, v_acc, v_e, v_ta, v_st, '2026-11-28', '2026-11-28', 629.20, 'pa20e-' || v_mov2, 'pa20e-' || v_mov2);
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor) values
    (v_mov, v_acc, v_e, '2026-11-16', 338.80, 'traspaso', 'sin_cliente', 'El concepto no dice quién paga', '2026-11-01', 'prueba');
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id, decidido_party, decidido_nombre, decidido_en, cobro) values
    (v_mov2, v_acc, v_e, '2026-11-28', 629.20, 'transferencia', 'casado', 'Lo confirmó una persona', '2026-11-01', 'prueba', v_p1273, v_p1273, 'QBO vía Julio (03/12, A20d)', now(), 629.20);
  -- Las decisiones de Julio: el 1274 en 2 líneas de 140 € (338,80 €); el 1273 en 4.
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, factura, quien) values
    (v_e, v_acc, 'mov:' || v_mov, 'facturar', '0020', 1274, 'Servicios de prueba', null, 'Persona de prueba'),
    (v_e, v_acc, 'mov:' || v_mov2, 'facturar', '0039', 1273, 'Trámite de prueba 1', null, 'Persona de prueba');
  insert into public.conta_banco_decision_linea (company_id, clave, n, concepto, texto, cent, account_id, quien, cantidad, precio, retencion) values
    (v_e, 'mov:' || v_mov, 1, '0020', 'Servicios de prueba 1', 16940, v_acc, 'Persona de prueba', 1, 140, false),
    (v_e, 'mov:' || v_mov, 2, '0020', 'Servicios de prueba 2', 16940, v_acc, 'Persona de prueba', 1, 140, false),
    (v_e, 'mov:' || v_mov2, 1, '0039', 'Trámite de prueba 1', 12100, v_acc, 'Persona de prueba', 1, 100, false),
    (v_e, 'mov:' || v_mov2, 2, '0039', 'Trámite de prueba 2', 18150, v_acc, 'Persona de prueba', 1, 150, false),
    (v_e, 'mov:' || v_mov2, 3, '0039', 'Trámite de prueba 3', 14520, v_acc, 'Persona de prueba', 1, 120, false),
    (v_e, 'mov:' || v_mov2, 4, '00010', 'Servicios de prueba', 18150, v_acc, 'Persona de prueba', 1, 150, false);
  insert into public.conta_factura_pendiente (account_id, company_id, clave, tipo, mes, cliente, importe, motivo, dejado_por, dejado_at, resuelto_at, resuelto_por, resuelto_mes) values
    (v_acc, v_e, 'mov:' || v_mov, 'no_se_sabe_quien', '2026-11-01', null, 338.80, 'Prueba A20e.', 'Persona de prueba', timestamptz '2026-12-01 11:00+00', timestamptz '2026-12-03 13:00+00', 'Persona de prueba', '2026-11-01');
  -- Lo que necesita «Comprobar»: facturar con Sumied, la serie 1 con la numeración de QBO, su contador al día con lo leído de
  -- Cegid y el visto bueno de M (2 facturas, 968,00 €).
  insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde) values (v_e, v_acc, make_date(v_anio, 1, 1));
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_e, '1', 'Serie 1', 'invoice', 6, true, 900, true, '{año}/{serie}/{número}');
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number) values (v_e, v_acc, '1', v_anio, 899);
  insert into public.conta_cegid_serie_leida (company_id, account_id, ejercicio, serie, ultimo, leido_at) values (v_e, v_acc, v_anio, '1', 899, now());
  insert into public.conta_factura_visto_bueno (account_id, company_id, mes, serie, total, facturas, quien) values (v_acc, v_e, v_ini, '1', 968.00, 2, 'Prueba A20e');
  raise notice 'PRUEBA A20e · 0: como en producción el 03/12 con la A20d puesta, con datos inventados (M = %)', v_mes;
end $$;
-- Las líneas mandadas a Cegid de los dos cobros, como en producción el 03/12 a las 15:15 (Madrid), línea a línea: las 4 del
-- 1273 y las 2 del 1274 (169,40 € cada una), de noviembre, sin retirar.
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, origen_clave, parte)
select '58e574ec-012a-4483-9f5b-3501cc023ba4', 'f4e8032d-510a-4e57-914c-4b67732d8655', x.gc, '2026-11', x.cli, x.inc, x.con, '1', 'Línea de prueba A20e', x.base, x.total, 'mandada', 'Prueba A20e', x.origen, 'decision'
  from (values ('mov:11f66ee7-a01f-481f-8aae-63c772d1c089', 1273, 9501, '0039', 100.00, 121.00, 'mov:11f66ee7-a01f-481f-8aae-63c772d1c089'),
               ('mov:11f66ee7-a01f-481f-8aae-63c772d1c089:l2', 1273, 9502, '0039', 150.00, 181.50, 'mov:11f66ee7-a01f-481f-8aae-63c772d1c089'),
               ('mov:11f66ee7-a01f-481f-8aae-63c772d1c089:l3', 1273, 9503, '0039', 120.00, 145.20, 'mov:11f66ee7-a01f-481f-8aae-63c772d1c089'),
               ('mov:11f66ee7-a01f-481f-8aae-63c772d1c089:l4', 1273, 9504, '00010', 150.00, 181.50, 'mov:11f66ee7-a01f-481f-8aae-63c772d1c089'),
               ('mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 1274, 9505, '0020', 140.00, 169.40, 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b'),
               ('mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b:l2', 1274, 9506, '0020', 140.00, 169.40, 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b')) x(gc, cli, inc, con, base, total, origen);
create temp table _foto on commit drop as select * from pg_temp.foto();
-- «Comprobar» va con el mes de esas líneas, noviembre de 2026: solo se puede del 01/12 al 15/12/2026 (A20a). Fuera de eso, los
-- pasos 2 y 5 se saltan y lo dicen.
create function pg_temp.comprobar_hoy() returns boolean language sql as $$ select pg_temp.v('mes') = '2026-11' $$;
grant execute on function pg_temp.comprobar_hoy() to authenticated;

-- 2 · Antes, como a1: no se puede emitir; el 1273, por la dirección; el 1274, por no tener ficha.
savepoint comprobar_antes;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:f4e8032d-510a-4e57-914c-4b67732d8655', true);
do $$
declare c jsonb; f text;
begin
  if not pg_temp.comprobar_hoy() then raise notice 'PRUEBA A20e · 2: hoy ya no se comprueba noviembre (A20a): se salta.'; return; end if;
  c := public.conta_qbo_comprobar('58e574ec-012a-4483-9f5b-3501cc023ba4', '2026-11', '1', pg_temp.facturas(), '[]', 'Prueba A20e');
  select string_agg((x->>'cliente') || ': ' || (x->>'porque'), ' | ' order by x->>'cliente') into f from jsonb_array_elements(c->'fallos') x;
  if (c->>'ok')::boolean or jsonb_array_length(c->'fallos') <> 2
     or f not like '1273: Al cliente 1273 le falta la dirección en su ficha%| 1274: El cliente 1274 no tiene ficha en Sumied con ese código%' then
    raise exception 'PRUEBA A20e · 2: antes, comprobar no da los dos fallos esperados (%).', c; end if;
  raise notice 'PRUEBA A20e · 2: antes, «%»: %. OK', c->>'frase', f;
end $$;
reset role;
rollback to savepoint comprobar_antes;
select set_config('request.jwt.claims', '', true);
select set_config('folvy.cuenta_activa', '', true);

-- 3 · La guarda. Sin la A20d (el 1273 sin atar): PARA.
savepoint sin_a20d;
update public.conta_cobro_cliente set codigo_cliente = null where party_id = 'e9619c04-e050-4406-be2c-8cb36a4cf7a5';
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0500_a20e_fichas_1273_1274.sql
\set g1 :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint sin_a20d;
\if :g1
\echo 'PRUEBA A20e · 3: sin la A20d, la 0500 para. OK'
\else
do $$ begin raise exception 'PRUEBA A20e · 3: sin la A20d, la 0500 no ha parado.'; end $$;
\endif
-- Con una ficha de la cuenta que ya tiene el NIF del 1274: PARA (no se da de alta otra).
savepoint con_nif;
insert into public.party (account_id, name, tax_id) values ('f4e8032d-510a-4e57-914c-4b67732d8655', 'Otra ficha de prueba A20e', 'B00001274');
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0500_a20e_fichas_1273_1274.sql
\set g2 :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint con_nif;
\if :g2
\echo 'PRUEBA A20e · 3: con el NIF del 1274 ya en una ficha, la 0500 para. OK'
\else
do $$ begin raise exception 'PRUEBA A20e · 3: con el NIF del 1274 ya en una ficha, la 0500 no ha parado.'; end $$;
\endif
-- Con el 1274 ya en otra ficha de QBO: PARA.
savepoint con_codigo;
insert into public.party (account_id, name) values ('f4e8032d-510a-4e57-914c-4b67732d8655', 'Otra ficha de prueba A20e 2');
insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente)
select '58e574ec-012a-4483-9f5b-3501cc023ba4', id, account_id, 1274 from public.party where name = 'Otra ficha de prueba A20e 2';
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0500_a20e_fichas_1273_1274.sql
\set g3 :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint con_codigo;
\if :g3
\echo 'PRUEBA A20e · 3: con el 1274 en otra ficha, la 0500 para. OK'
\else
do $$ begin raise exception 'PRUEBA A20e · 3: con el 1274 en otra ficha, la 0500 no ha parado.'; end $$;
\endif
-- Con una línea del cobro de 338,80 € mandada a otro cliente: PARA.
savepoint linea_otro;
update public.conta_cegid_incidencia set cliente = 1273 where gc_cobro_id = 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b:l2';
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0500_a20e_fichas_1273_1274.sql
\set g5 :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint linea_otro;
\if :g5
\echo 'PRUEBA A20e · 3: con una línea del cobro mandada a otro cliente, la 0500 para. OK'
\else
do $$ begin raise exception 'PRUEBA A20e · 3: con una línea del cobro mandada a otro cliente, la 0500 no ha parado.'; end $$;
\endif
-- Con el NIF de la ficha del 542 distinto del de Cegid: PARA.
savepoint nif_542;
update public.party set tax_id = 'B00000543' where id = '69d555fa-a0b3-4858-86f8-9c485c15713d';
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0500_a20e_fichas_1273_1274.sql
\set g4 :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint nif_542;
\if :g4
\echo 'PRUEBA A20e · 3: con el NIF del 542 distinto del de Cegid, la 0500 para. OK'
\else
do $$ begin raise exception 'PRUEBA A20e · 3: con el NIF del 542 distinto del de Cegid, la 0500 no ha parado.'; end $$;
\endif
do $$ begin
  if exists ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) then
    raise exception 'PRUEBA A20e · 3: la guarda ha dejado algo escrito.'; end if;
end $$;

-- 4 · La 0500.
\i supabase/migrations/20261209T0500_a20e_fichas_1273_1274.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_q constant text := 'QBO vía Julio (03/12, A20e)'; v_p1273 constant uuid := 'e9619c04-e050-4406-be2c-8cb36a4cf7a5';
  v_p1274 constant uuid := 'eef3d40b-c1c2-4573-b426-556ab0ddf536'; b public.conta_banco_cobro; f public.customer_fiscal;
begin
  -- El 1273: la dirección de Cegid, la ciudad confirmada y sus 4 apuntes (calle, CP, población, provincia) de un lote.
  select * into f from public.customer_fiscal where party_id = v_p1273;
  if f.fiscal_street is distinct from 'CL INVENTADA 1273' or f.fiscal_postal_code is distinct from '28001' or f.fiscal_city is distinct from 'MADRID'
     or f.fiscal_province is distinct from 'MADRID' or f.ciudad_confirmada_por is distinct from v_q or f.ciudad_confirmada_at is null
     or f.legal_name is distinct from 'CLIENTE DE PRUEBA A20e 1273, S.L.' then
    raise exception 'PRUEBA A20e · 4: el nombre fiscal o la dirección del 1273 no son los de Cegid (%).', to_jsonb(f); end if;
  if (select string_agg(campo || '=' || coalesce(valor_antes, '-') || '>' || valor_nuevo, ' ' order by campo) from public.conta_cliente_dato_cambio
       where party_id = v_p1273 and hecho_por_nombre = v_q and fuente = 'Cegid' and como = 'elegido' and company_id = v_e)
     is distinct from 'calle=->CL INVENTADA 1273 ciudad=->MADRID cp=->28001 nombre=Ficha de prueba A20e 1273>CLIENTE DE PRUEBA A20e 1273, S.L. provincia=->MADRID'
     or (select count(distinct lote) from public.conta_cliente_dato_cambio where hecho_por_nombre = v_q) <> 1 then
    raise exception 'PRUEBA A20e · 4: los apuntes del 1273 no son los 5 esperados.'; end if;
  -- El 542: el nombre fiscal de Cegid, con su apunte; el nombre de la ficha (party.name) y lo demás, igual.
  if (select legal_name from public.customer_fiscal where party_id = '69d555fa-a0b3-4858-86f8-9c485c15713d') is distinct from 'CLIENTE DE PRUEBA A20e 542 SL'
     or (select name from public.party where id = '69d555fa-a0b3-4858-86f8-9c485c15713d') is distinct from 'Nombre comercial antiguo A20e 542'
     or (select string_agg(campo || '=' || valor_antes || '>' || valor_nuevo, ' ') from public.conta_cliente_dato_cambio
          where party_id = '69d555fa-a0b3-4858-86f8-9c485c15713d' and hecho_por_nombre = v_q and fuente = 'Cegid' and como = 'elegido')
        is distinct from 'nombre=Nombre comercial antiguo A20e 542>CLIENTE DE PRUEBA A20e 542 SL'
     or exists (select 1 from (select to_jsonb(cf5) - 'legal_name' - 'updated_at' j from public.customer_fiscal cf5 where cf5.party_id = '69d555fa-a0b3-4858-86f8-9c485c15713d') x5a,
                               (select v::jsonb - 'legal_name' j from _foto where t = 'cf' and k = '69d555fa-a0b3-4858-86f8-9c485c15713d') x5b where x5a.j <> x5b.j) then
    raise exception 'PRUEBA A20e · 4: el 542 no queda con el nombre fiscal de Cegid y lo demás igual.'; end if;
  -- El 1274: su ficha, con lo de Cegid, cliente, atada «a mano».
  if not exists (select 1 from public.party where id = v_p1274 and account_id = v_acc and name = 'CLIENTE DE PRUEBA A20e 1274 SL' and tax_id = 'B00001274'
                   and source = 'manual' and created_by_name = v_q) then
    raise exception 'PRUEBA A20e · 4: la ficha del 1274 no es la esperada.'; end if;
  if not exists (select 1 from public.party_role where party_id = v_p1274 and role = 'customer' and account_id = v_acc) then
    raise exception 'PRUEBA A20e · 4: la ficha del 1274 no es de cliente.'; end if;
  select * into f from public.customer_fiscal where party_id = v_p1274;
  if f.legal_name is distinct from 'CLIENTE DE PRUEBA A20e 1274 SL' or f.tax_id_type is distinct from 'nif_es' or f.country_code <> 'ES' or f.entity_kind is distinct from 'company'
     or f.operation_scope <> 'domestic' or f.fiscal_street is distinct from 'AV INVENTADA 1274, 2º' or f.fiscal_postal_code is distinct from '28051'
     or f.fiscal_city is distinct from 'MADRID' or f.fiscal_province is distinct from 'MADRID' or f.email is distinct from 'prueba-1274@example.invalid'
     or f.trade_name is not null or f.iban is not null then
    raise exception 'PRUEBA A20e · 4: el customer_fiscal del 1274 no es el esperado (%).', to_jsonb(f); end if;
  if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_p1274 and codigo_cliente = 1274 and updated_by_name = v_q)
     or (select count(*) from public.conta_cegid_atado where company_id = v_e and party_id = v_p1274 and codigo = 1274 and como = 'a_mano' and quien = v_q and codigo_antes is null) <> 1 then
    raise exception 'PRUEBA A20e · 4: la ficha del 1274 no queda atada «a mano» al 1274.'; end if;
  -- El cobro, de su ficha por decisión de una persona.
  select * into b from public.conta_banco_cobro where movement_id = '1d892b74-cfa9-4fea-b8f1-6174d9c6c99b';
  if b.party_id is distinct from v_p1274 or b.decidido_party is distinct from v_p1274 or b.decidido_ninguno or b.decidido_en is null or b.decidido_nombre <> v_q
     or b.estado <> 'casado' or b.porque <> 'Lo confirmó una persona' or b.cobro <> b.importe or b.recargo <> 0 then
    raise exception 'PRUEBA A20e · 4: el cobro de 338,80 € no queda de su ficha por decisión de una persona (%).', to_jsonb(b); end if;
  -- Lo demás, igual: el cobro del 1273, las decisiones y sus líneas, los pendientes, lo mandado y la ficha de cobro del 1273.
  if exists ((select * from pg_temp.foto() a where a.t in ('dec', 'lin', 'pend', 'inc') or (a.t = 'cobro' and a.k like '11f66ee7%')
                or (a.t in ('cc', 'atado') and a.v not like '%eef3d40b-c1c2-4573-b426-556ab0ddf536%') or (a.t = 'party' and a.k in ('e9619c04-e050-4406-be2c-8cb36a4cf7a5', '69d555fa-a0b3-4858-86f8-9c485c15713d'))
              except select * from _foto)
             union all
             (select * from _foto a where a.t in ('dec', 'lin', 'pend', 'inc') or (a.t = 'cobro' and a.k like '11f66ee7%')
                or (a.t in ('cc', 'atado') and a.v not like '%eef3d40b-c1c2-4573-b426-556ab0ddf536%') or (a.t = 'party' and a.k in ('e9619c04-e050-4406-be2c-8cb36a4cf7a5', '69d555fa-a0b3-4858-86f8-9c485c15713d'))
              except select * from pg_temp.foto())) then
    raise exception 'PRUEBA A20e · 4: la 0500 ha tocado algo que no es suyo.'; end if;
  raise notice 'PRUEBA A20e · 4: el 1273 con el nombre fiscal y la dirección de Cegid (5 apuntes); el 542 con el nombre fiscal de Cegid (1 apunte, su nombre igual); el 1274 dado de alta, cliente y atado a mano; el cobro de 338,80 €, de su ficha; lo demás, igual. OK';
end $$;

-- 5 · Después, como a1: «Comprobar» da por buenas las dos facturas.
savepoint comprobar_despues;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:f4e8032d-510a-4e57-914c-4b67732d8655', true);
do $$
declare c jsonb;
begin
  if not pg_temp.comprobar_hoy() then raise notice 'PRUEBA A20e · 5: hoy ya no se comprueba noviembre (A20a): se salta.'; return; end if;
  c := public.conta_qbo_comprobar('58e574ec-012a-4483-9f5b-3501cc023ba4', '2026-11', '1', pg_temp.facturas(), '[]', 'Prueba A20e');
  if not (c->>'ok')::boolean or jsonb_array_length(c->'fallos') <> 0 or c->>'lote' is not null then
    raise exception 'PRUEBA A20e · 5: después, comprobar no deja emitir (%).', c; end if;
  raise notice 'PRUEBA A20e · 5: después, «%», sin fallos. OK', c->>'frase';
end $$;
reset role;
rollback to savepoint comprobar_despues;
select set_config('request.jwt.claims', '', true);
select set_config('folvy.cuenta_activa', '', true);

-- 6 · Otra vez: PARA.
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0500_a20e_fichas_1273_1274.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'PRUEBA A20e · 6: otra vez, la 0500 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20e · 6: la 0500 se ha aplicado dos veces.'; end $$;
\endif

-- 7 · La vuelta atrás: con las líneas del cobro ya retiradas de Cegid (la emisión en marcha), PARA; con ellas solo mandadas,
-- como estaban, todo como en el paso 0.
savepoint mandado;
update public.conta_cegid_incidencia set retirada_at = now(), retirada_por = 'Prueba A20e' where origen_clave = 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b';
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261209T0500_a20e_fichas_1273_1274.down.sql
\set vuelta_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint mandado;
\if :vuelta_fallo
\echo 'PRUEBA A20e · 7: con las líneas del cobro retiradas de Cegid, la vuelta atrás para. OK'
\else
do $$ begin raise exception 'PRUEBA A20e · 7: con las líneas del cobro retiradas, la vuelta atrás no ha parado.'; end $$;
\endif
\i supabase/vuelta-atras/20261209T0500_a20e_fichas_1273_1274.down.sql
do $$
declare v_n int;
begin
  select count(*) into v_n from ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) d;
  if v_n <> 0 then raise exception 'PRUEBA A20e · 7: después de la vuelta atrás, % filas no son como antes.', v_n; end if;
  if to_regclass('public.conta_respaldo_a20e') is not null then raise exception 'PRUEBA A20e · 7: la vuelta atrás no quita el respaldo.'; end if;
  raise notice 'PRUEBA A20e · 7: la vuelta atrás lo deja todo como estaba, fila a fila, y sin respaldo. OK';
end $$;

rollback;

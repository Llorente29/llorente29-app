-- supabase/staging/sql/20261130_r23n_simplificadas_prueba.sql
--
-- SOLO STAGING. Prueba del R23n · las facturas simplificadas: la 20261130T2230 (que el ensayo de staging pone delante en la
-- misma sesión, con la 2120 del R23m) y la 20261130T2231 (los datos de QBO), con \i aquí dentro. Todo en una transacción con
-- ROLLBACK: staging no cambia y no queda ninguna factura. En la cuenta y la empresa de QBO creadas DENTRO de la transacción
-- con los ids que nombra la 2231 (cobros del banco y con tarjeta, la 430 «Clientes varios» y los pendientes, INVENTADOS, T11),
-- con a1 de administrador de esa cuenta (solo aquí), para decidir, leer y emitir como un usuario («set local role
-- authenticated»).
--   1. Sin la empresa de QBO, la 2231 no hace nada.
--   2. La guarda: con la serie S ya creada, PARA sin tocar nada.
--   3. La 2231: la serie S, 4 decisiones «simplificada» con su texto y su nota, y 4 fuera de Pendientes; la decisión del
--      suplido de 1.000,00 como su corrección; lo pagado antes de la 1/2515 y la 1/2275; la ficha d179c3c9 atada al 1001 y
--      juntada con la 3570aa46 (la migrada de ERP10, con el NIF del 1001): queda la 3570aa46.
--   4. La relación (como a1): los 4 cobros en una factura nueva (serie S, por emitir); la lista de facturas con las 4
--      simplificadas, cada una con su cobro (día, vía e importe) y su nota; cuadra.
--   5. «Factura simplificada» como a1: un pago con tarjeta sin abono, PARA; uno de más de 400 €, PARA; uno bueno, sí, y
--      deshacerlo; la nota se cambia.
--   6. Las vueltas atrás (sin nada emitido): la de la 2231 lo deja EXACTAMENTE como en el paso 0, fila a fila; la de la 2230
--      deja conta_venta_emitir y la relación como estaban y quita lo nuevo. (Se deshace con un savepoint y se sigue.)
--   7. Emitir como a1: con «Facturar con Sumied» apagado, no; con otra lista, no; con un hueco en el contador, no; con la
--      lista buena, 2026/S/1 a 2026/S/4 en el orden de los cobros, por 382,80 €: sin destinatario, F2 en el libro y sin NIF,
--      a la 43000504, con su PDF guardado; la relación las da con su número. Otra vez, nada. Una emitida no se deshace (la
--      nota, sí). Una factura normal sigue pidiendo NIF.
--   8. Con simplificadas emitidas, la vuelta atrás de la 2231 PARA.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA R23n: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_qbo_simplificada_emitida') is null then raise exception 'PRUEBA R23n · 0: falta la 20261130T2230 delante.'; end if;
end $$;
set local statement_timeout = '300s';
create temp table _r23n (k text primary key, v text) on commit drop;
grant all on _r23n to authenticated;
create function pg_temp.rel() returns jsonb language sql as $$
  select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01')
$$;
grant execute on function pg_temp.rel() to authenticated;

-- 1 · Sin la empresa de QBO, nada.
create temp table _cuenta1 on commit drop as select (select count(*) from public.conta_banco_decision) d, (select count(*) from public.invoice_series) s;
\i supabase/migrations/20261130T2231_r23n_simplificadas_qbo_noviembre.sql
do $$ begin
  if (select d from _cuenta1) <> (select count(*) from public.conta_banco_decision) or (select s from _cuenta1) <> (select count(*) from public.invoice_series) then
    raise exception 'PRUEBA R23n · 1: la 2231 ha escrito algo sin la empresa de QBO.'; end if;
  raise notice 'PRUEBA R23n · 1: sin la empresa de QBO, la 2231 no hace nada. OK';
end $$;

-- 0 · Como en producción el 30/11, con datos inventados.
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_ta uuid; v_st uuid; v_572 uuid; v_430 uuid; v_p uuid; r record; v_ab uuid; v_555 uuid; v_asiento uuid;
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba R23n', 'prueba-r23n-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (v_e, v_acc, 'Empresa de prueba R23n', 'B00000231');
  insert into public.user_profiles (user_id, account_id, role, active) values ('c01a0000-0000-4000-8000-0000000000a1', v_acc, 'admin', true);
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on, status, origin) values (v_acc, v_e, '2026', '2026-01-01', '2026-12-31', 'open', 'folvy');
  insert into public.treasury_account (account_id, company_id, kind, name) values (v_acc, v_e, 'cash', 'Banco (prueba R23n)') returning id into v_ta;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
  values (v_acc, v_e, 'pymes', '57200000', '572', 'Bancos (prueba R23n)', 'own', 'manual', 'Prueba R23n') returning id into v_572;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  values (v_acc, v_e, v_572, 'bank_account', v_ta::text, 'principal', 'manual');
  -- «Clientes varios»: su 430 y su cliente de Contactos (con un NIF inventado, como el de Cegid).
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
  values (v_acc, v_e, 'pymes', '43000504', '4300', 'CLIENTES VARIOS', 'own', 'migrated', 'Prueba R23n') returning id into v_430;
  insert into public.party (account_id, name, tax_id) values (v_acc, 'CLIENTES VARIOS', 'B0000000') returning id into v_p;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  values (v_acc, v_e, v_430, 'customer', v_p::text, 'principal', 'manual');
  insert into _r23n values ('varios', v_p::text);
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente sin NIF de prueba R23n', null);
  -- La ficha d179c3c9, sin NIF ni código (como el 30/11), y el 1001 de Cegid con su NIF y el mismo nombre (inventados).
  insert into public.party (id, account_id, name, tax_id) values ('d179c3c9-98c7-4842-85b3-bb30772cab02', v_acc, 'Persona Inventada De Prueba', null);
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, updated_at, updated_by_name, gc_cliente_id)
  values (v_e, 'd179c3c9-98c7-4842-85b3-bb30772cab02', v_acc, null, timestamptz '2026-11-30 00:00:00+00', 'GoCardless', 'CU01MDJN2KRKTRYM2C82JRY72225');
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values (v_e, v_acc, 1001, 'PERSONA INVENTADA DE PRUEBA', 'X-0000001-A');
  -- Y su otra ficha, la migrada de ERP10: con el NIF del 1001 y su 430 (su contabilidad); sin código ni fila de cobro.
  insert into public.party (id, account_id, name, tax_id) values ('3570aa46-5aa7-4c95-a1b0-cfea608e1b56', v_acc, 'Persona Inventada De Prueba', 'X0000001A');
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
  values (v_acc, v_e, 'pymes', '43000999', '4300', 'PERSONA INVENTADA DE PRUEBA', 'own', 'migrated', 'Prueba R23n') returning id into v_p;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  values (v_acc, v_e, v_p, 'customer', '3570aa46-5aa7-4c95-a1b0-cfea608e1b56', 'principal', 'manual');
  insert into public.conta_factura_pendiente (account_id, company_id, clave, tipo, mes, importe, motivo, dejado_por, dejado_at)
  values (v_acc, v_e, 'ficha:nif:d179c3c9-98c7-4842-85b3-bb30772cab02', 'sin_datos', '2026-11-01', 12.10, 'Prueba R23n: su ficha no tiene NIF.', 'Prueba', timestamptz '2026-11-27 22:59:00+00');
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (v_acc, v_e, v_ta, 'fichero', 'csv', '2026-11-01', '2026-11-30', 5, 5, 0, 'sin_saldo', 'Prueba R23n') returning id into v_st;
  -- Del banco: 140,00 (10/11), 86,00 (23/11) y uno de 500,00 (para el tope de 400 €) y otro de 50,00, todos en Pendientes.
  for r in select * from (values
      ('03ea71cb-4c9a-45d1-8196-89a5349cf54d'::uuid, 140.00, date '2026-11-10'), ('5e60ed45-e594-44ce-a510-e06f2c002365', 86.00, date '2026-11-23'),
      ('00000000-0000-4000-8000-00000000f601', 500.00, date '2026-11-20'), ('00000000-0000-4000-8000-00000000f602', 50.00, date '2026-11-21')) x(mov, imp, dia) loop
    insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
    values (r.mov, v_acc, v_e, v_ta, v_st, r.dia, r.dia, r.imp, 'pr23n-' || r.mov, 'pr23n-' || r.mov);
    insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id)
    values (r.mov, v_acc, v_e, r.dia, r.imp, 'traspaso', 'sin_cliente', 'Prueba R23n', '2026-11-01', 'prueba', null);
    insert into public.conta_factura_pendiente (account_id, company_id, clave, tipo, mes, importe, motivo, dejado_por, dejado_at)
    values (v_acc, v_e, 'mov:' || r.mov, 'no_se_sabe_quien', '2026-11-01', r.imp, 'Prueba R23n: quedó fuera de lo mandado.', 'Prueba', timestamptz '2026-11-27 22:59:00+00');
  end loop;
  -- Con tarjeta: 60,00 (09/11, abonado el 10/11), 96,80 (16/11, abonado el 17/11) y 96,80 (25/11, sin abonar), en Pendientes.
  for r in select * from (values
      (timestamptz '2026-11-09 14:43:54+00', 60.00, date '2026-11-10', true), (timestamptz '2026-11-16 20:12:04+00', 96.80, date '2026-11-17', true),
      (timestamptz '2026-11-25 16:06:06+00', 96.80, null, false)) x(pagado, imp, abono, abonado) loop
    v_ab := null;
    if r.abonado then
      insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
      values (v_acc, v_e, v_ta, v_st, r.abono, r.abono, r.imp, 'pr23n-abono-' || r.abono, 'pr23n-abono-' || r.abono) returning id into v_ab;
      insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id)
      values (v_ab, v_acc, v_e, r.abono, r.imp, 'tarjeta', 'tarjeta', 'Prueba R23n: el abono del TPV', '2026-11-01', 'prueba', null);
    end if;
    insert into public.conta_banco_cobro_tarjeta (company_id, pagado_en, importe, account_id, movement_id, crm_id, etapa, cegid_codigo, estado, porque)
    values (v_e, r.pagado, r.imp, v_acc, v_ab, null, null, null, 'sin_negociacion', 'Prueba R23n');
    insert into public.conta_factura_pendiente (account_id, company_id, clave, tipo, mes, importe, motivo, dejado_por, dejado_at)
    values (v_acc, v_e, public._conta_qbo_clave_tpv(r.pagado, r.imp), 'no_se_sabe_quien', '2026-11-01', r.imp, 'Prueba R23n: quedó fuera de lo mandado.', 'Prueba', timestamptz '2026-11-27 22:59:00+00');
  end loop;
  -- El suplido recibido de 1.000,00 (R23m, ya aplicado): la tarjeta del 05/11 con su abono, su línea mandada al 1266, la decisión
  -- del 27/11 (facturar · 1266 · 0039), y su corrección «No se factura · suplido recibido» a la 55500024 con su asiento propuesto.
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
  values (v_acc, v_e, v_ta, v_st, '2026-11-06', '2026-11-06', 1000, 'pr23n-abono-1000', 'pr23n-abono-1000') returning id into v_ab;
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id)
  values (v_ab, v_acc, v_e, '2026-11-06', 1000, 'tarjeta', 'tarjeta', 'Prueba R23n: el abono del TPV', '2026-11-01', 'prueba', null);
  insert into public.conta_banco_cobro_tarjeta (company_id, pagado_en, importe, account_id, movement_id, crm_id, etapa, cegid_codigo, estado, porque)
  values (v_e, '2026-11-05 08:37:18+00', 1000, v_acc, v_ab, 'PR23N-1', 'enlace_pago', 1266, 'casado', 'Prueba R23n');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, origen_clave, parte)
  values (v_e, v_acc, 'tpv:2026-11-05T08:37:18Z|1000.00', '2026-11', 1266, 2, '0039', '1', 'Otros trámites', 826.45, 1000, 'mandada', 'Prueba', 'tpv:2026-11-05T08:37:18Z|1000.00', 'decision');
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, quien, at)
  values (v_e, v_acc, 'tpv:2026-11-05T08:37:18Z|1000.00', 'facturar', '0039', 1266, 'Julio (27/11)', timestamptz '2026-11-27 11:21:46.636603+00');
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
  values (v_acc, v_e, 'pymes', '55500024', '555', 'Suplidos Enosis Team Work SL', 'own', 'manual', 'Prueba R23n') returning id into v_555;
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:' || v_acc, true);
  v_asiento := public._conta_qbo_suplido_asiento(v_e, 'tpv:2026-11-05T08:37:18Z|1000.00', 100000, v_555, 'Enosis Team Work SL', 'Prueba');
  perform set_config('request.jwt.claims', '', true);
  perform set_config('folvy.cuenta_activa', '', true);
  insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos, quien)
  values (v_acc, v_e, '2026-11-01', 1266, '1', 'tpv:2026-11-05T08:37:18Z|1000.00', 'no_se_factura',
          jsonb_build_object('motivo', 'suplido_recibido', 'titular', 'Enosis Team Work SL', 'cuenta_id', v_555, 'cuenta', '55500024', 'asiento_id', v_asiento), 'Prueba');
  -- Pagos a cuenta de facturas de antes del banco en Sumied (que empieza en noviembre): la 1/2515 (1.351,61, del 02/10) y la 1/2275
  -- (121,00, del 04/09), con lo pagado antes que comprobó QBO (la 2231); y la 1/2600 (200,00, del 15/10), sin nada comprobado.
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, fecha_cegid, base, iva, total) values
    (v_e, v_acc, 2026, '1', 2515, 1006, 20261002, 1117.03, 234.58, 1351.61), (v_e, v_acc, 2026, '1', 2275, 645, 20260904, 100, 21, 121),
    (v_e, v_acc, 2026, '1', 2600, 700, 20261015, 165.29, 34.71, 200);
  for r in select * from (values ('00000000-0000-4000-8000-00000000f611'::uuid, 351.61, '1/2515', 35161), ('00000000-0000-4000-8000-00000000f612', 100.00, '1/2275', 10000),
                                 ('00000000-0000-4000-8000-00000000f613', 50.00, '1/2600', 5000)) x(mov, imp, factura, cent) loop
    insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
    values (r.mov, v_acc, v_e, v_ta, v_st, '2026-11-25', '2026-11-25', r.imp, 'pr23n-' || r.mov, 'pr23n-' || r.mov);
    insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id)
    values (r.mov, v_acc, v_e, '2026-11-25', r.imp, 'transferencia', 'sin_cliente', 'Prueba R23n', '2026-11-01', 'prueba', null);
    insert into public.conta_banco_decision (company_id, account_id, clave, decision, factura, quien) values (v_e, v_acc, 'mov:' || r.mov, 'paga_factura', r.factura, 'Prueba');
    insert into public.conta_banco_decision_parte (company_id, clave, factura, cent, account_id, quien) values (v_e, 'mov:' || r.mov, r.factura, r.cent, v_acc, 'Prueba');
  end loop;
end $$;

-- La huella de todo lo que toca la 2231, fila a fila.
create function pg_temp.huella() returns text language sql as $$
  select md5(concat_ws('#',
    (select string_agg(to_jsonb(p)::text, '|' order by p.id) from public.conta_factura_pendiente p where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(d)::text, '|' order by d.clave) from public.conta_banco_decision d where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg((to_jsonb(s) - 'id' - 'created_at')::text, '|' order by s.code) from public.invoice_series s where s.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select count(*)::text from public.customer_invoice i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(x)::text, '|' order by x.factura) from public.conta_factura_pago_anterior x where x.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(p.id || ':' || coalesce(p.tax_id, '-') || ':' || coalesce(p.archived_at::text, '-') || ':' || p.name, '|' order by p.id) from public.party p
      where p.id in ('d179c3c9-98c7-4842-85b3-bb30772cab02', '3570aa46-5aa7-4c95-a1b0-cfea608e1b56')),
    (select string_agg(to_jsonb(c)::text, '|' order by c.party_id) from public.conta_cobro_cliente c where c.party_id in ('d179c3c9-98c7-4842-85b3-bb30772cab02', '3570aa46-5aa7-4c95-a1b0-cfea608e1b56')),
    (select count(*)::text from public.conta_cegid_atado a where a.party_id in ('d179c3c9-98c7-4842-85b3-bb30772cab02', '3570aa46-5aa7-4c95-a1b0-cfea608e1b56')),
    (select count(*)::text from public.conta_cliente_union u where u.kept_party_id = '3570aa46-5aa7-4c95-a1b0-cfea608e1b56'),
    (select count(*)::text from public.conta_cliente_dato_cambio x where x.party_id in ('d179c3c9-98c7-4842-85b3-bb30772cab02', '3570aa46-5aa7-4c95-a1b0-cfea608e1b56'))))
$$;
insert into _r23n select 'huella0', pg_temp.huella();

-- 2 · La guarda: con la serie S ya creada, PARA sin tocar nada.
insert into public.invoice_series (account_id, company_id, code, name, doc_type) values ('f4e8032d-510a-4e57-914c-4b67732d8655', '58e574ec-012a-4483-9f5b-3501cc023ba4', 'S', 'Prueba', 'simplified');
savepoint guarda;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261130T2231_r23n_simplificadas_qbo_noviembre.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
\if :guarda_fallo
\echo 'PRUEBA R23n · 2: la 2231 ha parado.'
\else
do $$ begin raise exception 'PRUEBA R23n · 2: con la serie S ya creada, la 2231 no ha parado.'; end $$;
\endif
delete from public.invoice_series where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and code = 'S';
do $$ begin
  if pg_temp.huella() <> (select v from _r23n where k = 'huella0') then raise exception 'PRUEBA R23n · 2: la guarda ha dejado algo escrito.'; end if;
  raise notice 'PRUEBA R23n · 2: con la serie S ya creada, la 2231 PARA sin tocar nada. OK';
end $$;

-- 3 · La 2231.
\i supabase/migrations/20261130T2231_r23n_simplificadas_qbo_noviembre.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
begin
  if (select count(*) from public.conta_banco_decision where company_id = v_e and decision = 'simplificada' and quien = 'QBO vía Julio (30/11, R23n)' and nota is not null and texto is not null) <> 4 then
    raise exception 'PRUEBA R23n · 3: no hay 4 decisiones «simplificada» con texto y nota.'; end if;
  if not exists (select 1 from public.invoice_series where company_id = v_e and code = 'S' and doc_type = 'simplified' and is_active and starts_at = 1 and formato = '{año}/{serie}/{número}') then
    raise exception 'PRUEBA R23n · 3: la serie S no está como se espera.'; end if;
  if (select count(*) from public.conta_factura_pendiente where company_id = v_e and resuelto_por = 'QBO vía Julio (30/11, R23n)' and resuelto_mes = '2026-11-01') <> 5 then
    raise exception 'PRUEBA R23n · 3: no salen 5 de Pendientes (las 4 simplificadas y la ficha d179c3c9).'; end if;
  if (select codigo_cliente from public.conta_cobro_cliente where company_id = v_e and party_id = '3570aa46-5aa7-4c95-a1b0-cfea608e1b56') is distinct from 1001
     or (select gc_cliente_id from public.conta_cobro_cliente where company_id = v_e and party_id = '3570aa46-5aa7-4c95-a1b0-cfea608e1b56') is distinct from 'CU01MDJN2KRKTRYM2C82JRY72225'
     or exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = 'd179c3c9-98c7-4842-85b3-bb30772cab02')
     or not exists (select 1 from public.party where id = 'd179c3c9-98c7-4842-85b3-bb30772cab02' and archived_at is not null)
     or exists (select 1 from public.party where id = '3570aa46-5aa7-4c95-a1b0-cfea608e1b56' and (archived_at is not null or tax_id <> 'X0000001A'))
     or not exists (select 1 from public.conta_cegid_atado where company_id = v_e and party_id = '3570aa46-5aa7-4c95-a1b0-cfea608e1b56' and codigo = 1001) then
    raise exception 'PRUEBA R23n · 3: no queda la 3570aa46 con el 1001 y el GoCardless, y la d179c3c9 archivada.'; end if;
  if exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = 'tpv:2026-11-25T16:06:06Z|96.80') then raise exception 'PRUEBA R23n · 3: el de 96,80 sin abonar tiene decisión.'; end if;
  if not exists (select 1 from public.conta_banco_decision d join public.company_account a on a.id = d.cuenta_id
                  where d.company_id = v_e and d.clave = 'tpv:2026-11-05T08:37:18Z|1000.00' and d.decision = 'suplido_recibido' and a.code = '55500024'
                    and d.titular = 'Enosis Team Work SL' and d.asiento_id is not null and d.antes->>'decision' = 'facturar' and (d.antes->>'cliente')::int = 1266) then
    raise exception 'PRUEBA R23n · 3: la decisión del suplido de 1.000,00 no es la de su corrección.'; end if;
  raise notice 'PRUEBA R23n · 3: la decisión del suplido de 1.000,00 ya es «suplido_recibido» a la 55500024 (la del 27/11, en «antes»). OK';
  raise notice 'PRUEBA R23n · 3: la serie S, 4 decisiones «simplificada» con su texto y su nota, 4 fuera de Pendientes y la d179c3c9 atada al 1001 y juntada con la 3570aa46 (queda la de ERP10, con el 1001 y el GoCardless); el de 96,80 sin abonar, no. OK';
end $$;
insert into _r23n select 'huella3', pg_temp.huella();

-- 4 · La relación, como a1.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:f4e8032d-510a-4e57-914c-4b67732d8655', true);
do $$
declare r jsonb := pg_temp.rel(); c jsonb; f jsonb;
begin
  -- Cobrado: 140 + 86 + 500 + 50 + 60 + 96,80 + 1.000 + 351,61 + 100 + 50 = 2.434,41 (el de 96,80 sin abonar no cuenta). En
  -- simplificadas: 382,80; el suplido de 1.000,00, una sola vez (la decisión y la corrección dicen lo mismo); pagan facturas
  -- que ya existían: 501,61.
  if (r->>'cobrado_cent')::bigint <> 243441 or (r->>'con_factura_nueva_cent')::bigint <> 38280 or (r->>'pendiente_cent')::bigint <> 55000
     or (r->>'con_factura_existente_cent')::bigint <> 50161
     or (r->>'suplido_recibido_cent')::bigint <> 100000 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA R23n · 4: la relación no es como se espera (%).', r->>'frase'; end if;
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'clave' = 'tpv:2026-11-16T20:12:04Z|96.80';
  if c->>'donde' <> 'nueva' or c->'partes'->0->>'serie' <> 'S' or c->'partes'->0->>'factura' is not null or (c->'partes'->0->>'simplificada')::boolean is not true then
    raise exception 'PRUEBA R23n · 4: el de 96,80 no va en una simplificada por emitir (%).', c; end if;
  if (select count(*) from jsonb_array_elements(r->'facturas') x where (x->>'simplificada')::boolean and x->>'estado' = 'por_emitir' and x->>'serie' = 'S') <> 4 then
    raise exception 'PRUEBA R23n · 4: la lista de facturas no lleva las 4 simplificadas por emitir (%).', r->'facturas'; end if;
  select x into f from jsonb_array_elements(r->'facturas') x where (x->>'simplificada')::boolean and (x->'cobro'->>'cent')::bigint = 9680;
  if f->'cobro'->>'via' <> 'Tarjeta' or f->'cobro'->>'fecha' <> '2026-11-16' or f->>'nota' not like '%880%911%' or f->>'nombre' <> 'Factura simplificada (sin destinatario)' then
    raise exception 'PRUEBA R23n · 4: la simplificada de 96,80 no lleva su cobro y su nota (%).', f; end if;
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'clave' = 'tpv:2026-11-05T08:37:18Z|1000.00';
  if c->>'donde' <> 'suplido_recibido' or jsonb_array_length(c->'partes') <> 1 or c->'partes'->0->'asiento'->>'estado' <> 'propuesto'
     or (c->'partes'->0->'asiento'->>'cent')::bigint <> 100000 or c->'partes'->0->>'cuenta' <> '55500024' then
    raise exception 'PRUEBA R23n · 4: el suplido de 1.000,00 no sale una vez, a la 55500024, con su asiento propuesto (%).', c; end if;
  if (public.conta_qbo_simplificadas_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', '2026-11')->>'siguiente')::int <> 1 then raise exception 'PRUEBA R23n · 4: la siguiente simplificada no es la 1.'; end if;
  if (select string_agg((x->>'factura') || '=' || (x->>'pagado_mes_cent') || '/' || coalesce(x->>'pagado_antes_cent', '-') || '/' || coalesce(x->>'queda_cent', 'no se sabe') || '/' || (x->>'antes_conocido'), ' ' order by x->>'factura')
        from jsonb_array_elements(r->'pagos_a_cuenta') x) <> '2026/1/2275=10000/0/2100/true 2026/1/2515=35161/100000/0/true 2026/1/2600=5000/0/no se sabe/false' then
    raise exception 'PRUEBA R23n · 4: los pagos a cuenta no son los esperados (%).', r->'pagos_a_cuenta'; end if;
  if (select x->>'antes_nota' from jsonb_array_elements(r->'pagos_a_cuenta') x where x->>'factura' = '2026/1/2600') <> 'Pagos anteriores al 01/11/2026: no están en Sumied.'
     or (select x->>'antes_nota' from jsonb_array_elements(r->'pagos_a_cuenta') x where x->>'factura' = '2026/1/2275') not like 'Sin pago anterior localizado%' then
    raise exception 'PRUEBA R23n · 4: las notas de lo pagado antes no son las esperadas.'; end if;
  if (r->>'total_facturas')::bigint <> 38280 then raise exception 'PRUEBA R23n · 4: el total de las facturas no son las 4 simplificadas (%).', r->>'total_facturas'; end if;
  raise notice 'PRUEBA R23n · 4: %; las 4 simplificadas en la lista, cada una con su cobro y su nota. OK', r->>'frase';
end $$;

-- 5 · «Factura simplificada» como a1.
savepoint decidir;
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; ok boolean; f jsonb;
begin
  ok := false;
  begin perform public.conta_banco_simplificada(v_e, 'tpv:2026-11-25T16:06:06Z|96.80', 'Cita online, consultas', null, '0035');
  exception when others then ok := sqlerrm like '%aún no ha entrado en el banco%'; end;
  if not ok then raise exception 'PRUEBA R23n · 5: un pago con tarjeta sin abono no para.'; end if;
  ok := false;
  begin perform public.conta_banco_simplificada(v_e, 'mov:00000000-0000-4000-8000-00000000f601', 'Gestoría', null, null);
  exception when others then ok := sqlerrm like '%400 €%'; end;
  if not ok then raise exception 'PRUEBA R23n · 5: uno de 500,00 no para por el tope de 400 €.'; end if;
  f := public.conta_banco_simplificada(v_e, 'mov:00000000-0000-4000-8000-00000000f602', '  Trámite   suelto ', 'Pagó en el banco el 21/11', null);
  if not exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = 'mov:00000000-0000-4000-8000-00000000f602' and decision = 'simplificada' and texto = 'Trámite suelto')
     or exists (select 1 from public.conta_factura_pendiente where company_id = v_e and clave = 'mov:00000000-0000-4000-8000-00000000f602' and resuelto_at is null) then
    raise exception 'PRUEBA R23n · 5: el de 50,00 no queda para una simplificada o no sale de Pendientes (%).', f; end if;
  perform public.conta_banco_simplificada_nota(v_e, 'mov:00000000-0000-4000-8000-00000000f602', 'Otra nota');
  if (select nota from public.conta_banco_decision where company_id = v_e and clave = 'mov:00000000-0000-4000-8000-00000000f602') <> 'Otra nota' then raise exception 'PRUEBA R23n · 5: la nota no cambia.'; end if;
  perform public.conta_banco_simplificada_deshacer(v_e, 'mov:00000000-0000-4000-8000-00000000f602');
  if exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = 'mov:00000000-0000-4000-8000-00000000f602') then raise exception 'PRUEBA R23n · 5: deshacer no la quita.'; end if;
  raise notice 'PRUEBA R23n · 5: como a1, sin abono PARA, más de 400 € PARA, uno de 50,00 sí (sale de Pendientes), su nota cambia y se deshace. OK';
end $$;
rollback to savepoint decidir;
reset role;

-- 6 · Las vueltas atrás, sin nada emitido (y se sigue como estaba).
savepoint vueltas;
\i supabase/vuelta-atras/20261130T2231_r23n_simplificadas_qbo_noviembre.down.sql
do $$ begin
  if pg_temp.huella() <> (select v from _r23n where k = 'huella0') then raise exception 'PRUEBA R23n · 6: la vuelta atrás de la 2231 no lo deja exactamente como en el paso 0.'; end if;
  raise notice 'PRUEBA R23n · 6: la vuelta atrás de la 2231 lo deja EXACTAMENTE como estaba, fila a fila. OK';
end $$;
\i supabase/vuelta-atras/20261130T2230_r23n_facturas_simplificadas.down.sql
do $$ begin
  if (select prosrc from pg_proc where oid = 'public.conta_venta_emitir(uuid,text)'::regprocedure) like '%R23n%'
     or (select prosrc from pg_proc where oid = 'public.conta_qbo_relacion_del_mes(uuid,date)'::regprocedure) like '%R23n%'
     or (select prosrc from pg_proc where oid = 'public.conta_qbo_relacion_del_mes(uuid,date)'::regprocedure) not like '%R23m%' then
    raise exception 'PRUEBA R23n · 6: conta_venta_emitir o la relación no son las de antes.'; end if;
  if to_regclass('public.conta_qbo_simplificada_emitida') is not null or to_regprocedure('public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)') is not null
     or exists (select 1 from information_schema.columns where table_name = 'conta_banco_decision' and column_name = 'nota') then
    raise exception 'PRUEBA R23n · 6: la vuelta atrás de la 2230 no lo ha quitado todo.'; end if;
  raise notice 'PRUEBA R23n · 6: la vuelta atrás de la 2230 deja conta_venta_emitir y la relación como estaban y quita lo nuevo. OK';
end $$;
rollback to savepoint vueltas;

-- 7 · Emitir, como a1.
set local role authenticated;
do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; ok boolean; r jsonb; v_claves jsonb; x record; v_lista text;
begin
  select jsonb_agg(s->>'clave') into v_claves from jsonb_array_elements(public.conta_qbo_simplificadas_del_mes(v_e, '2026-11')->'simplificadas') s;
  if jsonb_array_length(v_claves) <> 4 then raise exception 'PRUEBA R23n · 7: la lista no tiene 4 (%).', v_claves; end if;
  -- Con «Facturar con Sumied» apagado, no.
  ok := false;
  begin perform public.conta_qbo_simplificadas_emitir(v_e, '2026-11', v_claves, 'Prueba');
  exception when others then ok := sqlerrm like '%Facturar con Sumied%'; end;
  if not ok then raise exception 'PRUEBA R23n · 7: con «Facturar con Sumied» apagado, emite.'; end if;
end $$;
reset role;
insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde) values ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'f4e8032d-510a-4e57-914c-4b67732d8655', '2026-12-01')
on conflict (company_id) do update set factura_sumied_desde = excluded.factura_sumied_desde;
set local role authenticated;
do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; ok boolean; r jsonb; v_claves jsonb; v_lista text; v_varios uuid := (select v::uuid from _r23n where k = 'varios');
begin
  select jsonb_agg(s->>'clave') into v_claves from jsonb_array_elements(public.conta_qbo_simplificadas_del_mes(v_e, '2026-11')->'simplificadas') s;
  -- Con otra lista (falta una), no.
  ok := false;
  begin perform public.conta_qbo_simplificadas_emitir(v_e, '2026-11', v_claves - 0, 'Prueba');
  exception when others then ok := sqlerrm like '%han cambiado%'; end;
  if not ok then raise exception 'PRUEBA R23n · 7: con otra lista, emite.'; end if;
end $$;
-- Con un hueco en el contador, no.
reset role;
insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number) values ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'f4e8032d-510a-4e57-914c-4b67732d8655', 'S', 2026, 3);
set local role authenticated;
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; ok boolean := false; v_claves jsonb;
begin
  select jsonb_agg(s->>'clave') into v_claves from jsonb_array_elements(public.conta_qbo_simplificadas_del_mes(v_e, '2026-11')->'simplificadas') s;
  begin perform public.conta_qbo_simplificadas_emitir(v_e, '2026-11', v_claves, 'Prueba');
  exception when others then ok := sqlerrm like '%hueco%'; end;
  if not ok then raise exception 'PRUEBA R23n · 7: con un hueco en el contador, emite.'; end if;
end $$;
reset role;
delete from public.customer_invoice_counter where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and series_code = 'S';
set local role authenticated;
do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; ok boolean; r jsonb; v_claves jsonb; v_lista text; v_varios uuid := (select v::uuid from _r23n where k = 'varios');
begin
  select jsonb_agg(s->>'clave') into v_claves from jsonb_array_elements(public.conta_qbo_simplificadas_del_mes(v_e, '2026-11')->'simplificadas') s;
  if exists (select 1 from public.customer_invoice where company_id = v_e) then raise exception 'PRUEBA R23n · 7: los intentos han dejado facturas.'; end if;

  -- Con la lista buena.
  r := public.conta_qbo_simplificadas_emitir(v_e, '2026-11', v_claves, 'Prueba');
  insert into _r23n values ('frase', r->>'frase');
  select string_agg(ci.number_text || '=' || round(ci.total * 100) || ':' || e.clave, ' ' order by ci.number) into v_lista
    from public.conta_qbo_simplificada_emitida e join public.customer_invoice ci on ci.id = e.invoice_id where e.company_id = v_e;
  if v_lista <> '2026/S/1=6000:tpv:2026-11-09T14:43:54Z|60.00 2026/S/2=14000:mov:03ea71cb-4c9a-45d1-8196-89a5349cf54d 2026/S/3=9680:tpv:2026-11-16T20:12:04Z|96.80 2026/S/4=8600:mov:5e60ed45-e594-44ce-a510-e06f2c002365' then
    raise exception 'PRUEBA R23n · 7: la numeración no es la esperada (%).', v_lista; end if;
  if exists (select 1 from public.customer_invoice where company_id = v_e and series_code = 'S' and (status <> 'emitida' or customer <> '{}'::jsonb or party_id <> v_varios)) then
    raise exception 'PRUEBA R23n · 7: alguna simplificada no está emitida, lleva destinatario o no es de «Clientes varios».'; end if;
  if (select string_agg(round(ci.base * 100) || '+' || round(ci.tax * 100), ' ' order by ci.number) from public.customer_invoice ci where ci.company_id = v_e and ci.series_code = 'S')
     <> '4959+1041 11570+2430 8000+1680 7107+1493' then raise exception 'PRUEBA R23n · 7: base e IVA no son los esperados.'; end if;
  if exists (select 1 from public.vat_book_entry v join public.customer_invoice ci on ci.entry_id = v.entry_id
              where ci.company_id = v_e and ci.series_code = 'S' and (v.invoice_type <> 'F2' or v.counterpart_tax_id is not null or v.counterpart_name is not null))
     or (select count(*) from public.vat_book_entry v join public.customer_invoice ci on ci.entry_id = v.entry_id where ci.company_id = v_e and ci.series_code = 'S') <> 4 then
    raise exception 'PRUEBA R23n · 7: el libro no las lleva como F2 sin destinatario.'; end if;
  if (select count(*) from public.journal_line l join public.company_account a on a.id = l.company_account_id join public.customer_invoice ci on ci.entry_id = l.entry_id
       where ci.company_id = v_e and ci.series_code = 'S' and a.code = '43000504' and l.debit = ci.total) <> 4 then
    raise exception 'PRUEBA R23n · 7: los asientos no van a la 43000504.'; end if;
  if exists (select 1 from public.conta_qbo_simplificada_emitida e where e.company_id = v_e
              and not ((e.pdf_datos->>'simplificada')::boolean and (e.pdf_datos->'pagado'->>'cent')::bigint = e.cent and jsonb_array_length(e.pdf_datos->'filas') = 1)) then
    raise exception 'PRUEBA R23n · 7: lo que pinta el PDF no se ha guardado bien.'; end if;
  r := pg_temp.rel();
  if (select count(*) from jsonb_array_elements(r->'facturas') x where (x->>'simplificada')::boolean and x->>'estado' = 'emitida' and x->>'numero' like '2026/S/%') <> 4
     or not (r->>'cuadra')::boolean or (r->>'con_factura_nueva_cent')::bigint <> 38280 then
    raise exception 'PRUEBA R23n · 7: la relación no las da emitidas con su número (%).', r->>'frase'; end if;
  if (select x->'partes'->0->>'factura' from jsonb_array_elements(r->'cobros') x where x->>'clave' = 'mov:5e60ed45-e594-44ce-a510-e06f2c002365') <> '2026/S/4' then
    raise exception 'PRUEBA R23n · 7: el cobro de 86,00 no dice su simplificada.'; end if;
  -- Otra vez: no queda ninguna.
  ok := false;
  begin perform public.conta_qbo_simplificadas_emitir(v_e, '2026-11', v_claves, 'Prueba');
  exception when others then ok := sqlerrm like '%han cambiado%'; end;
  if not ok then raise exception 'PRUEBA R23n · 7: otra vez, emite algo.'; end if;
  -- Una emitida no se deshace ni se cambia; su nota, sí.
  ok := false;
  begin perform public.conta_banco_simplificada_deshacer(v_e, 'mov:5e60ed45-e594-44ce-a510-e06f2c002365');
  exception when others then ok := sqlerrm like '%ya tiene su factura simplificada emitida%'; end;
  if not ok then raise exception 'PRUEBA R23n · 7: una emitida se deshace.'; end if;
  ok := false;
  begin perform public.conta_banco_simplificada(v_e, 'mov:5e60ed45-e594-44ce-a510-e06f2c002365', 'Otra cosa', null, null);
  exception when others then ok := sqlerrm like '%ya tiene su factura simplificada emitida%'; end;
  if not ok then raise exception 'PRUEBA R23n · 7: una emitida se cambia.'; end if;
  perform public.conta_banco_simplificada_nota(v_e, 'mov:5e60ed45-e594-44ce-a510-e06f2c002365', 'Nota de después');
  -- Una factura normal sigue pidiendo NIF.
  ok := false;
  begin
    perform public.conta_venta_emitir((public.conta_venta_guardar(v_e, null, jsonb_build_object('cliente_id', (select p.id from public.party p where p.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and p.name = 'Cliente sin NIF de prueba R23n'), 'fecha', '2026-11-30', 'serie', 'F'),
      jsonb_build_array(jsonb_build_object('concepto', 'Prueba', 'cantidad', 1, 'precio', 10, 'tipo_id', (select id from public.tax_rate where is_system and code = 'iva_general' and rate = 21 limit 1),
        'cuenta_id', (select id from public.company_account where company_id = v_e and code like '705%' limit 1))), 'Prueba')->>'id')::uuid, 'Prueba');
  exception when others then ok := sqlerrm like '%Falta el NIF%'; end;
  if not ok then raise exception 'PRUEBA R23n · 7: una factura normal sin NIF se emite.'; end if;
  raise notice 'PRUEBA R23n · 7: como a1, apagado/otra lista/hueco NO; con la lista buena, %; sin destinatario, F2, a la 43000504, con su PDF; otra vez nada; emitida no se deshace (la nota sí); una normal sigue pidiendo NIF. OK', (select v from _r23n where k = 'frase');
end $$;
reset role;

-- 8 · Con simplificadas emitidas, la vuelta atrás de la 2231 PARA.
savepoint con_emitidas;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261130T2231_r23n_simplificadas_qbo_noviembre.down.sql
\set emitidas_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint con_emitidas;
\if :emitidas_fallo
\echo 'PRUEBA R23n · 8: con simplificadas emitidas, la vuelta atrás de la 2231 ha parado. OK'
\else
do $$ begin raise exception 'PRUEBA R23n · 8: con simplificadas emitidas, la vuelta atrás de la 2231 no ha parado.'; end $$;
\endif

rollback;

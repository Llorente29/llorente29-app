-- supabase/staging/sql/20261130_r23m_suplido_recibido_prueba.sql
--
-- SOLO STAGING. Prueba del R23m · tanda 2: la 20261130T2120 (un cobro con varias líneas, el suplido recibido y los pagos a
-- cuenta), que el ensayo de staging pone delante en la misma sesión, y la 20261130T2121 (los datos de QBO), con \i aquí
-- dentro. Todo en una transacción con ROLLBACK: staging no cambia. En la cuenta y la empresa de QBO creadas DENTRO de la
-- transacción con los ids que nombra la 2121 (fichas, clientes y facturas de Cegid, cobros del banco y con tarjeta, la
-- línea de 1.000,00 €, el cliente de GoCardless y los pendientes, INVENTADOS, T11), con a1 de administrador de esa cuenta
-- (solo aquí) para leer la relación como un usuario («set local role authenticated»).
--   1. Sin la empresa de QBO, la 2121 no hace nada.
--   2. La guarda: con la línea de 1.000,00 € ya corregida, PARA sin tocar nada.
--   3. La 2121: las 5 decisiones, 13 líneas, 2 partes, la 555 nueva «Suplidos Enosis Team Work SL» con su asiento PROPUESTO
--      (572 → 555, 1.000,00), la corrección «suplido recibido», la 725 con su GoCardless y 7 fuera de Pendientes.
--   4. La relación (como a1), con otro cobro de 500,00 aún sin decidir: cobrado 3.595,01 = existente 451,61 + suplido
--      recibido 1.000,00 + pendiente 2.143,40; cuadra;
--      pagos a cuenta: la 1/2275 (pagado 100,00, le quedan 21,00) y la 1/2515 (pagado 351,61). Con las 4 líneas del cobro
--      de 730,00 mandadas («:l2»…«:l4»), 730,00 pasan a factura nueva y sigue cuadrando.
--   5. «Es un suplido recibido» como a1 en otro cobro: va a la misma 555 (la del nombre), su asiento propuesto, sale de
--      Pendientes y la relación lo cuenta; un cobro ya en una línea, PARA diciendo dónde se marca; deshacerlo quita el
--      asiento. «No se factura › suplido recibido» deshecho como a1 se lleva su asiento.
--   6. Otra vez la 2121: PARA sin tocar nada.
--   7. La vuelta atrás de la 2121: con un cobro mandado, PARA; sin él, todo EXACTAMENTE como en el paso 0, fila a fila. La de
--      la 2120: con líneas, PARA; sin nada, deja las funciones del R23l y quita lo nuevo.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA R23m: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_banco_decision_linea') is null then raise exception 'PRUEBA R23m · 0: falta la 20261130T2120 delante.'; end if;
end $$;
set local statement_timeout = '300s';
create temp table _r23m (k text primary key, v text) on commit drop;
grant all on _r23m to authenticated;
create function pg_temp.rel() returns jsonb language sql as $$
  select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01')
$$;
grant execute on function pg_temp.rel() to authenticated;

-- 1 · Sin la empresa de QBO, nada.
create temp table _cuenta1 on commit drop as select (select count(*) from public.conta_banco_decision) d, (select count(*) from public.company_account) ca;
\i supabase/migrations/20261130T2121_r23m_cobros_qbo_noviembre.sql
do $$ begin
  if (select d from _cuenta1) <> (select count(*) from public.conta_banco_decision) or (select ca from _cuenta1) <> (select count(*) from public.company_account) then
    raise exception 'PRUEBA R23m · 1: la 2121 ha escrito algo sin la empresa de QBO.'; end if;
  raise notice 'PRUEBA R23m · 1: sin la empresa de QBO, la 2121 no hace nada. OK';
end $$;

-- 0 · Como en producción el 30/11, con datos inventados.
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_ta uuid; v_st uuid; v_p uuid; r record; v_abono uuid; v_572 uuid;
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba R23m', 'prueba-r23m-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name) values (v_e, v_acc, 'Empresa de prueba R23m');
  insert into public.user_profiles (user_id, account_id, role, active) values ('c01a0000-0000-4000-8000-0000000000a1', v_acc, 'admin', true);
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on, status, origin) values (v_acc, v_e, '2026', '2026-01-01', '2026-12-31', 'open', 'folvy');
  insert into public.treasury_account (account_id, company_id, kind, name) values (v_acc, v_e, 'cash', 'Banco (prueba R23m)') returning id into v_ta;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
  values (v_acc, v_e, 'pymes', '57200000', '572', 'Bancos (prueba R23m)', 'own', 'manual', 'Prueba R23m') returning id into v_572;
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
  values (v_acc, v_e, 'pymes', '55500001', '555', 'Suplidos Otra Sociedad de Prueba SL', 'own', 'manual', 'Prueba R23m');
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  values (v_acc, v_e, v_572, 'bank_account', v_ta::text, 'principal', 'manual');
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (v_acc, v_e, v_ta, 'fichero', 'csv', '2026-11-01', '2026-11-30', 7, 7, 0, 'sin_saldo', 'Prueba R23m') returning id into v_st;
  -- Clientes de Cegid y fichas (NIF inventados); la 725, sin GoCardless.
  for r in select * from (values (968), (54), (194), (1006), (1266), (725), (645)) x(codigo) loop
    insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values (v_e, v_acc, r.codigo, 'Cliente de prueba ' || r.codigo, 'B0000' || lpad(r.codigo::text, 4, '0'));
    if r.codigo = 725 then
      insert into public.party (id, account_id, name, tax_id) values ('7ea5b89a-924c-4c3a-9426-99a4e606f278', v_acc, 'Ficha de prueba 725', 'B00000725');
      insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, updated_at, updated_by_name)
      values (v_e, '7ea5b89a-924c-4c3a-9426-99a4e606f278', v_acc, 725, timestamptz '2026-11-27 07:53:28+00', 'Prueba');
    elsif r.codigo <> 645 then
      insert into public.party (account_id, name, tax_id) values (v_acc, 'Ficha de prueba ' || r.codigo, 'B0000' || lpad(r.codigo::text, 4, '0')) returning id into v_p;
      insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, v_p, v_acc, r.codigo);
    end if;
  end loop;
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, fecha_cegid, base, iva, total) values
    (v_e, v_acc, 2026, '1', 2515, 1006, 20261002, 520, 109.20, 1351.61), (v_e, v_acc, 2026, '1', 2275, 645, 20260904, 100, 21, 121);
  -- Los cobros del banco, con sus pendientes; y la decisión del 28/11 del de 730,00.
  for r in select * from (values
      ('f813b716-33c5-482d-b48a-faca4487b379'::uuid, 730.00), ('1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 338.80), ('18cc8780-5a26-4d97-af0b-894098c74d70', 393.10),
      ('252212aa-bc34-46d6-9f9f-be5cf96ec90b', 533.11), ('20e6a7d0-c2ab-43ed-adb1-89ce04c5948f', 100.00), ('00000000-0000-4000-8000-00000000f501', 500.00)) x(mov, imp) loop
    insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
    values (r.mov, v_acc, v_e, v_ta, v_st, '2026-11-12', '2026-11-12', r.imp, 'pr23m-' || r.mov, 'pr23m-' || r.mov);
    insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id)
    values (r.mov, v_acc, v_e, '2026-11-12', r.imp, 'transferencia', 'sin_cliente', 'Prueba R23m', '2026-11-01', 'prueba', null);
    insert into public.conta_factura_pendiente (account_id, company_id, clave, tipo, mes, importe, motivo, dejado_por, dejado_at)
    values (v_acc, v_e, 'mov:' || r.mov, 'no_se_sabe_quien', '2026-11-01', r.imp, 'Prueba R23m: quedó fuera de lo mandado.', 'Prueba', timestamptz '2026-11-27 22:59:00+00');
  end loop;
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, quien, at)
  values (v_e, v_acc, 'mov:f813b716-33c5-482d-b48a-faca4487b379', 'facturar', '00001', 1024, 'Prueba', timestamptz '2026-11-28 13:45:35+00');
  -- La tarjeta: el pago de 1.000,00 con su abono del 06/11 y su línea mandada a 1266.
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
  values (v_acc, v_e, v_ta, v_st, '2026-11-06', '2026-11-06', 1060, 'pr23m-abono', 'pr23m-abono') returning id into v_abono;
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id)
  values (v_abono, v_acc, v_e, '2026-11-06', 1060, 'tarjeta', 'tarjeta', 'Prueba R23m: el abono del TPV', '2026-11-01', 'prueba', null);
  insert into public.conta_banco_cobro_tarjeta (company_id, pagado_en, importe, account_id, movement_id, crm_id, etapa, cegid_codigo, estado, porque)
  values (v_e, '2026-11-05 08:37:18+00', 1000, v_acc, v_abono, 'PR23M-1', 'enlace_pago', 1266, 'casado', 'Prueba R23m');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, origen_clave, parte)
  values (v_e, v_acc, 'tpv:2026-11-05T08:37:18Z|1000.00', '2026-11', 1266, 2, '0039', '1', 'Otros trámites', 826.45, 1000, 'mandada', 'Prueba', 'tpv:2026-11-05T08:37:18Z|1000.00', 'decision');
  -- El cliente de GoCardless, sin ficha, con su enlace propuesto; y sus dos cobros en Pendientes.
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, nombre, correo, party_id, casado_por, mandatos_vivos, suscripciones_activas)
  values (v_e, 'CU01K9K6J6H4XA', v_acc, 'PERSONA DE PRUEBA', 'prueba@ejemplo.test', null, null, 1, 1);
  insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado, candidatas, porque, quien_name, decidido_at, updated_at, antes)
  values (v_e, 'CU01K9K6J6H4XA', v_acc, null, 'persona', 'propuesto', '{}', 'Prueba R23m: pendiente de revisar.', 'Prueba', timestamptz '2026-11-25 07:54:05+00', timestamptz '2026-11-25 07:54:05+00', '{"enlace": null}');
  insert into public.conta_factura_pendiente (account_id, company_id, clave, tipo, mes, cliente, importe, motivo, dejado_por, dejado_at) values
    (v_acc, v_e, 'gc:PM01XYP11R4M1T7ANT4WW2CPFGXZ', 'sin_unir_cegid', '2026-11-01', 'Prueba', 84.70, 'Prueba R23m: quedó fuera de lo mandado.', 'Prueba', timestamptz '2026-11-27 22:59:00+00'),
    (v_acc, v_e, 'gc:PM01XYC330ZR0EDJR0J58B92GYAD', 'sin_unir_cegid', '2026-11-01', 'Prueba', 78.65, 'Prueba R23m: quedó fuera de lo mandado.', 'Prueba', timestamptz '2026-11-27 22:59:00+00');
end $$;

-- La huella de todo lo que toca la 2121, fila a fila.
create function pg_temp.huella() returns text language sql as $$
  select md5(concat_ws('#',
    (select string_agg(to_jsonb(c)::text, '|' order by c.party_id) from public.conta_cobro_cliente c where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(p)::text, '|' order by p.id) from public.conta_factura_pendiente p where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(d)::text, '|' order by d.clave) from public.conta_banco_decision d where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select count(*)::text from public.conta_banco_decision_parte d where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select count(*)::text from public.conta_banco_decision_linea d where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(x)::text, '|' order by x.id) from public.conta_factura_correccion x where x.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(a.code || '=' || a.name, '|' order by a.code) from public.company_account a where a.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select count(*)::text from public.journal_entry e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select to_jsonb(e)::text from public.conta_gc_enlace e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select to_jsonb(g)::text from public.conta_gc_cliente g where g.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select count(*)::text from public.conta_gestoria_decision g where g.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')))
$$;
insert into _r23m select 'huella0', pg_temp.huella();

-- 2 · La guarda: con la línea de 1.000,00 ya corregida, PARA sin tocar nada.
insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos, quien)
values ('f4e8032d-510a-4e57-914c-4b67732d8655', '58e574ec-012a-4483-9f5b-3501cc023ba4', '2026-11-01', 1266, '1', 'tpv:2026-11-05T08:37:18Z|1000.00', 'servicio', '{"mes": "2026-10"}', 'Prueba');
savepoint guarda;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261130T2121_r23m_cobros_qbo_noviembre.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
\if :guarda_fallo
\echo 'PRUEBA R23m · 2: la 2121 ha parado.'
\else
do $$ begin raise exception 'PRUEBA R23m · 2: con la línea ya corregida, la 2121 no ha parado.'; end $$;
\endif
delete from public.conta_factura_correccion where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and quien = 'Prueba';
do $$ begin
  if pg_temp.huella() <> (select v from _r23m where k = 'huella0') then raise exception 'PRUEBA R23m · 2: la guarda ha dejado algo escrito.'; end if;
  raise notice 'PRUEBA R23m · 2: con la línea ya corregida, la 2121 PARA sin tocar nada. OK';
end $$;

-- 3 · La 2121.
\i supabase/migrations/20261130T2121_r23m_cobros_qbo_noviembre.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; c jsonb; v_cta text; v_ent uuid;
begin
  if (select count(*) from public.conta_banco_decision where company_id = v_e and quien = 'QBO vía Julio (30/11, R23m)') <> 5 then raise exception 'PRUEBA R23m · 3: no hay 5 decisiones.'; end if;
  if (select count(*) from public.conta_banco_decision_linea where company_id = v_e) <> 13 then raise exception 'PRUEBA R23m · 3: no hay 13 líneas.'; end if;
  if (select count(*) from public.conta_banco_decision_parte where company_id = v_e) <> 2 then raise exception 'PRUEBA R23m · 3: no hay 2 partes.'; end if;
  if (select antes->'decision'->>'cliente' from public.conta_banco_decision where company_id = v_e and clave = 'mov:f813b716-33c5-482d-b48a-faca4487b379') <> '1024' then
    raise exception 'PRUEBA R23m · 3: no guarda la decisión del 28/11.'; end if;
  select datos into c from public.conta_factura_correccion where company_id = v_e and clave = 'tpv:2026-11-05T08:37:18Z|1000.00' and deshecho_at is null;
  if c->>'motivo' <> 'suplido_recibido' or c->>'cuenta' <> '55500002' or c->>'titular' <> 'Enosis Team Work SL' then raise exception 'PRUEBA R23m · 3: la corrección no es la del suplido (%).', c; end if;
  if (select name from public.company_account where company_id = v_e and code = '55500002') <> 'Suplidos Enosis Team Work SL' then raise exception 'PRUEBA R23m · 3: la 555 nueva no se llama así.'; end if;
  v_ent := (c->>'asiento_id')::uuid;
  if not exists (select 1 from public.journal_entry where id = v_ent and status = 'propuesto' and series = 4 and entry_date = '2026-11-06') then raise exception 'PRUEBA R23m · 3: el asiento no es una propuesta de la serie 4 del 06/11.'; end if;
  if (select string_agg(a.code || ':' || l.debit || ':' || l.credit, ' ' order by l.position) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = v_ent)
     <> '57200000:1000.00:0.00 55500002:0.00:1000.00' then raise exception 'PRUEBA R23m · 3: el asiento no es 572 → 555 por 1.000,00.'; end if;
  if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = '7ea5b89a-924c-4c3a-9426-99a4e606f278' and gc_cliente_id = 'CU01K9K6J6H4XA')
     or not exists (select 1 from public.conta_gc_cliente where company_id = v_e and gc_id = 'CU01K9K6J6H4XA' and party_id = '7ea5b89a-924c-4c3a-9426-99a4e606f278' and casado_por = 'persona') then
    raise exception 'PRUEBA R23m · 3: la 725 no tiene su GoCardless.'; end if;
  if (select count(*) from public.conta_factura_pendiente where company_id = v_e and resuelto_por = 'QBO vía Julio (30/11, R23m)') <> 7 then raise exception 'PRUEBA R23m · 3: no salen 7 de Pendientes.'; end if;
  if current_setting('request.jwt.claims', true) not in ('', '{}') and current_setting('request.jwt.claims', true) is not null then raise exception 'PRUEBA R23m · 3: la 2121 ha dejado los «claims» puestos.'; end if;
  raise notice 'PRUEBA R23m · 3: 5 decisiones, 13 líneas, 2 partes, la 55500002 nueva con su asiento propuesto 572 → 555, la 725 con su GoCardless y 7 fuera de Pendientes. OK';
end $$;
insert into _r23m select 'huella3', pg_temp.huella();

-- 4 · La relación, como a1.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:f4e8032d-510a-4e57-914c-4b67732d8655', true);
do $$
declare r jsonb := pg_temp.rel(); c jsonb;
begin
  if (r->>'cobrado_cent')::bigint <> 359501 or (r->>'con_factura_existente_cent')::bigint <> 45161 or (r->>'suplido_recibido_cent')::bigint <> 100000
     or (r->>'pendiente_cent')::bigint <> 214340 or (r->>'con_factura_nueva_cent')::bigint <> 0 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA R23m · 4: la relación no es como se espera (%).', r->>'frase'; end if;
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'clave' = 'tpv:2026-11-05T08:37:18Z|1000.00';
  if c->>'donde' <> 'suplido_recibido' or c->'partes'->0->>'cuenta' <> '55500002' then raise exception 'PRUEBA R23m · 4: el de 1.000,00 no sale como suplido recibido (%).', c; end if;
  if (select string_agg((x->>'factura') || '=' || (x->>'pagado_mes_cent') || '/' || (x->>'queda_cent'), ' ' order by x->>'factura') from jsonb_array_elements(r->'pagos_a_cuenta') x)
     <> '2026/1/2275=10000/2100 2026/1/2515=35161/100000' then raise exception 'PRUEBA R23m · 4: los pagos a cuenta no son los esperados (%).', r->'pagos_a_cuenta'; end if;
  raise notice 'PRUEBA R23m · 4: %; el suplido a la 55500002; pagos a cuenta: la 1/2275 (le quedan 21,00) y la 1/2515. OK', r->>'frase';
end $$;
reset role;
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, mandada_por, origen_clave, parte)
select '58e574ec-012a-4483-9f5b-3501cc023ba4', 'f4e8032d-510a-4e57-914c-4b67732d8655', x.k, '2026-11', 968, x.c, '1', 'Prueba', x.b, x.t, 'mandando', 'Prueba R23m', 'mov:f813b716-33c5-482d-b48a-faca4487b379', 'decision'
  from (values ('mov:f813b716-33c5-482d-b48a-faca4487b379', '0039', 400, 484), ('mov:f813b716-33c5-482d-b48a-faca4487b379:l2', '00001', 200, 242),
               ('mov:f813b716-33c5-482d-b48a-faca4487b379:l3', '0018', 1.65, 2), ('mov:f813b716-33c5-482d-b48a-faca4487b379:l4', '0018', 1.65, 2)) x(k, c, b, t);
set local role authenticated;
do $$
declare r jsonb := pg_temp.rel();
begin
  if (r->>'con_factura_nueva_cent')::bigint <> 73000 or (r->>'pendiente_cent')::bigint <> 141340 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA R23m · 4: con las líneas del de 730,00 mandadas no es como se espera (%).', r->>'frase'; end if;
  raise notice 'PRUEBA R23m · 4: con las 4 líneas («:l2»…«:l4») mandadas, %. OK', r->>'frase';
end $$;
reset role;
delete from public.conta_cegid_incidencia where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mandada_por = 'Prueba R23m';

-- 5 · «Es un suplido recibido» como a1.
savepoint como_usuario;
set local role authenticated;
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; f jsonb; ok boolean := false; r jsonb; v_ent uuid;
begin
  f := public.conta_banco_suplido_recibido(v_e, 'mov:00000000-0000-4000-8000-00000000f501', 'enosis team work, s.l.', null);
  if f->>'cuenta' <> '55500002' then raise exception 'PRUEBA R23m · 5: no va a la 555 del nombre (%).', f; end if;
  v_ent := (f->>'asiento_id')::uuid;
  if not exists (select 1 from public.journal_entry where id = v_ent and status = 'propuesto') then raise exception 'PRUEBA R23m · 5: sin asiento propuesto.'; end if;
  if exists (select 1 from public.conta_factura_pendiente where company_id = v_e and clave = 'mov:00000000-0000-4000-8000-00000000f501' and resuelto_at is null) then raise exception 'PRUEBA R23m · 5: no sale de Pendientes.'; end if;
  r := pg_temp.rel();
  if (r->>'suplido_recibido_cent')::bigint <> 150000 or not (r->>'cuadra')::boolean then raise exception 'PRUEBA R23m · 5: la relación no lo cuenta (%).', r->>'frase'; end if;
  begin
    perform public.conta_banco_suplido_recibido(v_e, 'tpv:2026-11-05T08:37:18Z|1000.00', 'Otra', null);
  exception when others then ok := sqlerrm like '%Revisar las facturas%'; end;
  if not ok then raise exception 'PRUEBA R23m · 5: un cobro ya en una línea no para diciendo dónde se marca.'; end if;
  perform public.conta_banco_suplido_recibido_deshacer(v_e, 'mov:00000000-0000-4000-8000-00000000f501');
  if exists (select 1 from public.journal_entry where id = v_ent) then raise exception 'PRUEBA R23m · 5: deshacerlo no quita el asiento.'; end if;
  v_ent := (select (datos->>'asiento_id')::uuid from public.conta_factura_correccion where company_id = v_e and clave = 'tpv:2026-11-05T08:37:18Z|1000.00' and deshecho_at is null);
  perform public.conta_factura_correccion_deshacer(v_e, '2026-11-01', '1', 1266, 'tpv:2026-11-05T08:37:18Z|1000.00', 'no_se_factura');
  if exists (select 1 from public.journal_entry where id = v_ent) then raise exception 'PRUEBA R23m · 5: «No se factura» deshecho no se lleva su asiento.'; end if;
  f := public.conta_factura_correccion_guardar(v_e, '2026-11-01', '1', 1266, 'tpv:2026-11-05T08:37:18Z|1000.00', 'no_se_factura', '{"motivo": "suplido_recibido", "titular": "Enosis Team Work SL"}');
  if (select datos->>'cuenta' from public.conta_factura_correccion where id = (f->>'id')::uuid) <> '55500002' then raise exception 'PRUEBA R23m · 5: «No se factura › suplido recibido» no va a la 555 del nombre.'; end if;
  raise notice 'PRUEBA R23m · 5: como a1, a la 555 del nombre con su asiento propuesto y fuera de Pendientes; un cobro en una línea PARA; deshacer quita el asiento (los dos caminos). OK';
end $$;
reset role;
rollback to savepoint como_usuario;
select set_config('request.jwt.claims', '', true);
select set_config('folvy.cuenta_activa', '', true);

-- 6 · Otra vez: PARA sin tocar nada.
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261130T2121_r23m_cobros_qbo_noviembre.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'PRUEBA R23m · 6: la 2121 ha parado.'
\else
do $$ begin raise exception 'PRUEBA R23m · 6: la 2121 se ha aplicado dos veces.'; end $$;
\endif
do $$ begin
  if pg_temp.huella() <> (select v from _r23m where k = 'huella3') then raise exception 'PRUEBA R23m · 6: la segunda vez ha cambiado algo.'; end if;
  raise notice 'PRUEBA R23m · 6: otra vez, PARA sin tocar nada. OK';
end $$;

-- 7 · Las vueltas atrás.
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, mandada_por, origen_clave, parte)
values ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'f4e8032d-510a-4e57-914c-4b67732d8655', 'mov:18cc8780-5a26-4d97-af0b-894098c74d70', '2026-11', 194, '00001', '1', 'Prueba', 70, 84.70, 'mandando', 'Prueba R23m',
        'mov:18cc8780-5a26-4d97-af0b-894098c74d70', 'decision');
savepoint con_mandado;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261130T2121_r23m_cobros_qbo_noviembre.down.sql
\set mandado_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint con_mandado;
\if :mandado_fallo
\echo 'PRUEBA R23m · 7: con un cobro mandado, la vuelta atrás ha parado.'
\else
do $$ begin raise exception 'PRUEBA R23m · 7: con un cobro mandado, la vuelta atrás no ha parado.'; end $$;
\endif
delete from public.conta_cegid_incidencia where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mandada_por = 'Prueba R23m';
\i supabase/vuelta-atras/20261130T2121_r23m_cobros_qbo_noviembre.down.sql
do $$ begin
  if pg_temp.huella() <> (select v from _r23m where k = 'huella0') then raise exception 'PRUEBA R23m · 7: la vuelta atrás de la 2121 no lo deja exactamente como en el paso 0.'; end if;
  raise notice 'PRUEBA R23m · 7: la vuelta atrás de la 2121 lo deja EXACTAMENTE como estaba, fila a fila. OK';
end $$;
insert into public.conta_banco_decision_linea (company_id, clave, n, concepto, texto, cent, account_id, quien)
values ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'mov:f813b716-33c5-482d-b48a-faca4487b379', 1, '0039', 'Prueba', 73000, 'f4e8032d-510a-4e57-914c-4b67732d8655', 'Prueba');
savepoint con_lineas;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261130T2120_r23m_suplido_recibido_y_lineas.down.sql
\set lineas_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint con_lineas;
\if :lineas_fallo
\echo 'PRUEBA R23m · 7: con líneas, la vuelta atrás de la 2120 ha parado.'
\else
do $$ begin raise exception 'PRUEBA R23m · 7: con líneas, la vuelta atrás de la 2120 no ha parado.'; end $$;
\endif
delete from public.conta_banco_decision_linea where quien = 'Prueba';
\i supabase/vuelta-atras/20261130T2120_r23m_suplido_recibido_y_lineas.down.sql
do $$ begin
  if to_regclass('public.conta_banco_decision_linea') is not null or to_regprocedure('public.conta_banco_suplido_recibido(uuid,text,text,uuid)') is not null
     or exists (select 1 from information_schema.columns where table_name = 'conta_banco_decision' and column_name in ('cuenta_id', 'titular', 'asiento_id')) then
    raise exception 'PRUEBA R23m · 7: la vuelta atrás de la 2120 no lo ha quitado todo.'; end if;
  if (select prosrc from pg_proc where oid = 'public.conta_qbo_relacion_del_mes(uuid,date)'::regprocedure) like '%suplido_recibido%' then
    raise exception 'PRUEBA R23m · 7: la relación no es la de antes.'; end if;
  raise notice 'PRUEBA R23m · 7: la vuelta atrás de la 2120 para con líneas y, sin nada, deja las funciones de antes y quita lo nuevo. OK';
end $$;

rollback;

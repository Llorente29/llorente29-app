-- supabase/staging/sql/20261201_r23x_decisiones_noviembre_prueba.sql
--
-- SOLO STAGING. Prueba de la 1635 del R23x (las dos decisiones de noviembre de QBO que pasan de «paga una factura» a «se
-- factura en noviembre») y de su vuelta atrás exacta. Todo en una transacción con ROLLBACK: staging no cambia. Como la 1635
-- solo actúa en la empresa de QBO, crea dentro de la transacción su cuenta y una empresa con esos ids, con todo INVENTADO
-- (T11) salvo los ids de los dos cobros y lo que la 1635 guarda (decisiones, partes, facturas, importes):
--   1. La 1635 (opción B de Julio, 02/12): el de 100,00 € → sin decisión (ni su parte) y abierto en Pendientes
--      «paga_factura_antes», sin cliente; el del 13/11 (54) → facturar con las TRES líneas que tenía el del 16/11 (121,00 +
--      193,60 + 24,20), sin crear ninguna, y sus tres incidencias mandadas pasan al 13/11 (origen_clave, gc_cobro_id
--      «…», «…:l2», «…:l3» y movement_id); el del 16/11 → sin decisión y abierto en Pendientes «no_se_sabe_quien»; el de
--      18,22 € del 11/11 → facturar 0017 al 723; el de 60,00 € del 10/11 → facturar 0035 al 1008; cada una con la de antes
--      ENTERA en «antes» o en conta_respaldo_r23x.
--   2. La vuelta atrás deja decisiones, partes, líneas, incidencias y Pendientes exactamente como estaban (la huella).
-- sin usuario: la 1635 es una migración de datos que corre como el dueño de la base (no la llama ninguna pantalla).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA R23x · 1635: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then
    raise exception 'PRUEBA R23x · 1635: esta base tiene la empresa de QBO. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _r23x_huella (antes text) on commit drop;
create function pg_temp.huella() returns text language sql as $$
  select md5(coalesce((select string_agg(d.clave || '=' || d.decision || '/' || coalesce(d.concepto, '-') || '/' || coalesce(d.cliente::text, '-') || '/' || coalesce(d.factura, '-')
                                          || '/' || coalesce(d.quien, '-') || '/' || d.at::text || '/' || coalesce(d.antes::text, '-'), '|' order by d.clave)
                        from public.conta_banco_decision d where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'), '')
          || '#' || coalesce((select string_agg(p.clave || '=' || p.factura || ':' || p.cent || '/' || coalesce(p.quien, '-') || '/' || p.at::text, '|' order by p.clave, p.factura)
                        from public.conta_banco_decision_parte p where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'), '')
          || '#' || coalesce((select string_agg(l.clave || '#' || l.n || '=' || l.concepto || ':' || l.cent || '/' || coalesce(l.texto, '-') || '/' || coalesce(l.quien, '-') || '/' || l.at::text, '|' order by l.clave, l.n)
                        from public.conta_banco_decision_linea l where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'), '')
          || '#' || coalesce((select string_agg(i.id::text || '=' || coalesce(i.origen_clave, '-') || '/' || i.gc_cobro_id || '/' || coalesce(i.movement_id::text, '-') || '/' || i.estado, '|' order by i.id)
                        from public.conta_cegid_incidencia i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'), '')
          || '#' || coalesce((select string_agg(p.id::text || '=' || p.clave || '/' || p.tipo, '|' order by p.id)
                        from public.conta_factura_pendiente p where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and p.deshecho_at is null and p.resuelto_at is null), ''))
$$;

do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_p uuid; v_ta uuid; v_st uuid; v_k int;
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Prueba R23x 1635', 'prueba-r23x-1635');
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (e, v_acc, 'Prueba R23x 1635, S.L.', 'Prueba R23x 1635', 'B00001635');
  foreach v_k in array array[645, 54, 723, 1008] loop
    insert into public.party (account_id, name) values (v_acc, 'Cliente R23x ' || v_k) returning id into v_p;
    -- Como en QBO el 01/12: el 645 no tiene ficha con su código.
    if v_k <> 645 then insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (e, v_p, v_acc, v_k); end if;
    insert into public.conta_cegid_cliente (company_id, account_id, codigo) values (e, v_acc, v_k);
  end loop;
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, fecha_cegid, total) values
    (e, v_acc, 2026, '1', 2275, 645, 20260904, 121.00), (e, v_acc, 2026, '1', 2534, 54, 20261014, 314.60), (e, v_acc, 2026, '3', 123, 54, 20261014, 24.20),
    (e, v_acc, 2026, '1', 994, 700, 20260426, 18.22), (e, v_acc, 2026, '1', 2524, 1008, 20261007, 60.00);
  insert into public.treasury_account (account_id, company_id, kind, name) values (v_acc, e, 'cash', 'Caja (prueba R23x)') returning id into v_ta;
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (v_acc, e, v_ta, 'fichero', 'csv', '2026-11-01', '2026-11-30', 2, 2, 0, 'sin_saldo', 'Prueba R23x') returning id into v_st;
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint) values
    ('b346eefb-b9ed-436c-a235-4b9d28bc7792', v_acc, e, v_ta, v_st, '2026-11-11', '2026-11-11', 18.22, 'pr23x-723', 'pr23x-723'),
    ('e99b91f6-a5cf-4e6f-8e8e-b0242187eaa9', v_acc, e, v_ta, v_st, '2026-11-10', '2026-11-10', 60.00, 'pr23x-1008', 'pr23x-1008');
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor) values
    ('b346eefb-b9ed-436c-a235-4b9d28bc7792', v_acc, e, '2026-11-11', 18.22, 'traspaso', 'sin_cliente', 'Prueba R23x', '2026-11-01', 'prueba'),
    ('e99b91f6-a5cf-4e6f-8e8e-b0242187eaa9', v_acc, e, '2026-11-10', 60.00, 'transferencia', 'sin_cliente', 'Prueba R23x', '2026-11-01', 'prueba');
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, cliente, factura, quien, at) values
    (e, v_acc, 'mov:b346eefb-b9ed-436c-a235-4b9d28bc7792', 'paga_factura', 700, '1/994', 'QBO vía Julio (27/11)', '2026-11-27 12:39:55.353651+00'),
    (e, v_acc, 'mov:e99b91f6-a5cf-4e6f-8e8e-b0242187eaa9', 'paga_factura', 1008, '1/2524', 'QBO vía Julio (27/11)', '2026-11-27 12:39:55.353651+00');
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint) values
    ('20e6a7d0-c2ab-43ed-adb1-89ce04c5948f', v_acc, e, v_ta, v_st, '2026-11-01', '2026-11-01', 100.00, 'pr23x-645', 'pr23x-645'),
    ('d026732c-0bdf-49ed-a3ab-9b8ccef46931', v_acc, e, v_ta, v_st, '2026-11-13', '2026-11-13', 338.80, 'pr23x-54', 'pr23x-54');
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor) values
    ('20e6a7d0-c2ab-43ed-adb1-89ce04c5948f', v_acc, e, '2026-11-01', 100.00, 'transferencia', 'por_confirmar', 'Prueba R23x', '2026-11-01', 'prueba'),
    ('d026732c-0bdf-49ed-a3ab-9b8ccef46931', v_acc, e, '2026-11-13', 338.80, 'traspaso', 'sin_cliente', 'Prueba R23x', '2026-11-01', 'prueba');
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, cliente, factura, quien, at, antes) values
    (e, v_acc, 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f', 'paga_factura', 645, '1/2275', 'QBO vía Julio (30/11, R23m)', '2026-11-30 13:36:15.220585+00', '{"tanda": "20261130T2121_r23m_cobros_qbo_noviembre"}'),
    (e, v_acc, 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', 'paga_factura', 54, '1/2534', 'QBO vía Julio (30/11, R23l)', '2026-11-30 12:10:01.941321+00', '{"tanda": "20261130T2111_r23l_cobros_qbo_noviembre"}');
  insert into public.conta_banco_decision_parte (company_id, clave, factura, cent, account_id, quien, at) values
    (e, 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f', '1/2275', 10000, v_acc, 'QBO vía Julio (30/11, R23m)', '2026-11-30 13:36:15.220585+00'),
    (e, 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', '1/2534', 31460, v_acc, 'QBO vía Julio (30/11, R23l)', '2026-11-30 12:10:01.941321+00'),
    (e, 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', '3/123', 2420, v_acc, 'QBO vía Julio (30/11, R23l)', '2026-11-30 12:10:01.941321+00');
  -- El cobro del 16/11 (otros 338,80 €): facturar al 54 con tres líneas, las tres mandadas el 30/11 (incidencias 2, 3 y 4).
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint) values
    ('1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', v_acc, e, v_ta, v_st, '2026-11-16', '2026-11-16', 338.80, 'pr23x-16', 'pr23x-16');
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor) values
    ('1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', v_acc, e, '2026-11-16', 338.80, 'traspaso', 'sin_cliente', 'Prueba R23x', '2026-11-01', 'prueba');
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, quien, at) values
    (e, v_acc, 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 'facturar', '00001', 54, 'QBO vía Julio (30/11, R23m)', '2026-11-30 13:36:15.220585+00');
  insert into public.conta_banco_decision_linea (company_id, clave, n, concepto, texto, cent, account_id, quien, at) values
    (e, 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 1, '00001', 'Gestoría mensual · recibo devuelto el 04/11/2026', 12100, v_acc, 'QBO vía Julio (30/11, R23m)', '2026-11-30 13:36:15.220585+00'),
    (e, 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 2, '0008', 'Tarifa única hasta 10 empleados · recibo devuelto el 04/11/2026', 19360, v_acc, 'QBO vía Julio (30/11, R23m)', '2026-11-30 13:36:15.220585+00'),
    (e, 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 3, '0016', 'Contasimple · recibo devuelto el 04/11/2026', 2420, v_acc, 'QBO vía Julio (30/11, R23m)', '2026-11-30 13:36:15.220585+00');
  alter table public.conta_cegid_incidencia disable trigger user;
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_at, mandada_por, origen_clave, parte, movement_id) values
    (e, v_acc, 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', '2026-11', 54, 2, '00001', '1', 'Gestoría mensual · recibo devuelto el 04/11/2026', 100, 121, 'mandada', now(), 'prueba-r23x@example.invalid', 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 'decision', '1d892b74-cfa9-4fea-b8f1-6174d9c6c99b'),
    (e, v_acc, 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b:l2', '2026-11', 54, 3, '0008', '1', 'Tarifa única hasta 10 empleados · recibo devuelto el 04/11/2026', 160, 193.6, 'mandada', now(), 'prueba-r23x@example.invalid', 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 'decision', '1d892b74-cfa9-4fea-b8f1-6174d9c6c99b'),
    (e, v_acc, 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b:l3', '2026-11', 54, 4, '0016', '3', 'Contasimple · recibo devuelto el 04/11/2026', 20, 24.2, 'mandada', now(), 'prueba-r23x@example.invalid', 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 'decision', '1d892b74-cfa9-4fea-b8f1-6174d9c6c99b');
  alter table public.conta_cegid_incidencia enable trigger user;
  -- Pendientes ya resueltos el 30/11 (como en QBO): no estorban a los que abre la 1635.
  insert into public.conta_factura_pendiente (account_id, company_id, clave, tipo, mes, importe, motivo, dejado_por, resuelto_por, resuelto_at, resuelto_mes) values
    (v_acc, e, 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 'paga_factura_antes', '2026-11-01', 338.80, 'Prueba R23x', 'Prueba', 'Prueba', now(), '2026-11-01'),
    (v_acc, e, 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f', 'paga_sin_recibo', '2026-11-01', 100.00, 'Prueba R23x', 'Prueba', 'Prueba', now(), '2026-11-01');
  insert into _r23x_huella values (pg_temp.huella());
end $$;

-- 1 · La 1635 -----------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261201T1635_r23x_decisiones_noviembre.sql
do $$
declare e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; d record; l text;
begin
  -- 100,00 €: sin decisión ni parte; abierto en Pendientes, sin cliente.
  if exists (select 1 from public.conta_banco_decision where company_id = e and clave = 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f')
     or exists (select 1 from public.conta_banco_decision_parte where company_id = e and clave = 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f')
     or not exists (select 1 from public.conta_factura_pendiente where company_id = e and clave = 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f' and tipo = 'paga_factura_antes'
                      and importe = 100 and cliente is null and mes = '2026-11-01' and deshecho_at is null and resuelto_at is null) then
    raise exception 'PRUEBA R23x · 1: el de 100,00 € no queda sin decisión y abierto en Pendientes.';
  end if;
  -- 13/11: facturar al 54, sin partes, con las tres líneas del 16/11 (las mismas filas, sin crear) y sus tres incidencias.
  select * into d from public.conta_banco_decision where company_id = e and clave = 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931';
  select string_agg(x.n || ':' || x.concepto || ':' || x.cent || ':' || x.quien, ' ' order by x.n) into l from public.conta_banco_decision_linea x where x.company_id = e and x.clave = d.clave;
  if d.decision <> 'facturar' or d.concepto <> '00001' or d.cliente <> 54
     or l <> '1:00001:12100:QBO vía Julio (30/11, R23m) 2:0008:19360:QBO vía Julio (30/11, R23m) 3:0016:2420:QBO vía Julio (30/11, R23m)'
     or (select count(*) from public.conta_banco_decision_linea where company_id = e) <> 3
     or exists (select 1 from public.conta_banco_decision_parte where company_id = e and clave = d.clave)
     or jsonb_array_length(d.antes->'partes') <> 2 or d.antes->'decision'->>'quien' <> 'QBO vía Julio (30/11, R23l)' then
    raise exception 'PRUEBA R23x · 1: la decisión del 54 no es la esperada (% · %).', to_jsonb(d), l;
  end if;
  select string_agg(i.incidencia || '=' || i.gc_cobro_id || '/' || i.origen_clave || '/' || i.movement_id, ' ' order by i.incidencia) into l
    from public.conta_cegid_incidencia i where i.company_id = e and i.estado = 'mandada';
  if l <> '2=mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931/mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931/d026732c-0bdf-49ed-a3ab-9b8ccef46931'
        || ' 3=mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931:l2/mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931/d026732c-0bdf-49ed-a3ab-9b8ccef46931'
        || ' 4=mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931:l3/mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931/d026732c-0bdf-49ed-a3ab-9b8ccef46931' then
    raise exception 'PRUEBA R23x · 1: las incidencias 2, 3 y 4 no pasan al cobro del 13/11 (%).', l;
  end if;
  -- 16/11: sin decisión; abierto en Pendientes como «no se sabe de quién es».
  if exists (select 1 from public.conta_banco_decision where company_id = e and clave = 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b')
     or not exists (select 1 from public.conta_factura_pendiente where company_id = e and clave = 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b' and tipo = 'no_se_sabe_quien'
                      and importe = 338.80 and cliente is null and deshecho_at is null and resuelto_at is null
                      and motivo = 'Concepto del banco: cuentas anuales de otra sociedad; falta NIF, dirección y cuánto es suplido') then
    raise exception 'PRUEBA R23x · 1: el cobro del 16/11 no queda sin decisión y abierto en Pendientes.';
  end if;
  select * into d from public.conta_banco_decision where company_id = e and clave = 'mov:b346eefb-b9ed-436c-a235-4b9d28bc7792';
  if d.decision <> 'facturar' or d.concepto <> '0017' or d.cliente <> 723 or d.factura is not null or d.texto <> 'Diferencia de honorarios de su declaración de la renta'
     or d.quien <> 'Julio Gª Colón, respuesta de QBO del 27/11 y revisión del 01/12' or d.antes->'decision'->>'cliente' <> '700' or d.antes->'decision'->>'factura' <> '1/994'
     or exists (select 1 from public.conta_banco_decision_parte where company_id = e and clave = d.clave) then
    raise exception 'PRUEBA R23x · 1: la decisión de los 18,22 € no es la esperada (%).', to_jsonb(d);
  end if;
  select * into d from public.conta_banco_decision where company_id = e and clave = 'mov:e99b91f6-a5cf-4e6f-8e8e-b0242187eaa9';
  if d.decision <> 'facturar' or d.concepto <> '0035' or d.cliente <> 1008 or d.factura is not null or d.antes->'decision'->>'factura' <> '1/2524' then
    raise exception 'PRUEBA R23x · 1: la decisión de los 60,00 € no es la esperada (%).', to_jsonb(d);
  end if;
  raise notice 'PRUEBA R23x · 1: 18,22 € → facturar 0017 al 723 (antes, la 1/994 del 700).';
  raise notice 'PRUEBA R23x · 1: 13/11 → facturar al 54 con las 3 líneas y las 3 incidencias del 16/11 (una vez 338,80 €); 16/11 y 100,00 € → Pendientes.';
end $$;

-- 2 · La vuelta atrás, exacta -------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261201T1635_r23x_decisiones_noviembre.down.sql
do $$ begin
  if pg_temp.huella() <> (select antes from _r23x_huella) then raise exception 'PRUEBA R23x · 2: la vuelta atrás no deja decisiones, partes, líneas, incidencias y Pendientes como estaban.'; end if;
  if to_regclass('public.conta_respaldo_r23x') is not null then raise exception 'PRUEBA R23x · 2: la vuelta atrás no quita conta_respaldo_r23x.'; end if;
  raise notice 'PRUEBA R23x · 2: la vuelta atrás deja decisiones y partes exactamente como estaban (huella %).', pg_temp.huella();
end $$;

rollback;

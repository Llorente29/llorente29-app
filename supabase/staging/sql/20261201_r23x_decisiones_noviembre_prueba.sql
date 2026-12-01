-- supabase/staging/sql/20261201_r23x_decisiones_noviembre_prueba.sql
--
-- SOLO STAGING. Prueba de la 1635 del R23x (las dos decisiones de noviembre de QBO que pasan de «paga una factura» a «se
-- factura en noviembre») y de su vuelta atrás exacta. Todo en una transacción con ROLLBACK: staging no cambia. Como la 1635
-- solo actúa en la empresa de QBO, crea dentro de la transacción su cuenta y una empresa con esos ids, con todo INVENTADO
-- (T11) salvo los ids de los dos cobros y lo que la 1635 guarda (decisiones, partes, facturas, importes):
--   1. La 1635: 645 → facturar 00016, sin partes; 54 → facturar entero en tres líneas (121,00 + 193,60 + 24,20 de Contasimple),
--      sin partes; el de 18,22 € del 11/11 → facturar 0017 al 723 (no paga la 1/994 del 700); el de 60,00 € del 10/11 →
--      facturar 0035 al 1008 (no paga la 1/2524);
--      cada una con la de antes ENTERA y sus partes en «antes», con quién y por qué.
--   2. La vuelta atrás deja decisiones y partes exactamente como estaban (la huella de sus filas).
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
          || '#' || coalesce((select count(*)::text from public.conta_banco_decision_linea l where l.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'), ''))
$$;

do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_p uuid; v_ta uuid; v_st uuid; n int;
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Prueba R23x 1635', 'prueba-r23x-1635');
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (e, v_acc, 'Prueba R23x 1635, S.L.', 'Prueba R23x 1635', 'B00001635');
  foreach n in array array[645, 54, 723, 1008] loop
    insert into public.party (account_id, name) values (v_acc, 'Cliente R23x ' || n) returning id into v_p;
    -- Como en QBO el 01/12: el 645 no tiene ficha con su código.
    if n <> 645 then insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (e, v_p, v_acc, n); end if;
    insert into public.conta_cegid_cliente (company_id, account_id, codigo) values (e, v_acc, n);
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
  insert into _r23x_huella values (pg_temp.huella());
end $$;

-- 1 · La 1635 -----------------------------------------------------------------------------------------------------------------
\i supabase/migrations/20261201T1635_r23x_decisiones_noviembre.sql
do $$
declare e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; d record; l text;
begin
  select * into d from public.conta_banco_decision where company_id = e and clave = 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f';
  if d.decision <> 'facturar' or d.concepto <> '00016' or d.cliente <> 645 or d.factura is not null or d.quien <> 'Julio Gª Colón, revisión de QBO del 01/12'
     or d.antes->'decision'->>'factura' <> '1/2275' or d.antes->'partes'->0->>'cent' <> '10000' or d.antes->>'porque' not like 'Regla de QBO del 01/12%'
     or exists (select 1 from public.conta_banco_decision_parte where company_id = e and clave = d.clave) then
    raise exception 'PRUEBA R23x · 1: la decisión del 645 no es la esperada (%).', to_jsonb(d);
  end if;
  select * into d from public.conta_banco_decision where company_id = e and clave = 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931';
  select string_agg(x.n || ':' || x.concepto || ':' || x.cent, ' ' order by x.n) into l from public.conta_banco_decision_linea x where x.company_id = e and x.clave = d.clave;
  if d.decision <> 'facturar' or d.concepto <> '00001' or d.cliente <> 54 or l <> '1:00001:12100 2:0008:19360 3:0016:2420'
     or exists (select 1 from public.conta_banco_decision_parte where company_id = e and clave = d.clave)
     or jsonb_array_length(d.antes->'partes') <> 2 or d.antes->'decision'->>'quien' <> 'QBO vía Julio (30/11, R23l)' then
    raise exception 'PRUEBA R23x · 1: la decisión del 54 no es la esperada (% · %).', to_jsonb(d), l;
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
  raise notice 'PRUEBA R23x · 1: 645 → facturar 00016 sin partes; 54 → facturar entero (%); las de antes, enteras en «antes».', l;
end $$;

-- 2 · La vuelta atrás, exacta -------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261201T1635_r23x_decisiones_noviembre.down.sql
do $$ begin
  if pg_temp.huella() <> (select antes from _r23x_huella) then raise exception 'PRUEBA R23x · 2: la vuelta atrás no deja decisiones y partes como estaban.'; end if;
  raise notice 'PRUEBA R23x · 2: la vuelta atrás deja decisiones y partes exactamente como estaban (huella %).', pg_temp.huella();
end $$;

rollback;

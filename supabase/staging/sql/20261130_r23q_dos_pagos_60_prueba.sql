-- supabase/staging/sql/20261130_r23q_dos_pagos_60_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261130T2330 (R23q · los dos pagos con tarjeta de 60,00 € del 03/11), con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. La 2330 solo actúa en la empresa de QBO; aquí, DENTRO de la transacción, se
-- crean la cuenta y la empresa con esos ids y, en ellas, el abono del TPV, los dos pagos con tarjeta (etapa «factura_final»,
-- «por confirmar», sin ficha), las facturas de Cegid de 60,00 € (1/2537, 1/2737 y 1/2738) y sus clientes, INVENTADOS (T11:
-- nombres de prueba), con las claves, los códigos y los números que nombra la 2330, como estaban en producción el 30/11. Con
-- a1 de administrador de esa cuenta (solo aquí), para leer la relación como un usuario («set local role authenticated»).
--
--   1. Sin la empresa de QBO, la 2330 no hace nada.
--   2. Antes (como a1): los dos pagos van a «factura que ya existe» sin número («falta saber cuál es»); cuadra.
--   3. La guarda: con la 1/2738 de otro cliente, PARA sin tocar nada.
--   4. La 2330: 2 decisiones «paga_factura» (1/2737 · 872 y 1/2738 · 1259); los pagos con tarjeta, igual.
--   5. Después (como a1): cada pago, en su factura con su cliente; ninguno sin número ni «falta saber cuál es»; lo cobrado,
--      lo existente y lo pendiente, igual; diferencia 0 y cuadra. La 1/2537 ya no se propone a estos dos.
--   6. Otra vez: PARA (ya hay decisión) sin tocar nada.
--   7. La vuelta atrás: con un pago mandado, PARA; sin él, todo EXACTAMENTE como en el paso 0, fila a fila.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA R23q: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _r23q (k text primary key, v text) on commit drop;
grant all on _r23q to authenticated;
create function pg_temp.rel() returns jsonb language sql as $$
  select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01')
$$;
grant execute on function pg_temp.rel() to authenticated;
create function pg_temp.foto() returns table (t text, k text, v text) language sql as $$
  select 'dec', clave, to_jsonb(d)::text from public.conta_banco_decision d where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'parte', clave || '=' || factura, to_jsonb(p)::text from public.conta_banco_decision_parte p where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'tpv', public._conta_qbo_clave_tpv(pagado_en, importe), to_jsonb(x)::text from public.conta_banco_cobro_tarjeta x where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'fac', serie || '/' || codigo, to_jsonb(f)::text from public.conta_cegid_factura f where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'cc', party_id::text, to_jsonb(c)::text from public.conta_cobro_cliente c where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'inc', id::text, to_jsonb(i)::text from public.conta_cegid_incidencia i where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'pend', id::text, to_jsonb(p)::text from public.conta_factura_pendiente p where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
$$;

-- 1 · Sin la empresa de QBO, nada.
create temp table _cuenta1 on commit drop as select (select count(*) from public.conta_banco_decision) d;
\i supabase/migrations/20261130T2330_r23q_dos_pagos_tarjeta_60.sql
do $$ begin
  if (select d from _cuenta1) <> (select count(*) from public.conta_banco_decision) then
    raise exception 'PRUEBA R23q · 1: la 2330 ha escrito algo sin la empresa de QBO.'; end if;
  raise notice 'PRUEBA R23q · 1: sin la empresa de QBO, la 2330 no hace nada. OK';
end $$;

-- 0 · Como en producción el 30/11, con datos inventados.
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_ta uuid; v_st uuid; v_ab uuid; v_p uuid;
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba R23q', 'prueba-r23q-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (v_e, v_acc, 'Empresa de prueba R23q', 'B00000233');
  insert into public.user_profiles (user_id, account_id, role, active) values ('c01a0000-0000-4000-8000-0000000000a1', v_acc, 'admin', true);
  insert into public.treasury_account (account_id, company_id, kind, name) values (v_acc, v_e, 'cash', 'Banco (prueba R23q)') returning id into v_ta;
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (v_acc, v_e, v_ta, 'fichero', 'csv', '2026-11-01', '2026-11-30', 1, 1, 0, 'sin_saldo', 'Prueba R23q') returning id into v_st;
  -- El abono del TPV del 04/11 (los dos pagos, juntos, como en producción).
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
  values (v_acc, v_e, v_ta, v_st, '2026-11-04', '2026-11-04', 120.00, 'pr23q-abono', 'pr23q-abono') returning id into v_ab;
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id)
  values (v_ab, v_acc, v_e, '2026-11-04', 120.00, 'tarjeta', 'tarjeta', 'Prueba R23q: el abono del TPV', '2026-11-01', 'prueba', null);
  insert into public.conta_banco_cobro_tarjeta (company_id, pagado_en, importe, account_id, movement_id, crm_id, etapa, party_id, cegid_codigo, estado, porque) values
    (v_e, '2026-11-03 14:14:23+00', 60.00, v_acc, v_ab, '25345', 'factura_final', null, null, 'por_confirmar', 'Prueba R23q'),
    (v_e, '2026-11-03 15:55:30+00', 60.00, v_acc, v_ab, '26781', 'factura_final', null, null, 'por_confirmar', 'Prueba R23q');
  -- Los clientes de Cegid y sus facturas de 60,00 € (la 1/2537, de otro, la que también salía como posible).
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values
    (v_e, v_acc, 872, 'CLIENTE DE PRUEBA R23Q UNO', 'X0000872A'), (v_e, v_acc, 1259, 'CLIENTE DE PRUEBA R23Q DOS', 'X0001259A'),
    (v_e, v_acc, 950, 'CLIENTE DE PRUEBA R23Q TRES', 'X0000950A');
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, fecha_cegid, base, iva, total, nombre_fiscal) values
    (v_e, v_acc, 2026, '1', 2537, 950, 20261015, 49.59, 10.41, 60.00, 'CLIENTE DE PRUEBA R23Q TRES'),
    (v_e, v_acc, 2026, '1', 2737, 872, 20261029, 49.59, 10.41, 60.00, 'CLIENTE DE PRUEBA R23Q UNO'),
    (v_e, v_acc, 2026, '1', 2738, 1259, 20261103, 49.59, 10.41, 60.00, 'CLIENTE DE PRUEBA R23Q DOS');
  -- La ficha del 1259 en Sumied (la del 872 no existe, como en producción).
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Ficha de prueba R23q 1259', 'X0001259A') returning id into v_p;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, v_p, v_acc, 1259);
  raise notice 'PRUEBA R23q · 0: como en producción el 30/11, con datos inventados';
end $$;
create temp table _foto on commit drop as select * from pg_temp.foto();

-- 2 · Antes, como a1: los dos, en «factura que ya existe» sin número.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:f4e8032d-510a-4e57-914c-4b67732d8655', true);
do $$
declare r jsonb := pg_temp.rel(); c jsonb;
begin
  insert into _r23q values ('antes', jsonb_build_object('cobrado', r->'cobrado_cent', 'existente', r->'con_factura_existente_cent', 'pendiente', r->'pendiente_cent')::text);
  if (r->>'cobrado_cent')::bigint <> 12000 or (r->>'con_factura_existente_cent')::bigint <> 12000 or (r->>'diferencia_cent')::bigint <> 0 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA R23q · 2: antes, la relación no es como en producción (%).', r->>'frase'; end if;
  for c in select x from jsonb_array_elements(r->'cobros') x where x->>'clave' in ('tpv:2026-11-03T14:14:23Z|60.00', 'tpv:2026-11-03T15:55:30Z|60.00') loop
    if c->>'donde' <> 'existente' or c->'partes'->0->>'factura' is not null or c->'partes'->0->>'porque' not like '%falta saber cuál es%' then
      raise exception 'PRUEBA R23q · 2: antes, % no va sin número y con «falta saber cuál es» (%).', c->>'clave', c; end if;
  end loop;
  if (select count(*) from jsonb_array_elements(r->'cobros') x where x->>'clave' like 'tpv:2026-11-03T%') <> 2 then
    raise exception 'PRUEBA R23q · 2: antes, la relación no lleva los dos pagos.'; end if;
  raise notice 'PRUEBA R23q · 2: antes, los dos pagos van a «factura que ya existe» sin número («falta saber cuál es»); cuadra. OK';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('folvy.cuenta_activa', '', true);

-- 3 · La guarda: con la 1/2738 de otro cliente, PARA y no toca nada.
update public.conta_cegid_factura set cliente = 950 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and serie = '1' and codigo = 2738;
savepoint guarda;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261130T2330_r23q_dos_pagos_tarjeta_60.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
\if :guarda_fallo
\echo 'PRUEBA R23q · 3: con la 1/2738 de otro cliente, la 2330 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA R23q · 3: con la 1/2738 de otro cliente, la 2330 no ha parado.'; end $$;
\endif
update public.conta_cegid_factura set cliente = 1259 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and serie = '1' and codigo = 2738;
do $$ begin
  if (select count(*) from public.conta_banco_decision where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4') <> 0 then
    raise exception 'PRUEBA R23q · 3: la guarda ha dejado algo escrito.'; end if;
end $$;

-- 4 · La 2330.
\i supabase/migrations/20261130T2330_r23q_dos_pagos_tarjeta_60.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
begin
  if (select count(*) from public.conta_banco_decision where company_id = v_e) <> 2
     or not exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = 'tpv:2026-11-03T14:14:23Z|60.00' and decision = 'paga_factura'
                      and factura = '1/2737' and cliente = 872 and concepto is null and quien = 'Julio (30/11, R23q)' and antes->>'tanda' = '20261130T2330_r23q_dos_pagos_tarjeta_60')
     or not exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = 'tpv:2026-11-03T15:55:30Z|60.00' and decision = 'paga_factura'
                      and factura = '1/2738' and cliente = 1259 and concepto is null and quien = 'Julio (30/11, R23q)' and antes->>'tanda' = '20261130T2330_r23q_dos_pagos_tarjeta_60') then
    raise exception 'PRUEBA R23q · 4: las decisiones no son las de Julio.'; end if;
  if exists (select 1 from public.conta_banco_decision_parte where company_id = v_e) then raise exception 'PRUEBA R23q · 4: la 2330 ha puesto partes.'; end if;
  if exists (select * from pg_temp.foto() a where a.t <> 'dec' except select * from _foto where t <> 'dec')
     or exists (select * from _foto where t <> 'dec' except select * from pg_temp.foto() a where a.t <> 'dec') then
    raise exception 'PRUEBA R23q · 4: la 2330 ha tocado algo más que las decisiones (pagos, facturas, fichas, líneas o pendientes).'; end if;
  raise notice 'PRUEBA R23q · 4: 2 decisiones «paga_factura» (1/2737 · 872 y 1/2738 · 1259); lo demás, igual. OK';
end $$;

-- 5 · Después, como a1: cada pago en su factura, con su cliente.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:f4e8032d-510a-4e57-914c-4b67732d8655', true);
do $$
declare r jsonb := pg_temp.rel(); c jsonb; a jsonb := (select v::jsonb from _r23q where k = 'antes'); x record;
begin
  if r->'cobrado_cent' <> a->'cobrado' or r->'con_factura_existente_cent' <> a->'existente' or r->'pendiente_cent' <> a->'pendiente'
     or (r->>'diferencia_cent')::bigint <> 0 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA R23q · 5: el cuadre ha cambiado (antes %, ahora %).', a, r->>'frase'; end if;
  for x in select * from (values ('tpv:2026-11-03T14:14:23Z|60.00', '2026/1/2737', 872), ('tpv:2026-11-03T15:55:30Z|60.00', '2026/1/2738', 1259)) v(clave, factura, cliente) loop
    select y into c from jsonb_array_elements(r->'cobros') y where y->>'clave' = x.clave;
    if c->>'donde' <> 'existente' or (c->>'cliente')::int <> x.cliente or jsonb_array_length(c->'partes') <> 1 or c->'partes'->0->>'factura' <> x.factura
       or (c->'partes'->0->>'cent')::bigint <> 6000 or c->'partes'->0->>'porque' <> 'QBO dijo qué factura paga.' then
      raise exception 'PRUEBA R23q · 5: % no paga la % de % (%).', x.clave, x.factura, x.cliente, c; end if;
  end loop;
  if exists (select 1 from jsonb_array_elements(r->'cobros') y, jsonb_array_elements(y->'partes') p
              where (p->>'que' = 'existente' and p->>'factura' is null) or p->>'porque' like '%falta saber cuál es%') then
    raise exception 'PRUEBA R23q · 5: queda un pago sin número o con «falta saber cuál es».'; end if;
  raise notice 'PRUEBA R23q · 5: el de las 14:14 paga la 2026/1/2737 (872) y el de las 15:55 la 2026/1/2738 (1259), 60,00 € cada uno; ninguno sin número; lo cobrado, igual; cuadra con diferencia 0. OK';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('folvy.cuenta_activa', '', true);

-- 6 · Otra vez: PARA (ya hay decisión).
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261130T2330_r23q_dos_pagos_tarjeta_60.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'PRUEBA R23q · 6: otra vez, la 2330 para (ya hay decisión) y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA R23q · 6: la 2330 se ha aplicado dos veces.'; end $$;
\endif

-- 7 · La vuelta atrás: con un pago mandado, PARA; sin él, todo EXACTAMENTE como en el paso 0.
savepoint mandado;
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, origen_clave, parte)
values ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'f4e8032d-510a-4e57-914c-4b67732d8655', 'tpv:2026-11-03T14:14:23Z|60.00', '2026-11', 872, 1, '0038', '1', 'Línea de prueba', 49.59, 60.00, 'mandada', 'Prueba', 'tpv:2026-11-03T14:14:23Z|60.00', 'decision');
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261130T2330_r23q_dos_pagos_tarjeta_60.down.sql
\set vuelta_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint mandado;
\if :vuelta_fallo
\echo 'PRUEBA R23q · 7: con un pago mandado, la vuelta atrás para. OK'
\else
do $$ begin raise exception 'PRUEBA R23q · 7: con un pago mandado, la vuelta atrás no ha parado.'; end $$;
\endif
\i supabase/vuelta-atras/20261130T2330_r23q_dos_pagos_tarjeta_60.down.sql
do $$
declare v_n int;
begin
  select count(*) into v_n from ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) d;
  if v_n <> 0 then raise exception 'PRUEBA R23q · 7: después de la vuelta atrás, % filas no son como antes.', v_n; end if;
  raise notice 'PRUEBA R23q · 7: la vuelta atrás lo deja todo exactamente como estaba, fila a fila. OK';
end $$;

rollback;

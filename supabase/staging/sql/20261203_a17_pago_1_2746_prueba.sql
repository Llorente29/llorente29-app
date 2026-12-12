-- supabase/staging/sql/20261203_a17_pago_1_2746_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261203T0910 (A17 · la transferencia de 537,60 € del 12/11 paga la 1/2746), con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. La 0910 solo actúa en la empresa de QBO; aquí, DENTRO de la transacción, se
-- crean la cuenta y la empresa con esos ids y, en ellas, el cobro del banco, su pendiente «paga_sin_recibo», la 1/2746 de
-- Cegid y su cliente con su ficha, INVENTADOS (T11: nombres de prueba), con las claves, los códigos y los números que nombra
-- la 0910, como estaban en producción el 03/12. Con a1 de administrador de esa cuenta (solo aquí), para leer la relación
-- como un usuario («set local role authenticated»).
--
--   1. Sin la empresa de QBO, la 0910 no hace nada.
--   2. Antes (como a1): el cobro (que paga cuatro recibos devueltos) va a «pendiente» (537,60 €), no a la 1/2746; cuadra.
--   3. La guarda: con la 1/2746 de otro cliente, PARA sin tocar nada.
--   4. La 0910: 1 decisión «paga_factura» (1/2746 · 159) y su pendiente resuelto en noviembre; nada más cambia.
--   5. Después (como a1): el cobro paga la 2026/1/2746, entero; lo cobrado igual; existente +53760 y pendiente −53760;
--      diferencia 0 y cuadra.
--   6. Otra vez: PARA (ya hay decisión) sin tocar nada.
--   7. La vuelta atrás: con el cobro mandado, PARA; sin él, todo EXACTAMENTE como en el paso 0, fila a fila.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A17: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _a17 (k text primary key, v text) on commit drop;
grant all on _a17 to authenticated;
create function pg_temp.rel() returns jsonb language sql as $$
  select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01')
$$;
grant execute on function pg_temp.rel() to authenticated;
create function pg_temp.foto() returns table (t text, k text, v text) language sql as $$
  select 'dec', clave, to_jsonb(d)::text from public.conta_banco_decision d where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'parte', clave || '=' || factura, to_jsonb(p)::text from public.conta_banco_decision_parte p where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'cobro', movement_id::text, to_jsonb(b)::text from public.conta_banco_cobro b where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'fac', serie || '/' || codigo, to_jsonb(f)::text from public.conta_cegid_factura f where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'cc', party_id::text, to_jsonb(c)::text from public.conta_cobro_cliente c where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'inc', id::text, to_jsonb(i)::text from public.conta_cegid_incidencia i where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'pend', id::text, to_jsonb(p)::text from public.conta_factura_pendiente p where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
$$;

-- 1 · Sin la empresa de QBO, nada.
create temp table _cuenta1 on commit drop as select (select count(*) from public.conta_banco_decision) d, (select count(*) from public.conta_factura_pendiente where resuelto_at is not null) p;
\i supabase/migrations/20261203T0910_a17_pago_1_2746.sql
do $$ begin
  if (select d from _cuenta1) <> (select count(*) from public.conta_banco_decision)
     or (select p from _cuenta1) <> (select count(*) from public.conta_factura_pendiente where resuelto_at is not null) then
    raise exception 'PRUEBA A17 · 1: la 0910 ha escrito algo sin la empresa de QBO.'; end if;
  raise notice 'PRUEBA A17 · 1: sin la empresa de QBO, la 0910 no hace nada. OK';
end $$;

-- 0 · Como en producción el 03/12, con datos inventados.
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_mov constant uuid := '279a729e-320c-48a2-a66c-8465b2a6fbc8';
  v_ta uuid; v_st uuid; v_p uuid;
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba A17', 'prueba-a17-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (v_e, v_acc, 'Empresa de prueba A17', 'B00000917');
  insert into public.user_profiles (user_id, account_id, role, active) values ('c01a0000-0000-4000-8000-0000000000a1', v_acc, 'admin', true);
  insert into public.treasury_account (account_id, company_id, kind, name) values (v_acc, v_e, 'cash', 'Banco (prueba A17)') returning id into v_ta;
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (v_acc, v_e, v_ta, 'fichero', 'csv', '2026-11-01', '2026-11-30', 1, 1, 0, 'sin_saldo', 'Prueba A17') returning id into v_st;
  -- El cliente de Cegid 159, su ficha y la 1/2746 (17/11, 537,60 €).
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values (v_e, v_acc, 159, 'CLIENTE DE PRUEBA A17', 'B00000159');
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Ficha de prueba A17 159', 'B00000159') returning id into v_p;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, v_p, v_acc, 159);
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, fecha_cegid, base, iva, total, nombre_fiscal) values
    (v_e, v_acc, 2026, '1', 2746, 159, 20261117, 444.30, 93.30, 537.60, 'CLIENTE DE PRUEBA A17');
  -- La transferencia del 12/11, casada con la ficha del 159, y su pendiente «paga_sin_recibo».
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
  values (v_mov, v_acc, v_e, v_ta, v_st, '2026-11-12', '2026-11-12', 537.60, 'pa17-' || v_mov, 'pa17-' || v_mov);
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id)
  values (v_mov, v_acc, v_e, '2026-11-12', 537.60, 'transferencia', 'casado', 'Prueba A17', '2026-11-01', 'prueba', v_p);
  -- Lo que paga: cuatro recibos de GoCardless devueltos (193,60 + 96,80 + 145,20 + 96,80 = 532,40; con 5,20 de recargo, 537,60),
  -- como en producción: por eso la relación no lo da sola por pago de la 1/2746 (R23x) y queda en «pendiente».
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda) values
    (v_e, 'PA17-D1', v_acc, 'failed', '2026-10-05', 193.60, 'EUR'), (v_e, 'PA17-D2', v_acc, 'failed', '2026-10-05', 96.80, 'EUR'),
    (v_e, 'PA17-D3', v_acc, 'failed', '2026-10-29', 145.20, 'EUR'), (v_e, 'PA17-D4', v_acc, 'failed', '2026-11-04', 96.80, 'EUR');
  insert into public.conta_banco_cobro_recibo (company_id, gc_id, account_id, movement_id, importe) values
    (v_e, 'PA17-D1', v_acc, v_mov, 193.60), (v_e, 'PA17-D2', v_acc, v_mov, 96.80), (v_e, 'PA17-D3', v_acc, v_mov, 145.20), (v_e, 'PA17-D4', v_acc, v_mov, 96.80);
  insert into public.conta_factura_pendiente (account_id, company_id, clave, tipo, mes, cliente, importe, motivo, dejado_por, dejado_at)
  values (v_acc, v_e, 'mov:' || v_mov, 'paga_sin_recibo', '2026-11-01', 'Cliente de prueba (159)', 537.60, 'Prueba A17: pago de servicios.', 'Prueba', timestamptz '2026-12-03 02:05:00+00');
  raise notice 'PRUEBA A17 · 0: como en producción el 03/12, con datos inventados';
end $$;
create temp table _foto on commit drop as select * from pg_temp.foto();

-- 2 · Antes, como a1: el cobro, en «pendiente».
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:f4e8032d-510a-4e57-914c-4b67732d8655', true);
do $$
declare r jsonb := pg_temp.rel(); c jsonb;
begin
  insert into _a17 values ('antes', jsonb_build_object('cobrado', r->'cobrado_cent', 'nueva', r->'con_factura_nueva_cent', 'existente', r->'con_factura_existente_cent',
                                                       'pendiente', r->'pendiente_cent', 'suplidos', r->'suplido_recibido_cent')::text);
  select y into c from jsonb_array_elements(r->'cobros') y where y->>'clave' = 'mov:279a729e-320c-48a2-a66c-8465b2a6fbc8';
  if c is null or c->>'donde' <> 'pendiente' or (c->>'pendiente_cent')::bigint <> 53760 or (c->>'existente_cent')::bigint <> 0 then
    raise exception 'PRUEBA A17 · 2: antes, el cobro no va a «pendiente» por 537,60 € (%).', c; end if;
  if (r->>'diferencia_cent')::bigint <> 0 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA A17 · 2: antes, la relación no cuadra (%).', r->>'frase'; end if;
  raise notice 'PRUEBA A17 · 2: antes, el cobro de 537,60 € va a «pendiente»; cuadra. OK';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('folvy.cuenta_activa', '', true);

-- 3 · La guarda: con la 1/2746 de otro cliente, PARA y no toca nada.
update public.conta_cegid_factura set cliente = 160 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and serie = '1' and codigo = 2746;
savepoint guarda;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261203T0910_a17_pago_1_2746.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
\if :guarda_fallo
\echo 'PRUEBA A17 · 3: con la 1/2746 de otro cliente, la 0910 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A17 · 3: con la 1/2746 de otro cliente, la 0910 no ha parado.'; end $$;
\endif
update public.conta_cegid_factura set cliente = 159 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and serie = '1' and codigo = 2746;
do $$ begin
  if exists ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) then
    raise exception 'PRUEBA A17 · 3: la guarda ha dejado algo escrito.'; end if;
end $$;

-- 4 · La 0910.
\i supabase/migrations/20261203T0910_a17_pago_1_2746.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
begin
  if (select count(*) from public.conta_banco_decision where company_id = v_e) <> 1
     or not exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = 'mov:279a729e-320c-48a2-a66c-8465b2a6fbc8' and decision = 'paga_factura'
                      and factura = '1/2746' and cliente = 159 and concepto is null and quien = 'QBO vía Julio (01/12 y 03/12, A17)' and antes->>'tanda' = '20261203T0910_a17_pago_1_2746') then
    raise exception 'PRUEBA A17 · 4: la decisión no es la de QBO y Julio.'; end if;
  if exists (select 1 from public.conta_banco_decision_parte where company_id = v_e) then raise exception 'PRUEBA A17 · 4: la 0910 ha puesto partes.'; end if;
  if not exists (select 1 from public.conta_factura_pendiente where company_id = v_e and clave = 'mov:279a729e-320c-48a2-a66c-8465b2a6fbc8'
                   and resuelto_at is not null and resuelto_mes = date '2026-11-01' and resuelto_por = 'QBO vía Julio (01/12 y 03/12, A17)' and deshecho_at is null)
     or exists (select 1 from public.conta_factura_pendiente where company_id = v_e and resuelto_at is null and deshecho_at is null) then
    raise exception 'PRUEBA A17 · 4: el pendiente no queda resuelto en noviembre.'; end if;
  if exists (select * from pg_temp.foto() a where a.t not in ('dec', 'pend') except select * from _foto where t not in ('dec', 'pend'))
     or exists (select * from _foto where t not in ('dec', 'pend') except select * from pg_temp.foto() a where a.t not in ('dec', 'pend')) then
    raise exception 'PRUEBA A17 · 4: la 0910 ha tocado algo más que la decisión y el pendiente (cobros, facturas, fichas o líneas).'; end if;
  raise notice 'PRUEBA A17 · 4: 1 decisión «paga_factura» (1/2746 · 159) y el pendiente resuelto en noviembre; lo demás, igual. OK';
end $$;

-- 5 · Después, como a1: el cobro paga la 2026/1/2746.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:f4e8032d-510a-4e57-914c-4b67732d8655', true);
do $$
declare r jsonb := pg_temp.rel(); c jsonb; a jsonb := (select v::jsonb from _a17 where k = 'antes');
begin
  if r->'cobrado_cent' <> a->'cobrado' or r->'con_factura_nueva_cent' <> a->'nueva' or r->'suplido_recibido_cent' <> a->'suplidos'
     or (r->>'con_factura_existente_cent')::bigint <> (a->>'existente')::bigint + 53760 or (r->>'pendiente_cent')::bigint <> (a->>'pendiente')::bigint - 53760
     or (r->>'diferencia_cent')::bigint <> 0 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA A17 · 5: el cuadre no es el esperado (antes %, ahora %).', a, r->>'frase'; end if;
  select y into c from jsonb_array_elements(r->'cobros') y where y->>'clave' = 'mov:279a729e-320c-48a2-a66c-8465b2a6fbc8';
  if c->>'donde' <> 'existente' or (c->>'cliente')::int <> 159 or jsonb_array_length(c->'partes') <> 1 or c->'partes'->0->>'factura' <> '2026/1/2746'
     or (c->'partes'->0->>'cent')::bigint <> 53760 or c->'partes'->0->>'porque' <> 'QBO dijo qué factura paga.' then
    raise exception 'PRUEBA A17 · 5: el cobro no paga la 2026/1/2746 del 159 entera (%).', c; end if;
  raise notice 'PRUEBA A17 · 5: el cobro paga la 2026/1/2746 (159), 537,60 €; existente +537,60, pendiente −537,60; lo cobrado igual; cuadra con diferencia 0. OK';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('folvy.cuenta_activa', '', true);

-- 6 · Otra vez: PARA (ya hay decisión).
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261203T0910_a17_pago_1_2746.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'PRUEBA A17 · 6: otra vez, la 0910 para (ya hay decisión) y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A17 · 6: la 0910 se ha aplicado dos veces.'; end $$;
\endif

-- 7 · La vuelta atrás: con el cobro mandado, PARA; sin él, todo EXACTAMENTE como en el paso 0.
savepoint mandado;
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, origen_clave, parte)
values ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'f4e8032d-510a-4e57-914c-4b67732d8655', 'mov:279a729e-320c-48a2-a66c-8465b2a6fbc8', '2026-11', 159, 1, '00001', '1', 'Línea de prueba', 444.30, 537.60, 'mandada', 'Prueba', 'mov:279a729e-320c-48a2-a66c-8465b2a6fbc8', 'decision');
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261203T0910_a17_pago_1_2746.down.sql
\set vuelta_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint mandado;
\if :vuelta_fallo
\echo 'PRUEBA A17 · 7: con el cobro mandado, la vuelta atrás para. OK'
\else
do $$ begin raise exception 'PRUEBA A17 · 7: con el cobro mandado, la vuelta atrás no ha parado.'; end $$;
\endif
\i supabase/vuelta-atras/20261203T0910_a17_pago_1_2746.down.sql
do $$
declare v_n int;
begin
  select count(*) into v_n from ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) d;
  if v_n <> 0 then raise exception 'PRUEBA A17 · 7: después de la vuelta atrás, % filas no son como antes.', v_n; end if;
  raise notice 'PRUEBA A17 · 7: la vuelta atrás lo deja todo exactamente como estaba, fila a fila. OK';
end $$;

rollback;

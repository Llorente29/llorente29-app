-- supabase/staging/sql/20261209_a20c_cobro_542_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T0300 (A20c · la transferencia de 300,00 € del 26/11 es del 542 y no paga la 1/2500), con
-- \i dentro de la transacción y ROLLBACK: staging no cambia. La 0300 solo actúa en la empresa de QBO; aquí, DENTRO de la
-- transacción, se crean la cuenta y la empresa con esos ids y, en ellas, la ficha del 542 (con el id que nombra la 0300, su ficha
-- de cobro en QBO y un cobro de GoCardless de noviembre mandado a Cegid), el cobro del banco «sin cliente», su pendiente (y otro
-- ya deshecho) y lo leído de Cegid, INVENTADOS (T11: nombres de prueba), con las claves, los códigos y los números que nombra la
-- 0300, como estaban en producción el 03/12. Con a1 de administrador de esa cuenta (solo aquí), para leer la relación como un
-- usuario.
--
--   1. Sin la empresa de QBO, la 0300 no hace nada.
--   2. Antes (como a1): el cobro, en «pendiente» sin cliente; cuadra.
--   3. La guarda: con un recibo devuelto del 542 sin cobrar, PARA sin tocar nada.
--   4. La 0300: el cobro de la ficha del 542 por decisión de una persona (casado, 300,00 €), la decisión de facturar
--      (542 · 00001 · su texto, sin línea) y el pendiente resuelto; lo demás del 542 (ficha de cobro, GoCardless, su línea), igual.
--   5. Después (como a1): el cobro es del 542 y lo cobrado no cambia; diferencia 0 y cuadra.
--   6. Otra vez: PARA (ya es del 542 por decisión de una persona) sin tocar nada.
--   7. La vuelta atrás: con el cobro mandado, PARA; sin él, todo EXACTAMENTE como en el paso 0, fila a fila.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _a20c (k text primary key, v text) on commit drop;
grant all on _a20c to authenticated;
create function pg_temp.rel() returns jsonb language sql as $$
  select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01')
$$;
grant execute on function pg_temp.rel() to authenticated;
create function pg_temp.foto() returns table (t text, k text, v text) language sql as $$
  select 'dec', clave, to_jsonb(d)::text from public.conta_banco_decision d where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'lin', clave || '#' || n, to_jsonb(l)::text from public.conta_banco_decision_linea l where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'cobro', movement_id::text, to_jsonb(b)::text from public.conta_banco_cobro b where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'cc', company_id::text || '/' || party_id::text, to_jsonb(c)::text from public.conta_cobro_cliente c where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'atado', id::text, to_jsonb(a)::text from public.conta_cegid_atado a where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'gc', gc_id, to_jsonb(g)::text from public.conta_gc_cobro g where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'inc', id::text, to_jsonb(i)::text from public.conta_cegid_incidencia i where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'pend', id::text, to_jsonb(p)::text from public.conta_factura_pendiente p where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'party', id::text, to_jsonb(p)::text from public.party p where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
$$;

-- 1 · Sin la empresa de QBO, nada.
create temp table _cuenta1 on commit drop as select (select count(*) from public.conta_banco_decision) d, (select count(*) from public.conta_factura_pendiente where resuelto_at is not null) p;
\i supabase/migrations/20261209T0300_a20c_cobro_542.sql
do $$ begin
  if (select d from _cuenta1) <> (select count(*) from public.conta_banco_decision) or (select p from _cuenta1) <> (select count(*) from public.conta_factura_pendiente where resuelto_at is not null)
     or exists (select 1 from public.conta_respaldo_a20c) then
    raise exception 'PRUEBA A20c · 1: la 0300 ha escrito algo sin la empresa de QBO.'; end if;
  raise notice 'PRUEBA A20c · 1: sin la empresa de QBO, la 0300 no hace nada. OK';
end $$;

-- 0 · Como en producción el 03/12, con datos inventados.
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_mov constant uuid := '60bdbe36-63bb-4563-b154-504ddccd6deb'; v_p542 constant uuid := '69d555fa-a0b3-4858-86f8-9c485c15713d';
  v_ta uuid; v_st uuid;
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba A20c', 'prueba-a20c-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (v_e, v_acc, 'Empresa de prueba A20c', 'B00000930');
  insert into public.user_profiles (user_id, account_id, role, active) values ('c01a0000-0000-4000-8000-0000000000a1', v_acc, 'admin', true);
  insert into public.treasury_account (account_id, company_id, kind, name) values (v_acc, v_e, 'cash', 'Banco (prueba A20c)') returning id into v_ta;
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (v_acc, v_e, v_ta, 'fichero', 'csv', '2026-11-01', '2026-11-30', 1, 1, 0, 'sin_saldo', 'Prueba A20c') returning id into v_st;
  -- Lo leído de Cegid: el cliente 542 y el concepto 00001.
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values (v_e, v_acc, 542, 'CLIENTE DE PRUEBA A20c 542', 'B00000542');
  insert into public.conta_cegid_concepto (company_id, account_id, codigo, descripcion) values (v_e, v_acc, '00001', 'GESTORIA DE PRUEBA');
  -- La ficha del 542, con el id que nombra la 0300, su ficha de cobro en QBO y un cobro de GoCardless de noviembre mandado a Cegid.
  insert into public.party (id, account_id, name, tax_id) values (v_p542, v_acc, 'Ficha de prueba A20c 542', 'B00000542');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, forma_cobro) values (v_e, v_p542, v_acc, 542, 'gocardless');
  insert into public.conta_gc_cliente (company_id, gc_id, account_id, party_id) values (v_e, 'CUA20C542', v_acc, v_p542);
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado) values (v_e, 'MDA20C542', v_acc, 'CUA20C542', 'active');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe, moneda) values (v_e, 'PA20C-542', v_acc, 'MDA20C542', 'paid_out', '2026-11-04', 60.50, 'EUR');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por)
  values (v_e, v_acc, 'PA20C-542', '2026-11', 542, 1, '00001', '1', 'Gestoría de prueba', 50, 60.50, 'mandada', 'Prueba A20c');
  -- La transferencia del 26/11, «sin cliente», su pendiente abierto y el de antes, deshecho.
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
  values (v_mov, v_acc, v_e, v_ta, v_st, '2026-11-26', '2026-11-26', 300.00, 'pa20c-' || v_mov, 'pa20c-' || v_mov);
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id)
  values (v_mov, v_acc, v_e, '2026-11-26', 300.00, 'transferencia', 'sin_cliente', 'Prueba A20c: el concepto no dice quién paga', '2026-11-01', 'prueba', null);
  insert into public.conta_factura_pendiente (id, account_id, company_id, clave, tipo, mes, cliente, importe, motivo, dejado_por, dejado_at, deshecho_por, deshecho_at)
  values ('3b0720e0-f271-4692-b746-f870817dc76c', v_acc, v_e, 'mov:' || v_mov, 'paga_factura_antes', '2026-11-01', null, 300.00,
          'Prueba A20c: el de antes, deshecho.', 'Sumied', timestamptz '2026-12-01 11:29:43+00', 'Sumied', timestamptz '2026-12-03 02:02:12+00');
  insert into public.conta_factura_pendiente (id, account_id, company_id, clave, tipo, mes, cliente, importe, motivo, dejado_por, dejado_at)
  values ('3ba5770a-b4d7-467e-b9a4-719190bb33a8', v_acc, v_e, 'mov:' || v_mov, 'paga_factura_antes', '2026-11-01', null, 300.00,
          'Prueba A20c: no es el pago de una factura de antes.', 'Sumied', timestamptz '2026-12-03 02:02:12+00');
  raise notice 'PRUEBA A20c · 0: como en producción el 03/12, con datos inventados';
end $$;
create temp table _foto on commit drop as select * from pg_temp.foto();

-- 2 · Antes, como a1: el cobro, en «pendiente» sin cliente.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:f4e8032d-510a-4e57-914c-4b67732d8655', true);
do $$
declare r jsonb := pg_temp.rel(); c jsonb;
begin
  insert into _a20c values ('antes', jsonb_build_object('cobrado', r->'cobrado_cent')::text);
  select y into c from jsonb_array_elements(r->'cobros') y where y->>'clave' = 'mov:60bdbe36-63bb-4563-b154-504ddccd6deb';
  if (r->>'diferencia_cent')::bigint <> 0 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA A20c · 2: antes, la relación no cuadra (%).', r->>'frase'; end if;
  raise notice 'PRUEBA A20c · 2: antes, el cobro de 300,00 € va a «%» con el cliente %; cuadra. OK', c->>'donde', coalesce(c->>'cliente', '—');
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('folvy.cuenta_activa', '', true);

-- 3 · La guarda: con un recibo devuelto del 542 sin cobrar, PARA y no toca nada.
savepoint guarda;
insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe, moneda)
values ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'PA20C-542-DEV', 'f4e8032d-510a-4e57-914c-4b67732d8655', 'MDA20C542', 'charged_back', '2026-10-04', 60.50, 'EUR');
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0300_a20c_cobro_542.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
\if :guarda_fallo
\echo 'PRUEBA A20c · 3: con un recibo devuelto del 542 sin cobrar, la 0300 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20c · 3: con un recibo devuelto del 542, la 0300 no ha parado.'; end $$;
\endif
do $$ begin
  if exists ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) then
    raise exception 'PRUEBA A20c · 3: la guarda ha dejado algo escrito.'; end if;
end $$;

-- 4 · La 0300.
\i supabase/migrations/20261209T0300_a20c_cobro_542.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_q constant text := 'QBO vía Julio (03/12, A20c)'; b public.conta_banco_cobro;
begin
  select * into b from public.conta_banco_cobro where movement_id = '60bdbe36-63bb-4563-b154-504ddccd6deb';
  if b.party_id <> '69d555fa-a0b3-4858-86f8-9c485c15713d' or b.decidido_party <> '69d555fa-a0b3-4858-86f8-9c485c15713d' or b.decidido_ninguno or b.decidido_en is null
     or b.decidido_nombre <> v_q or b.estado <> 'casado' or b.porque <> 'Lo confirmó una persona' or b.cobro <> 300.00 or b.recargo <> 0 then
    raise exception 'PRUEBA A20c · 4: el cobro no queda del 542 por decisión de una persona (%).', to_jsonb(b); end if;
  if (select count(*) from public.conta_banco_decision where company_id = v_e) <> 1
     or not exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = 'mov:60bdbe36-63bb-4563-b154-504ddccd6deb' and decision = 'facturar'
                      and cliente = 542 and concepto = '00001' and texto = 'Servicios contables junio-septiembre 2026 · pago a cuenta' and factura is null
                      and quien = v_q and antes->>'tanda' = '20261209T0300_a20c_cobro_542') then
    raise exception 'PRUEBA A20c · 4: la decisión no es la de QBO y Julio.'; end if;
  if exists (select 1 from public.conta_banco_decision_linea where company_id = v_e) then
    raise exception 'PRUEBA A20c · 4: la decisión lleva una línea partida que no hace falta.'; end if;
  if not exists (select 1 from public.conta_factura_pendiente where id = '3ba5770a-b4d7-467e-b9a4-719190bb33a8' and resuelto_at is not null and resuelto_mes = date '2026-11-01'
                   and resuelto_por = v_q and deshecho_at is null) then
    raise exception 'PRUEBA A20c · 4: el pendiente no queda resuelto en noviembre.'; end if;
  -- Lo demás, igual: la ficha de cobro del 542, GoCardless, su línea, las fichas, los atados y el pendiente deshecho.
  if exists ((select * from pg_temp.foto() where t in ('gc', 'inc', 'party', 'cc', 'atado') or (t = 'pend' and k <> '3ba5770a-b4d7-467e-b9a4-719190bb33a8')
              except select * from _foto)
             union all
             (select * from _foto where t in ('gc', 'inc', 'party', 'cc', 'atado') or (t = 'pend' and k <> '3ba5770a-b4d7-467e-b9a4-719190bb33a8')
              except select * from pg_temp.foto())) then
    raise exception 'PRUEBA A20c · 4: la 0300 ha tocado algo del 542, de GoCardless, de las líneas o de otras fichas.'; end if;
  raise notice 'PRUEBA A20c · 4: el cobro del 542 por decisión de una persona, la decisión 542 · 00001 sin línea y el pendiente resuelto; lo demás del 542, igual. OK';
end $$;

-- 5 · Después, como a1: el cobro es del 542; lo cobrado no cambia; cuadra.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:f4e8032d-510a-4e57-914c-4b67732d8655', true);
do $$
declare r jsonb := pg_temp.rel(); c jsonb; a jsonb := (select v::jsonb from _a20c where k = 'antes');
begin
  if r->'cobrado_cent' <> a->'cobrado' or (r->>'diferencia_cent')::bigint <> 0 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA A20c · 5: el cuadre no es el esperado (antes %, ahora %).', a, r->>'frase'; end if;
  select y into c from jsonb_array_elements(r->'cobros') y where y->>'clave' = 'mov:60bdbe36-63bb-4563-b154-504ddccd6deb';
  if c is not null and coalesce(c->>'cliente', '') <> '542' then
    raise exception 'PRUEBA A20c · 5: el cobro sigue con otro cliente (%).', c; end if;
  raise notice 'PRUEBA A20c · 5: el cobro, % (%); lo cobrado igual; cuadra con diferencia 0. OK', coalesce(c->>'donde', '—'), coalesce(c->>'cliente', '—');
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('folvy.cuenta_activa', '', true);

-- 6 · Otra vez: PARA (ya es del 542 por decisión de una persona).
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0300_a20c_cobro_542.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'PRUEBA A20c · 6: otra vez, la 0300 para (el cobro ya es del 542) y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20c · 6: la 0300 se ha aplicado dos veces.'; end $$;
\endif

-- 7 · La vuelta atrás: con el cobro mandado, PARA; sin él, todo EXACTAMENTE como en el paso 0.
savepoint mandado;
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, origen_clave, parte)
values ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'f4e8032d-510a-4e57-914c-4b67732d8655', 'mov:60bdbe36-63bb-4563-b154-504ddccd6deb', '2026-11', 542, 2, '00001', '1',
        'Servicios contables junio-septiembre 2026 · pago a cuenta', 247.93, 300.00, 'mandada', 'Prueba', 'mov:60bdbe36-63bb-4563-b154-504ddccd6deb', 'decision');
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261209T0300_a20c_cobro_542.down.sql
\set vuelta_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint mandado;
\if :vuelta_fallo
\echo 'PRUEBA A20c · 7: con el cobro mandado, la vuelta atrás para. OK'
\else
do $$ begin raise exception 'PRUEBA A20c · 7: con el cobro mandado, la vuelta atrás no ha parado.'; end $$;
\endif
\i supabase/vuelta-atras/20261209T0300_a20c_cobro_542.down.sql
do $$
declare v_n int;
begin
  select count(*) into v_n from ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) d;
  if v_n <> 0 then raise exception 'PRUEBA A20c · 7: después de la vuelta atrás, % filas no son como antes.', v_n; end if;
  if to_regclass('public.conta_respaldo_a20c') is not null then raise exception 'PRUEBA A20c · 7: la vuelta atrás no quita el respaldo.'; end if;
  raise notice 'PRUEBA A20c · 7: la vuelta atrás lo deja todo exactamente como estaba, fila a fila, y sin respaldo. OK';
end $$;

rollback;

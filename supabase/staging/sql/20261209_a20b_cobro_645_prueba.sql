-- supabase/staging/sql/20261209_a20b_cobro_645_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T0200 (A20b · la transferencia de 100,00 € del 01/11 es del 645, no del 122), con \i dentro
-- de la transacción y ROLLBACK: staging no cambia. La 0200 solo actúa en la empresa de QBO; aquí, DENTRO de la transacción, se
-- crean la cuenta y la empresa con esos ids y, en ellas, la ficha del 122 (con su cobro de GoCardless de 60,50 € mandado a
-- Cegid), la ficha del 645 (con el id que nombra la 0200, sin ficha de cobro en QBO), el cobro del banco propuesto al 122, su
-- pendiente y lo leído de Cegid, INVENTADOS (T11: nombres de prueba), con las claves, los códigos y los números que nombra la
-- 0200, como estaban en producción el 03/12. Con a1 de administrador de esa cuenta (solo aquí), para leer la relación como un
-- usuario.
--
--   1. Sin la empresa de QBO, la 0200 no hace nada.
--   2. Antes (como a1): el cobro, en «pendiente» con el 122; cuadra.
--   3. La guarda: con el código 645 ya en otra ficha, PARA sin tocar nada.
--   4. La 0200: la ficha del 645 atada al 645 «a mano», el cobro de esa ficha por decisión de una persona (casado, 100,00 €),
--      la decisión de facturar (645 · 00016 · «Trámite de aplazamiento», una línea 1 × 82,6446 = 100,00 €) y el pendiente resuelto; lo del 122 (su ficha, sus
--      cobros de GoCardless y su línea de 60,50 €), igual.
--   5. Después (como a1): el cobro es del 645 y lo cobrado no cambia; diferencia 0 y cuadra.
--   6. Otra vez: PARA (ya hay decisión) sin tocar nada.
--   7. La vuelta atrás: con el cobro mandado, PARA; sin él, todo EXACTAMENTE como en el paso 0, fila a fila.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _a20b (k text primary key, v text) on commit drop;
grant all on _a20b to authenticated;
create function pg_temp.rel() returns jsonb language sql as $$
  select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01')
$$;
grant execute on function pg_temp.rel() to authenticated;
create function pg_temp.foto() returns table (t text, k text, v text) language sql as $$
  select 'dec', clave, to_jsonb(d)::text from public.conta_banco_decision d where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'lin', clave || '#' || n, to_jsonb(l)::text from public.conta_banco_decision_linea l where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'cobro', movement_id::text, to_jsonb(b)::text from public.conta_banco_cobro b where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'cc', company_id::text || '/' || party_id::text, to_jsonb(c)::text from public.conta_cobro_cliente c
             where company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644')
  union all select 'atado', id::text, to_jsonb(a)::text from public.conta_cegid_atado a where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'gc', gc_id, to_jsonb(g)::text from public.conta_gc_cobro g where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'inc', id::text, to_jsonb(i)::text from public.conta_cegid_incidencia i where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'pend', id::text, to_jsonb(p)::text from public.conta_factura_pendiente p where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'party', id::text, to_jsonb(p)::text from public.party p where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
$$;

-- 1 · Sin la empresa de QBO, nada.
create temp table _cuenta1 on commit drop as select (select count(*) from public.conta_banco_decision) d, (select count(*) from public.conta_cobro_cliente) c;
\i supabase/migrations/20261209T0200_a20b_cobro_645.sql
do $$ begin
  if (select d from _cuenta1) <> (select count(*) from public.conta_banco_decision) or (select c from _cuenta1) <> (select count(*) from public.conta_cobro_cliente)
     or exists (select 1 from public.conta_respaldo_a20b) then
    raise exception 'PRUEBA A20b · 1: la 0200 ha escrito algo sin la empresa de QBO.'; end if;
  raise notice 'PRUEBA A20b · 1: sin la empresa de QBO, la 0200 no hace nada. OK';
end $$;

-- 0 · Como en producción el 03/12, con datos inventados.
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_anny constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_mov constant uuid := '20e6a7d0-c2ab-43ed-adb1-89ce04c5948f'; v_p645 constant uuid := 'e17f01b3-b414-48b7-8c82-0e4d8e3f1b76';
  v_ta uuid; v_st uuid; v_p122 uuid;
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba A20b', 'prueba-a20b-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (v_e, v_acc, 'Empresa de prueba A20b', 'B00000920');
  insert into public.company (id, account_id, legal_name, tax_id) values (v_anny, v_acc, 'Otra empresa de prueba A20b', 'B00000921');
  insert into public.user_profiles (user_id, account_id, role, active) values ('c01a0000-0000-4000-8000-0000000000a1', v_acc, 'admin', true);
  insert into public.treasury_account (account_id, company_id, kind, name) values (v_acc, v_e, 'cash', 'Banco (prueba A20b)') returning id into v_ta;
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (v_acc, v_e, v_ta, 'fichero', 'csv', '2026-11-01', '2026-11-30', 1, 1, 0, 'sin_saldo', 'Prueba A20b') returning id into v_st;
  -- Lo leído de Cegid: los clientes 122 y 645 y el concepto 00016.
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values
    (v_e, v_acc, 122, 'CLIENTE DE PRUEBA A20b 122', 'B00000122'), (v_e, v_acc, 645, 'CLIENTE DE PRUEBA A20b 645', '00000645X');
  insert into public.conta_cegid_concepto (company_id, account_id, codigo, descripcion) values (v_e, v_acc, '00016', 'TRAMITE DE PRUEBA');
  -- La ficha del 122, con su cobro de GoCardless de noviembre de 60,50 € mandado a Cegid.
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Ficha de prueba A20b 122', 'B00000122') returning id into v_p122;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, forma_cobro) values (v_e, v_p122, v_acc, 122, 'gocardless');
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda) values (v_e, 'PA20B-122', v_acc, 'paid_out', '2026-11-04', 60.50, 'EUR');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por)
  values (v_e, v_acc, 'PA20B-122', '2026-11', 122, 1, '00001', '1', 'Gestoría de prueba', 50, 60.50, 'mandada', 'Prueba A20b');
  -- La ficha del 645: con el id que nombra la 0200 y su ficha de cobro solo en la otra empresa (código 995).
  insert into public.party (id, account_id, name, tax_id) values (v_p645, v_acc, 'Ficha de prueba A20b 645', '00000645X');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, forma_cobro) values (v_anny, v_p645, v_acc, 995, 'gocardless');
  -- La transferencia del 01/11, propuesta a la ficha del 122 «por confirmar», y su pendiente.
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
  values (v_mov, v_acc, v_e, v_ta, v_st, '2026-11-01', '2026-11-01', 100.00, 'pa20b-' || v_mov, 'pa20b-' || v_mov);
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id)
  values (v_mov, v_acc, v_e, '2026-11-01', 100.00, 'transferencia', 'por_confirmar', 'Prueba A20b: se parece, pero no basta', '2026-11-01', 'prueba', v_p122);
  insert into public.conta_factura_pendiente (id, account_id, company_id, clave, tipo, mes, cliente, importe, motivo, dejado_por, dejado_at)
  values ('dc064a23-83c5-488b-8e3f-40a9b30a0208', v_acc, v_e, 'mov:' || v_mov, 'paga_sin_recibo', '2026-11-01', 'Cliente de prueba (122)', 100.00,
          'Prueba A20b: quedó fuera de lo mandado a Cegid.', 'Sumied', timestamptz '2026-12-03 09:14:46+00');
  raise notice 'PRUEBA A20b · 0: como en producción el 03/12, con datos inventados';
end $$;
create temp table _foto on commit drop as select * from pg_temp.foto();

-- 2 · Antes, como a1: el cobro, en «pendiente» con el 122.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:f4e8032d-510a-4e57-914c-4b67732d8655', true);
do $$
declare r jsonb := pg_temp.rel(); c jsonb;
begin
  insert into _a20b values ('antes', jsonb_build_object('cobrado', r->'cobrado_cent', 'nueva', r->'con_factura_nueva_cent', 'existente', r->'con_factura_existente_cent',
                                                        'pendiente', r->'pendiente_cent', 'suplidos', r->'suplido_recibido_cent')::text);
  select y into c from jsonb_array_elements(r->'cobros') y where y->>'clave' = 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f';
  insert into _a20b values ('cobro_antes', coalesce(c::text, 'null'));
  if (r->>'diferencia_cent')::bigint <> 0 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA A20b · 2: antes, la relación no cuadra (%).', r->>'frase'; end if;
  raise notice 'PRUEBA A20b · 2: antes, el cobro de 100,00 € va a «%» con el cliente %; cuadra. OK', c->>'donde', c->>'cliente';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('folvy.cuenta_activa', '', true);

-- 3 · La guarda: con el 645 ya en otra ficha de QBO, PARA y no toca nada.
savepoint guarda;
insert into public.party (account_id, name) values ('f4e8032d-510a-4e57-914c-4b67732d8655', 'Otra ficha de prueba A20b');
insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente)
select '58e574ec-012a-4483-9f5b-3501cc023ba4', id, account_id, 645 from public.party where name = 'Otra ficha de prueba A20b';
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0200_a20b_cobro_645.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
\if :guarda_fallo
\echo 'PRUEBA A20b · 3: con el 645 en otra ficha, la 0200 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20b · 3: con el 645 en otra ficha, la 0200 no ha parado.'; end $$;
\endif
do $$ begin
  if exists ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) then
    raise exception 'PRUEBA A20b · 3: la guarda ha dejado algo escrito.'; end if;
end $$;

-- 4 · La 0200.
\i supabase/migrations/20261209T0200_a20b_cobro_645.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_q constant text := 'QBO vía Julio (01/12 y 03/12, A20b)'; b public.conta_banco_cobro;
begin
  if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = 'e17f01b3-b414-48b7-8c82-0e4d8e3f1b76' and codigo_cliente = 645 and updated_by_name = v_q)
     or not exists (select 1 from public.conta_cegid_atado where company_id = v_e and party_id = 'e17f01b3-b414-48b7-8c82-0e4d8e3f1b76' and codigo = 645 and como = 'a_mano' and quien = v_q and codigo_antes is null) then
    raise exception 'PRUEBA A20b · 4: la ficha del 645 no queda atada al 645 «a mano».'; end if;
  select * into b from public.conta_banco_cobro where movement_id = '20e6a7d0-c2ab-43ed-adb1-89ce04c5948f';
  if b.party_id <> 'e17f01b3-b414-48b7-8c82-0e4d8e3f1b76' or b.decidido_party <> 'e17f01b3-b414-48b7-8c82-0e4d8e3f1b76' or b.decidido_ninguno or b.decidido_en is null
     or b.decidido_nombre <> v_q or b.estado <> 'casado' or b.porque <> 'Lo confirmó una persona' or b.cobro <> 100.00 or b.recargo <> 0 then
    raise exception 'PRUEBA A20b · 4: el cobro no queda del 645 por decisión de una persona (%).', to_jsonb(b); end if;
  if (select count(*) from public.conta_banco_decision where company_id = v_e) <> 1
     or not exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f' and decision = 'facturar'
                      and cliente = 645 and concepto = '00016' and texto = 'Trámite de aplazamiento' and factura is null and quien = v_q and antes->>'tanda' = '20261209T0200_a20b_cobro_645') then
    raise exception 'PRUEBA A20b · 4: la decisión no es la de QBO y Julio.'; end if;
  if (select string_agg(concat_ws(':', n, concepto, texto, cent, cantidad, precio, retencion, quien), ' ') from public.conta_banco_decision_linea where company_id = v_e)
     <> '1:00016:Trámite de aplazamiento:10000:1.000:82.6446:f:' || v_q then
    raise exception 'PRUEBA A20b · 4: la línea de la decisión no es 1 × 82,6446 (100,00 €).'; end if;
  if not exists (select 1 from public.conta_factura_pendiente where id = 'dc064a23-83c5-488b-8e3f-40a9b30a0208' and resuelto_at is not null and resuelto_mes = date '2026-11-01'
                   and resuelto_por = v_q and deshecho_at is null) then
    raise exception 'PRUEBA A20b · 4: el pendiente no queda resuelto en noviembre.'; end if;
  -- Lo demás, igual: lo del 122 (ficha, GoCardless, su línea de 60,50 €), las fichas y las otras empresas.
  if exists (select * from pg_temp.foto() a where a.t in ('gc', 'inc', 'party') or (a.t = 'cc' and a.k not like '58e574ec-012a-4483-9f5b-3501cc023ba4/e17f01b3%')
             except select * from _foto where t in ('gc', 'inc', 'party', 'cc'))
     or exists (select * from _foto where t in ('gc', 'inc', 'party', 'cc') except select * from pg_temp.foto() a where a.t in ('gc', 'inc', 'party', 'cc')) then
    raise exception 'PRUEBA A20b · 4: la 0200 ha tocado algo del 122, de GoCardless, de las líneas o de otras fichas.'; end if;
  if (select string_agg(gc_cobro_id || '=' || total || '/' || estado, ' ') from public.conta_cegid_incidencia where company_id = v_e and cliente = 122) <> 'PA20B-122=60.50/mandada' then
    raise exception 'PRUEBA A20b · 4: la línea del 122 ya no es su GoCardless de 60,50 €.'; end if;
  raise notice 'PRUEBA A20b · 4: la ficha del 645 atada a mano, el cobro del 645 por decisión de una persona, la decisión 645 · 00016 · «Trámite de aplazamiento» y el pendiente resuelto; lo del 122 (60,50 €), igual. OK';
end $$;

-- 5 · Después, como a1: el cobro es del 645; lo cobrado no cambia; cuadra.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:f4e8032d-510a-4e57-914c-4b67732d8655', true);
do $$
declare r jsonb := pg_temp.rel(); c jsonb; a jsonb := (select v::jsonb from _a20b where k = 'antes');
begin
  if r->'cobrado_cent' <> a->'cobrado' or (r->>'diferencia_cent')::bigint <> 0 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA A20b · 5: el cuadre no es el esperado (antes %, ahora %).', a, r->>'frase'; end if;
  select y into c from jsonb_array_elements(r->'cobros') y where y->>'clave' = 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f';
  if c is not null and coalesce(c->>'cliente', '') <> '645' then
    raise exception 'PRUEBA A20b · 5: el cobro sigue con otro cliente (%).', c; end if;
  raise notice 'PRUEBA A20b · 5: el cobro, % (%); lo cobrado igual; cuadra con diferencia 0. OK', coalesce(c->>'donde', '—'), coalesce(c->>'cliente', '—');
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('folvy.cuenta_activa', '', true);

-- 6 · Otra vez: PARA (ya hay decisión).
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0200_a20b_cobro_645.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'PRUEBA A20b · 6: otra vez, la 0200 para (ya hay decisión) y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20b · 6: la 0200 se ha aplicado dos veces.'; end $$;
\endif

-- 7 · La vuelta atrás: con el cobro mandado, PARA; sin él, todo EXACTAMENTE como en el paso 0.
savepoint mandado;
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, origen_clave, parte)
values ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'f4e8032d-510a-4e57-914c-4b67732d8655', 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f', '2026-11', 645, 2, '00016', '1', 'Trámite de aplazamiento', 82.64, 100.00, 'mandada', 'Prueba', 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f', 'decision');
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261209T0200_a20b_cobro_645.down.sql
\set vuelta_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint mandado;
\if :vuelta_fallo
\echo 'PRUEBA A20b · 7: con el cobro mandado, la vuelta atrás para. OK'
\else
do $$ begin raise exception 'PRUEBA A20b · 7: con el cobro mandado, la vuelta atrás no ha parado.'; end $$;
\endif
\i supabase/vuelta-atras/20261209T0200_a20b_cobro_645.down.sql
do $$
declare v_n int;
begin
  select count(*) into v_n from ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) d;
  if v_n <> 0 then raise exception 'PRUEBA A20b · 7: después de la vuelta atrás, % filas no son como antes.', v_n; end if;
  if to_regclass('public.conta_respaldo_a20b') is not null then raise exception 'PRUEBA A20b · 7: la vuelta atrás no quita el respaldo.'; end if;
  raise notice 'PRUEBA A20b · 7: la vuelta atrás lo deja todo exactamente como estaba, fila a fila, y sin respaldo. OK';
end $$;

rollback;

-- supabase/staging/sql/20261203_a17b_contasimple_54_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261203T1010 (A17b · la línea de Contasimple del 54 ya está en la 2026/3/123), con \i dentro de
-- la transacción y ROLLBACK: staging no cambia. La 1010 solo actúa en la empresa de QBO; aquí, DENTRO de la transacción, se
-- crean la cuenta y la empresa con esos ids y, en ellas, el cobro del banco de 338,80 € del 13/11 con su decisión «facturar»,
-- sus tres líneas mandadas (121,00 y 193,60 de la serie 1; 24,20 de Contasimple, serie 3), la 3/123 y la 1/2534 de Cegid, el
-- cliente 54 con su ficha y su revisión de la serie 3, INVENTADOS (T11), con las claves, los códigos y los números que nombra la
-- 1010. Con a1 de administrador de esa cuenta (solo aquí), para leer y comprobar como un usuario.
--
--   1. Sin la empresa de QBO, la 1010 no hace nada.
--   2. Antes (como a1): Contasimple lleva la factura del 54 (24,20 €); la relación da los 338,80 € en factura nueva (121,00 +
--      193,60 + 24,20 de la serie 3); cuadra.
--   3. La guarda: con la 3/123 de otro cliente, PARA sin tocar nada.
--   4. La 1010: una corrección «no_se_factura» {motivo: ya_facturado, factura: 2026/3/123}, como la de pantalla; las líneas
--      mandadas no cambian; la factura de la serie 3 del 54 queda con una sola revisión viva, «bien» (no «sin revisar»).
--   5. Después (como a1): Contasimple sin factura del 54 (y nada fuera); la relación da 314,60 € en factura nueva (serie 1) y
--      24,20 € en «factura que ya existe», 2026/3/123; lo cobrado igual; diferencia 0 y cuadra. «Emitir» en seco
--      (conta_qbo_comprobar) con la factura del 54 de la serie 1 (314,60 €, sus dos líneas) pasa.
--   6. Otra vez: PARA (ya hay corrección) sin tocar nada.
--   7. La vuelta atrás: todo EXACTAMENTE como en el paso 0, fila a fila (correcciones, revisiones, líneas, decisiones).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A17b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _a17b (k text primary key, v text) on commit drop;
grant all on _a17b to authenticated;
create function pg_temp.rel() returns jsonb language sql as $$
  select public.conta_qbo_relacion_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01')
$$;
create function pg_temp.cs() returns jsonb language sql as $$
  select public.conta_qbo_contasimple_del_mes('58e574ec-012a-4483-9f5b-3501cc023ba4', '2026-11')
$$;
grant execute on function pg_temp.rel(), pg_temp.cs() to authenticated;
create function pg_temp.foto() returns table (t text, k text, v text) language sql as $$
  select 'dec', clave, to_jsonb(d)::text from public.conta_banco_decision d where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'parte', clave || '=' || factura, to_jsonb(p)::text from public.conta_banco_decision_parte p where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'fac', serie || '/' || codigo, to_jsonb(f)::text from public.conta_cegid_factura f where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'inc', id::text, to_jsonb(i)::text from public.conta_cegid_incidencia i where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'corr', id::text, to_jsonb(c)::text from public.conta_factura_correccion c where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'rev', id::text, to_jsonb(r)::text from public.conta_factura_revision r where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'pend', id::text, to_jsonb(p)::text from public.conta_factura_pendiente p where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
$$;
create function pg_temp.como_a1() returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true),
         set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:f4e8032d-510a-4e57-914c-4b67732d8655', true);
$$;
grant execute on function pg_temp.como_a1() to authenticated;

-- 1 · Sin la empresa de QBO, nada.
create temp table _cuenta1 on commit drop as select (select count(*) from public.conta_factura_correccion) c, (select count(*) from public.conta_factura_revision) r;
\i supabase/migrations/20261203T1010_a17b_contasimple_54.sql
do $$ begin
  if (select c from _cuenta1) <> (select count(*) from public.conta_factura_correccion) or (select r from _cuenta1) <> (select count(*) from public.conta_factura_revision) then
    raise exception 'PRUEBA A17b · 1: la 1010 ha escrito algo sin la empresa de QBO.'; end if;
  raise notice 'PRUEBA A17b · 1: sin la empresa de QBO, la 1010 no hace nada. OK';
end $$;

-- 0 · Como en producción el 03/12, con datos inventados.
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_mov constant uuid := 'd026732c-0bdf-49ed-a3ab-9b8ccef46931'; v_k constant text := 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931';
  v_ta uuid; v_st uuid; v_p uuid;
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba A17b', 'prueba-a17b-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (v_e, v_acc, 'Empresa de prueba A17b', 'B00000172');
  insert into public.user_profiles (user_id, account_id, role, active) values ('c01a0000-0000-4000-8000-0000000000a1', v_acc, 'admin', true);
  insert into public.conta_gestoria_ajustes (company_id, account_id, factura_sumied_desde) values (v_e, v_acc, date '2026-01-01');
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_active, formato)
  values (v_acc, v_e, '1', 'Serie 1', 'invoice', 6, true, 2535, true, '{año}/{serie}/{número}'), (v_acc, v_e, '3', 'Serie 3', 'invoice', 6, true, 124, true, '{año}/{serie}/{número}');
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number) values (v_e, v_acc, '1', 2026, 2534), (v_e, v_acc, '3', 2026, 123);
  -- El cliente 54 en Cegid y en Sumied (ficha con NIF y dirección), y sus dos facturas de Cegid del 14/10.
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values (v_e, v_acc, 54, 'CLIENTE DE PRUEBA A17B', 'B00000054');
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Ficha de prueba A17b 54', 'B00000054') returning id into v_p;
  insert into public.customer_fiscal (party_id, account_id, legal_name, fiscal_street, fiscal_postal_code, fiscal_city) values (v_p, v_acc, 'Cliente de prueba A17b, S.L.', 'Calle Inventada 54', '28000', 'Madrid');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, v_p, v_acc, 54);
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, fecha_cegid, base, iva, total, nombre_fiscal) values
    (v_e, v_acc, 2026, '1', 2534, 54, 20261014, 260.00, 54.60, 314.60, 'CLIENTE DE PRUEBA A17B'),
    (v_e, v_acc, 2026, '3', 123, 54, 20261014, 20.00, 4.20, 24.20, 'CLIENTE DE PRUEBA A17B');
  -- El cobro del banco del 13/11 (338,80 €), casado con la ficha, su decisión «facturar» y sus tres líneas mandadas el 30/11.
  insert into public.treasury_account (account_id, company_id, kind, name) values (v_acc, v_e, 'cash', 'Banco (prueba A17b)') returning id into v_ta;
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (v_acc, v_e, v_ta, 'fichero', 'csv', '2026-11-01', '2026-11-30', 1, 1, 0, 'sin_saldo', 'Prueba A17b') returning id into v_st;
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
  values (v_mov, v_acc, v_e, v_ta, v_st, '2026-11-13', '2026-11-13', 338.80, 'pa17b-' || v_mov, 'pa17b-' || v_mov);
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id)
  values (v_mov, v_acc, v_e, '2026-11-13', 338.80, 'transferencia', 'casado', 'Prueba A17b', '2026-11-01', 'prueba', v_p);
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, factura, quien, at)
  values (v_e, v_acc, v_k, 'facturar', '00001', 54, null, null, 'Prueba A17b', timestamptz '2026-12-02 22:00:00+00');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, mandada_at, origen_clave, movement_id, parte) values
    (v_e, v_acc, v_k, '2026-11', 54, 2, '00001', '1', 'Gestoría mensual (prueba)', 100.00, 121.00, 'mandada', 'Prueba', timestamptz '2026-11-30 18:24:44+00', v_k, v_mov, 'decision'),
    (v_e, v_acc, v_k || ':l2', '2026-11', 54, 3, '0008', '1', 'Laboral (prueba)', 160.00, 193.60, 'mandada', 'Prueba', timestamptz '2026-11-30 18:24:44+00', v_k, v_mov, 'decision'),
    (v_e, v_acc, v_k || ':l3', '2026-11', 54, 4, '0016', '3', 'Contasimple (prueba)', 20.00, 24.20, 'mandada', 'Prueba', timestamptz '2026-11-30 18:24:44+00', v_k, v_mov, 'decision');
  -- Sus revisiones de la serie 1 y la 3, «bien» (como en producción): las que no haya puesto ya el disparador al mandar.
  insert into public.conta_factura_revision (account_id, company_id, mes, serie, cliente, total, estado, frase, quien, at)
  select v_acc, v_e, date '2026-11-01', x.serie, 54, x.total, 'bien', null, 'Prueba A17b', timestamptz '2026-12-01 04:47:12+00'
    from (values ('1', 314.60), ('3', 24.20)) x(serie, total)
   where not exists (select 1 from public.conta_factura_revision r where r.company_id = v_e and r.mes = date '2026-11-01' and r.serie = x.serie and r.cliente = 54 and r.sustituido_at is null);
  -- Del 01/12, como en producción (las que puso el disparador llevan la hora de esta transacción).
  update public.conta_factura_revision set at = timestamptz '2026-12-01 04:47:12+00' where company_id = v_e and cliente = 54 and sustituido_at is null;
  if (select count(*) from public.conta_factura_revision where company_id = v_e and cliente = 54 and sustituido_at is null and estado = 'bien') <> 2 then
    raise exception 'PRUEBA A17b · 0: el 54 no tiene sus dos revisiones vivas «bien».'; end if;
  -- El visto bueno de la serie 1 (para «Emitir» en seco): una factura de 314,60 €.
  insert into public.conta_factura_visto_bueno (account_id, company_id, mes, serie, total, facturas, quien) values (v_acc, v_e, date '2026-11-01', '1', 314.60, 1, 'Prueba A17b');
  raise notice 'PRUEBA A17b · 0: como en producción el 03/12, con datos inventados';
end $$;
create temp table _foto on commit drop as select * from pg_temp.foto();

-- 2 · Antes, como a1.
set local role authenticated;
select pg_temp.como_a1();
do $$
declare r jsonb := pg_temp.rel(); s jsonb := pg_temp.cs(); c jsonb;
begin
  insert into _a17b values ('antes', jsonb_build_object('cobrado', r->'cobrado_cent', 'nueva', r->'con_factura_nueva_cent', 'existente', r->'con_factura_existente_cent',
                                                        'pendiente', r->'pendiente_cent', 'suplidos', r->'suplido_recibido_cent')::text);
  if (s->>'n')::int <> 1 or (s->>'cent')::bigint <> 2420 or s->'facturas'->0->>'cliente' <> '54' then
    raise exception 'PRUEBA A17b · 2: antes, Contasimple no lleva la factura del 54 de 24,20 € (%).', s; end if;
  select y into c from jsonb_array_elements(r->'cobros') y where y->>'clave' = 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931';
  if c->>'donde' <> 'nueva' or (c->>'nueva_cent')::bigint <> 33880 or (c->>'existente_cent')::bigint <> 0
     or (r->>'diferencia_cent')::bigint <> 0 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA A17b · 2: antes, el cobro no va entero a factura nueva o no cuadra (%; %).', c, r->>'frase'; end if;
  raise notice 'PRUEBA A17b · 2: antes, Contasimple lleva la factura del 54 (24,20 €) y los 338,80 € van a factura nueva; cuadra. OK';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('folvy.cuenta_activa', '', true);

-- 3 · La guarda: con la 3/123 de otro cliente, PARA y no toca nada.
update public.conta_cegid_factura set cliente = 55 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and serie = '3' and codigo = 123;
savepoint guarda;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261203T1010_a17b_contasimple_54.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
\if :guarda_fallo
\echo 'PRUEBA A17b · 3: con la 3/123 de otro cliente, la 1010 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A17b · 3: con la 3/123 de otro cliente, la 1010 no ha parado.'; end $$;
\endif
update public.conta_cegid_factura set cliente = 54 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and serie = '3' and codigo = 123;
do $$ begin
  if exists ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) then
    raise exception 'PRUEBA A17b · 3: la guarda ha dejado algo escrito.'; end if;
end $$;

-- 4 · La 1010.
\i supabase/migrations/20261203T1010_a17b_contasimple_54.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
begin
  if (select count(*) from public.conta_factura_correccion where company_id = v_e) <> 1
     or not exists (select 1 from public.conta_factura_correccion where company_id = v_e and mes = date '2026-11-01' and cliente = 54 and serie = '3'
                      and clave = 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931:l3' and tipo = 'no_se_factura'
                      and datos = jsonb_build_object('motivo', 'ya_facturado', 'factura', '2026/3/123') and quien_id is null and deshecho_at is null) then
    raise exception 'PRUEBA A17b · 4: la corrección no es la de pantalla.'; end if;
  if (select count(*) from public.conta_factura_revision where company_id = v_e and mes = date '2026-11-01' and serie = '3' and cliente = 54 and sustituido_at is null) <> 1
     or exists (select 1 from public.conta_factura_revision where company_id = v_e and mes = date '2026-11-01' and serie = '3' and cliente = 54 and sustituido_at is null and estado <> 'bien') then
    raise exception 'PRUEBA A17b · 4: la factura de la serie 3 del 54 no queda con una sola revisión viva «bien».'; end if;
  insert into _a17b select 'rev3', coalesce(por_decision, 'la de antes (' || quien || ')') from public.conta_factura_revision
   where company_id = v_e and mes = date '2026-11-01' and serie = '3' and cliente = 54 and sustituido_at is null;
  if exists (select * from pg_temp.foto() a where a.t not in ('corr', 'rev') except select * from _foto where t not in ('corr', 'rev'))
     or exists (select * from _foto where t not in ('corr', 'rev') except select * from pg_temp.foto() a where a.t not in ('corr', 'rev')) then
    raise exception 'PRUEBA A17b · 4: la 1010 ha tocado algo más que la corrección y la revisión (líneas mandadas, decisiones, facturas o pendientes).'; end if;
  raise notice 'PRUEBA A17b · 4: una corrección «ya facturado · 2026/3/123»; lo mandado, igual; la revisión de la serie 3 del 54, viva y «bien»: %. OK', (select v from _a17b where k = 'rev3');
end $$;

-- 5 · Después, como a1.
set local role authenticated;
select pg_temp.como_a1();
do $$
declare r jsonb := pg_temp.rel(); s jsonb := pg_temp.cs(); c jsonb; a jsonb := (select v::jsonb from _a17b where k = 'antes'); k jsonb;
begin
  if (s->>'n')::int <> 0 or (s->>'cent')::bigint <> 0 or jsonb_array_length(s->'fuera') <> 0 then
    raise exception 'PRUEBA A17b · 5: Contasimple sigue llevando algo del 54 (%).', s; end if;
  if r->'cobrado_cent' <> a->'cobrado' or r->'suplido_recibido_cent' <> a->'suplidos' or r->'pendiente_cent' <> a->'pendiente'
     or (r->>'con_factura_nueva_cent')::bigint <> (a->>'nueva')::bigint - 2420 or (r->>'con_factura_existente_cent')::bigint <> (a->>'existente')::bigint + 2420
     or (r->>'diferencia_cent')::bigint <> 0 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA A17b · 5: el cuadre no es el esperado (antes %, ahora %).', a, r->>'frase'; end if;
  select y into c from jsonb_array_elements(r->'cobros') y where y->>'clave' = 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931';
  if (c->>'nueva_cent')::bigint <> 31460 or (c->>'existente_cent')::bigint <> 2420
     or not exists (select 1 from jsonb_array_elements(c->'partes') p where p->>'que' = 'existente' and p->>'factura' = '2026/3/123' and (p->>'cent')::bigint = 2420)
     or exists (select 1 from jsonb_array_elements(c->'partes') p where p->>'que' = 'nueva' and p->>'serie' = '3') then
    raise exception 'PRUEBA A17b · 5: el cobro no da 314,60 € nuevos y 24,20 € de la 2026/3/123 (%).', c; end if;
  -- «Emitir» en seco: la factura del 54 de la serie 1, como la arma la pantalla (sus dos líneas, 314,60 €).
  k := public.conta_qbo_comprobar('58e574ec-012a-4483-9f5b-3501cc023ba4', '2026-11', '1', jsonb_build_array(jsonb_build_object(
         'cliente', 54, 'nombre', 'Cliente de prueba A17b, S.L.', 'total_cent', 31460,
         'cobros', jsonb_build_array('mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931:l2'),
         'lineas', jsonb_build_array(jsonb_build_object('concepto', 'Gestoría mensual · octubre', 'base_cent', 10000, 'iva_cent', 2100),
                                     jsonb_build_object('concepto', 'Laboral · octubre', 'base_cent', 16000, 'iva_cent', 3360)),
         'suplidos', '[]'::jsonb,
         'pdf', jsonb_build_object('filas', jsonb_build_array(
                   jsonb_build_object('tipo', 'linea', 'nombre', 'Gestoría mensual', 'mes', 'octubre', 'explicacion', null, 'cantidad', 1, 'precioCent', 10000, 'importeCent', 10000),
                   jsonb_build_object('tipo', 'linea', 'nombre', 'Laboral', 'mes', 'octubre', 'explicacion', null, 'cantidad', 1, 'precioCent', 16000, 'importeCent', 16000)),
                 'pago', jsonb_build_object('forma', 'Transferencia bancaria', 'detalle', null), 'pagado', null))), '[]'::jsonb, 'Prueba A17b');
  if not coalesce((k->>'ok')::boolean, false) then raise exception 'PRUEBA A17b · 5: «Emitir» en seco no pasa con la factura del 54 de 314,60 € (%).', k; end if;
  raise notice 'PRUEBA A17b · 5: Contasimple sin la del 54; 314,60 € nuevos y 24,20 € a la 2026/3/123; lo cobrado igual; cuadra con diferencia 0; «Emitir» en seco pasa (%). OK', k->>'frase';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('folvy.cuenta_activa', '', true);

-- 6 · Otra vez: PARA (ya hay corrección).
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261203T1010_a17b_contasimple_54.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'PRUEBA A17b · 6: otra vez, la 1010 para (ya hay corrección) y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A17b · 6: la 1010 se ha aplicado dos veces.'; end $$;
\endif

-- 7 · La vuelta atrás: todo EXACTAMENTE como en el paso 0.
\i supabase/vuelta-atras/20261203T1010_a17b_contasimple_54.down.sql
do $$
declare v_n int;
begin
  select count(*) into v_n from ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) d;
  if v_n <> 0 then raise exception 'PRUEBA A17b · 7: después de la vuelta atrás, % filas no son como antes.', v_n; end if;
  raise notice 'PRUEBA A17b · 7: la vuelta atrás lo deja todo exactamente como estaba, fila a fila. OK';
end $$;

rollback;

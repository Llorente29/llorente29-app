-- supabase/staging/sql/20261130_r23l_cobros_qbo_prueba.sql
--
-- SOLO STAGING. Prueba del R23l · tanda 1: la 20261130T2110 (lo que un cobro paga de cada factura que ya existe), que el
-- ensayo de staging pone delante en la misma sesión, y la 20261130T2111 (las respuestas de QBO sobre los cobros de
-- noviembre), con \i aquí dentro. Todo en una transacción con ROLLBACK: staging no cambia. Con todo INVENTADO (T11).
--   A · La relación del mes con partes, en la primera empresa de la cuenta A con plan contable, en 2031-11, como a1:
--     1. Antes: dos cobros del banco sin decisión: pendientes; cuadra.
--     2. Uno paga dos facturas que ya existen (100,00 de la 1/5001 y 50,00 de la 3/5002): sale en las dos, cada una con lo
--        suyo; el otro paga 79,00 a cuenta de la 1/5003 y 121,00 van en su línea nueva (mandada): nueva + existente. Lo
--        cobrado no cambia y cuadra al céntimo. La 1/5003 ya no se propone a otro cobro.
--   B · La 2111, en la cuenta y la empresa de QBO creadas DENTRO de la transacción con los ids que nombra, con fichas,
--       clientes y facturas de Cegid, cobros del banco y pendientes inventados, como estaban en producción el 30/11:
--     3. Sin la empresa de QBO, no hace nada.
--     4. La guarda: con una factura de Cegid de otro total, PARA sin tocar nada.
--     5. La 2111: 2 códigos, 12 decisiones (con las dos partes de la del 13/11) y 12 fuera de Pendientes.
--     6. Otra vez: PARA (ya hay decisión) sin tocar nada.
--     7. La vuelta atrás de la 2111 (con un cobro mandado, PARA; sin él, todo EXACTAMENTE como en el paso 0, fila a fila) y
--        la de la 2110 (con partes, PARA; sin ellas, la relación del R23k y fuera la tabla).
-- A lee la relación como a1 («set local role authenticated»). En B, sin usuario: la 2111 es un cambio de datos que se
-- aplica una vez, como la tanda (no crea ninguna función que llame un usuario).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA R23l: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_banco_decision_parte') is null then raise exception 'PRUEBA R23l · 0: falta la 20261130T2110 delante.'; end if;
end $$;
set local statement_timeout = '300s';
create temp table _r23l (k text primary key, v text) on commit drop;
grant all on _r23l to authenticated;

create function pg_temp.para(sql text, como text) returns boolean language plpgsql as $$
begin
  begin execute sql; exception when others then
    if sqlerrm not like como then raise notice 'PRUEBA R23l · dijo: %', sqlerrm; end if;
    return sqlerrm like como;
  end;
  return false;
end $$;
create function pg_temp.rel() returns jsonb language sql as $$
  select public.conta_qbo_relacion_del_mes((select v::uuid from _r23l where k = 'empresa'), '2031-11-01')
$$;
grant execute on function pg_temp.rel() to authenticated;

-- ══ A · La relación con partes ══════════════════════════════════════════════════════════════════════════════════════════
do $$
declare
  v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_plan text; v_ta uuid; v_st uuid; v_p uuid; v_m1 uuid; v_m2 uuid;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc and exists (select 1 from public.company_account a where a.company_id = c.id) order by c.created_at limit 1;
  if v_e is null then
    select id into v_e from public.company where account_id = v_acc order by created_at limit 1;
    select plan into v_plan from public.pgc_account where plan = 'pymes' limit 1;
    insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
    values (v_acc, v_e, v_plan, '57200000', '572', 'Bancos (prueba R23l)', 'own', 'manual', 'Prueba R23l');
  end if;
  insert into _r23l values ('empresa', v_e::text);
  delete from public.conta_cegid_incidencia where company_id = v_e and mes = '2031-11';
  delete from public.conta_gc_cobro where company_id = v_e and fecha >= '2031-11-01' and fecha < '2031-12-01';
  delete from public.conta_banco_cobro where company_id = v_e and mes = '2031-11-01';
  delete from public.conta_banco_cobro_tarjeta where company_id = v_e and pagado_en >= '2031-10-31' and pagado_en < '2031-12-01';
  delete from public.conta_cegid_factura where company_id = v_e and ejercicio = 2031;
  delete from public.conta_factura_pendiente where company_id = v_e and (mes >= '2031-01-01' or resuelto_mes >= '2031-01-01');
  insert into public.party (account_id, name, tax_id) values (v_acc, 'Cliente R23l 941', 'B00000941') returning id into v_p;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente) values (v_e, v_p, v_acc, 941);
  insert into public.treasury_account (account_id, company_id, kind, name) values (v_acc, v_e, 'cash', 'Caja (prueba R23l)') returning id into v_ta;
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (v_acc, v_e, v_ta, 'fichero', 'csv', '2031-11-01', '2031-11-30', 2, 2, 0, 'sin_saldo', 'Prueba R23l') returning id into v_st;
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
  values (v_acc, v_e, v_ta, v_st, '2031-11-13', '2031-11-13', 150.00, 'pr23l-1', 'pr23l-1') returning id into v_m1;
  insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
  values (v_acc, v_e, v_ta, v_st, '2031-11-25', '2031-11-25', 200.00, 'pr23l-2', 'pr23l-2') returning id into v_m2;
  insert into _r23l values ('m1', 'mov:' || v_m1), ('m2', 'mov:' || v_m2);
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id) values
    (v_m1, v_acc, v_e, '2031-11-13', 150.00, 'traspaso', 'sin_cliente', 'Prueba R23l', '2031-11-01', 'prueba', null),
    (v_m2, v_acc, v_e, '2031-11-25', 200.00, 'transferencia', 'casado', 'Prueba R23l', '2031-11-01', 'prueba', v_p);
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, fecha_cegid, base, iva, total) values
    (v_e, v_acc, 2031, '1', 5001, 941, 20311014, 82.64, 17.36, 100.00),
    (v_e, v_acc, 2031, '3', 5002, 941, 20311014, 41.32, 8.68, 50.00),
    (v_e, v_acc, 2031, '1', 5003, 941, 20311002, 65.29, 13.71, 79.00);
end $$;

-- 1 · Antes (como a1)
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare r jsonb := pg_temp.rel();
begin
  if (r->>'cobrado_cent')::bigint <> 35000 or (r->>'pendiente_cent')::bigint <> 35000 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA R23l · 1: antes no es como se espera (%).', r->>'frase'; end if;
  raise notice 'PRUEBA R23l · 1: antes, %. OK', r->>'frase';
end $$;
reset role;

-- 2 · Con partes
do $$
declare v_e uuid := (select v::uuid from _r23l where k = 'empresa'); v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  m1 text := (select v from _r23l where k = 'm1'); m2 text := (select v from _r23l where k = 'm2'); r jsonb; c jsonb;
begin
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, cliente, factura, quien) values (v_e, v_acc, m1, 'paga_factura', 941, '1/5001', 'Prueba R23l');
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, quien) values (v_e, v_acc, m2, 'facturar', '00001', 941, 'Gestoría de prueba', 'Prueba R23l');
  insert into public.conta_banco_decision_parte (company_id, clave, factura, cent, account_id, quien) values
    (v_e, m1, '1/5001', 10000, v_acc, 'Prueba R23l'), (v_e, m1, '3/5002', 5000, v_acc, 'Prueba R23l'), (v_e, m2, '1/5003', 7900, v_acc, 'Prueba R23l');
  insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, origen_clave, parte)
  values (v_e, v_acc, m2, '2031-11', 941, 11, '00001', '1', 'Gestoría de prueba', 100, 121, 'mandada', 'Prueba R23l', m2, 'decision');
end $$;
set local role authenticated;
do $$
declare m1 text := (select v from _r23l where k = 'm1'); m2 text := (select v from _r23l where k = 'm2'); r jsonb; c jsonb;
begin
  r := pg_temp.rel();
  if (r->>'cobrado_cent')::bigint <> 35000 or (r->>'con_factura_nueva_cent')::bigint <> 12100 or (r->>'con_factura_existente_cent')::bigint <> 22900
     or (r->>'pendiente_cent')::bigint <> 0 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA R23l · 2: con partes no cuadra como se espera (%).', r->>'frase'; end if;
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'clave' = m1;
  if c->>'donde' <> 'existente' or jsonb_array_length(c->'partes') <> 2
     or (select string_agg((p->>'factura') || '=' || (p->>'cent'), ' ' order by p->>'factura') from jsonb_array_elements(c->'partes') p) <> '2031/1/5001=10000 2031/3/5002=5000' then
    raise exception 'PRUEBA R23l · 2: el que paga dos facturas no sale en las dos con lo suyo (%).', c; end if;
  select x into c from jsonb_array_elements(r->'cobros') x where x->>'clave' = m2;
  if c->>'donde' <> 'varias' or (c->>'nueva_cent')::int <> 12100 or (c->>'existente_cent')::int <> 7900
     or not exists (select 1 from jsonb_array_elements(c->'partes') p where p->>'factura' = '2031/1/5003' and (p->>'cent')::int = 7900) then
    raise exception 'PRUEBA R23l · 2: el que paga a cuenta y el resto nuevo no sale así (%).', c; end if;
  raise notice 'PRUEBA R23l · 2: %; dos facturas con lo suyo, y a cuenta + nueva. OK', r->>'frase';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ══ B · La 2111 ═════════════════════════════════════════════════════════════════════════════════════════════════════════
-- 3 · Sin la empresa de QBO, nada.
create temp table _cuenta3 on commit drop as
select (select count(*) from public.conta_banco_decision) d, (select count(*) from public.conta_cobro_cliente) cc, (select count(*) from public.conta_cegid_atado) at;
\i supabase/migrations/20261130T2111_r23l_cobros_qbo_noviembre.sql
do $$ begin
  if (select d from _cuenta3) <> (select count(*) from public.conta_banco_decision) or (select cc from _cuenta3) <> (select count(*) from public.conta_cobro_cliente)
     or (select at from _cuenta3) <> (select count(*) from public.conta_cegid_atado) then
    raise exception 'PRUEBA R23l · 3: la 2111 ha escrito algo sin la empresa de QBO.';
  end if;
  raise notice 'PRUEBA R23l · 3: sin la empresa de QBO, la 2111 no hace nada. OK';
end $$;

-- 0 · Como en producción el 30/11, con datos inventados.
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_ta uuid; v_st uuid; r record; v_p uuid;
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba R23l', 'prueba-r23l-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name) values (v_e, v_acc, 'Empresa de prueba R23l');
  insert into public.treasury_account (account_id, company_id, kind, name) values (v_acc, v_e, 'cash', 'Caja (prueba R23l)') returning id into v_ta;
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (v_acc, v_e, v_ta, 'fichero', 'csv', '2026-11-01', '2026-11-30', 12, 12, 0, 'sin_saldo', 'Prueba R23l') returning id into v_st;
  -- Los clientes de Cegid (NIF inventados) y, menos 389, 54 y 1259 (pagan facturas que ya existen), su ficha con su código.
  for r in select * from (values (1259, 'X0001259A'), (389, 'B00000389'), (54, 'B00000054'), (1266, 'B00001266'), (1272, 'B00001272'), (536, 'X0000536A'),
      (821, 'X0000821A'), (1271, 'X0001271A'), (897, 'X0000897A'), (726, 'X0000726A'), (195, 'X0000195A'), (770, 'X0000770A')) x(codigo, nif) loop
    insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values (v_e, v_acc, r.codigo, 'Cliente de prueba ' || r.codigo, r.nif);
    if r.codigo in (1266, 1272, 536, 821, 1271, 897, 770) then
      insert into public.party (account_id, name, tax_id) values (v_acc, 'Ficha de prueba ' || r.codigo, r.nif) returning id into v_p;
      insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, updated_at, updated_by_name) values (v_e, v_p, v_acc, r.codigo, timestamptz '2026-11-20 10:00:00+00', 'Prueba');
    end if;
  end loop;
  -- Las dos fichas que se atan: la del 195 con su fila sin código (como en producción); la del 726, sin fila.
  insert into public.party (id, account_id, name, tax_id) values ('88b0db26-418d-4efe-8af4-4ee27af75276', v_acc, 'Ficha de prueba 195', 'X0000195A'),
                                                                 ('b5961a44-6230-418a-9ef4-68c260cfcdb6', v_acc, 'Ficha de prueba 726', 'X0000726A');
  -- En Cegid, el NIF con espacios y en minúsculas (como viene a veces): se compara limpio.
  update public.conta_cegid_cliente set nif = ' x0000195a' where company_id = v_e and codigo = 195;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, forma_cobro, gc_cliente_id, gc_casado_por, updated_at, updated_by_name)
  values (v_e, '88b0db26-418d-4efe-8af4-4ee27af75276', v_acc, 'gocardless', 'CU0000PRUEBA1', 'correo', timestamptz '2026-11-21 09:30:00+00', 'GoCardless');
  -- Las facturas de Cegid.
  insert into public.conta_cegid_factura (company_id, account_id, ejercicio, serie, codigo, cliente, fecha_cegid, base, iva, total) values
    (v_e, v_acc, 2026, '1', 2742, 1259, 20261105, 295, 61.95, 356.95), (v_e, v_acc, 2026, '1', 2516, 389, 20261002, 200, 42, 611.38),
    (v_e, v_acc, 2026, '1', 2534,   54, 20261014, 260, 54.60, 314.60), (v_e, v_acc, 2026, '3', 123,   54, 20261014, 20, 4.20, 24.20);
  -- Los cobros del banco y sus pendientes.
  for r in select * from (values
      ('fc696dc7-319d-4393-801a-9a661468c49e'::uuid, 356.95), ('eed59c96-83b1-44f8-94e8-27af2d752b5b', 211.38), ('d026732c-0bdf-49ed-a3ab-9b8ccef46931', 338.80),
      ('b4db245c-f639-49a1-bf90-b5addae797ef', 284.00), ('fe04ab8e-3dce-4852-83c9-7a30e3cb451d', 242.00), ('489b6504-c321-4dc2-9519-99f5dca5eca9', 242.00),
      ('df086ac2-5153-4a8d-9101-20ef7ad2c581', 121.00), ('5c44f47a-641f-41b1-901b-01652e688245', 84.70), ('8bb21f5e-bf7a-4c17-a431-1f1047376695', 60.00),
      ('524c9f76-5b3b-4829-930a-f52392154d50', 72.60), ('a3134aa9-1683-4366-97ff-1acf6e82e4c9', 53.00), ('e1fde866-2d9f-401e-bff1-76ea1279e6c6', 18.15)) x(mov, imp) loop
    insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
    values (r.mov, v_acc, v_e, v_ta, v_st, '2026-11-12', '2026-11-12', r.imp, 'pr23l-' || r.mov, 'pr23l-' || r.mov);
    insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor, party_id)
    values (r.mov, v_acc, v_e, '2026-11-12', r.imp, 'transferencia', 'sin_cliente', 'Prueba R23l', '2026-11-01', 'prueba', null);
    insert into public.conta_factura_pendiente (account_id, company_id, clave, tipo, mes, cliente, importe, motivo, dejado_por, dejado_at)
    values (v_acc, v_e, 'mov:' || r.mov, 'no_se_sabe_quien', '2026-11-01', null, r.imp, 'Prueba R23l: quedó fuera de lo mandado.', 'Prueba', timestamptz '2026-11-27 22:59:00+00');
  end loop;
end $$;

-- La huella de todo lo que toca la 2111, fila a fila (para la vuelta atrás exacta).
create function pg_temp.huella() returns text language sql as $$
  select md5(concat_ws('#',
    (select string_agg(to_jsonb(c)::text, '|' order by c.party_id) from public.conta_cobro_cliente c where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select string_agg(to_jsonb(p)::text, '|' order by p.id) from public.conta_factura_pendiente p where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select count(*)::text from public.conta_banco_decision d where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select count(*)::text from public.conta_banco_decision_parte d where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
    (select count(*)::text from public.conta_cegid_atado a where a.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4')))
$$;
insert into _r23l select 'huella0', pg_temp.huella();

-- 4 · La guarda: una factura de Cegid que no es como se midió → PARA sin tocar nada.
update public.conta_cegid_factura set total = 611.39 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and serie = '1' and codigo = 2516;
savepoint antes_de_la_guarda;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261130T2111_r23l_cobros_qbo_noviembre.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint antes_de_la_guarda;
\if :guarda_fallo
\echo 'PRUEBA R23l · 4: la 2111 ha parado.'
\else
do $$ begin raise exception 'PRUEBA R23l · 4: con la factura cambiada, la 2111 no ha parado.'; end $$;
\endif
do $$ begin
  if pg_temp.huella() <> (select v from _r23l where k = 'huella0') then raise exception 'PRUEBA R23l · 4: la guarda ha dejado algo escrito.'; end if;
  if exists (select 1 from public.conta_banco_decision where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then raise exception 'PRUEBA R23l · 4: con la factura cambiada, la 2111 no ha parado.'; end if;
  raise notice 'PRUEBA R23l · 4: con una factura de Cegid de otro total, la 2111 PARA sin tocar nada. OK';
end $$;
update public.conta_cegid_factura set total = 611.38 where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and serie = '1' and codigo = 2516;

-- 5 · La 2111.
\i supabase/migrations/20261130T2111_r23l_cobros_qbo_noviembre.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; c jsonb;
begin
  if (select count(*) from public.conta_banco_decision where company_id = v_e and quien = 'QBO vía Julio (30/11, R23l)') <> 12 then raise exception 'PRUEBA R23l · 5: no hay 12 decisiones.'; end if;
  if (select string_agg(factura || '=' || cent, ' ' order by factura) from public.conta_banco_decision_parte where company_id = v_e) <> '1/2534=31460 3/123=2420' then
    raise exception 'PRUEBA R23l · 5: las partes del 13/11 no son 1/2534 y 3/123.'; end if;
  if (select count(*) from public.conta_factura_pendiente where company_id = v_e and resuelto_mes = '2026-11-01' and resuelto_at is not null) <> 12 then raise exception 'PRUEBA R23l · 5: no salen los 12 de Pendientes.'; end if;
  if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = '88b0db26-418d-4efe-8af4-4ee27af75276' and codigo_cliente = 195 and gc_cliente_id = 'CU0000PRUEBA1')
     or not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = 'b5961a44-6230-418a-9ef4-68c260cfcdb6' and codigo_cliente = 726) then
    raise exception 'PRUEBA R23l · 5: las dos fichas no tienen su código.'; end if;
  if (select count(*) from public.conta_cegid_atado where company_id = v_e and quien = 'QBO vía Julio (30/11, R23l)') <> 2 then raise exception 'PRUEBA R23l · 5: no hay 2 apuntes de «Atar al N».'; end if;
  select antes into c from public.conta_banco_decision where company_id = v_e and clave = 'mov:a3134aa9-1683-4366-97ff-1acf6e82e4c9';
  if c->>'ficha_party' <> '88b0db26-418d-4efe-8af4-4ee27af75276' or c->'ficha_antes'->>'gc_cliente_id' <> 'CU0000PRUEBA1' then raise exception 'PRUEBA R23l · 5: no guarda la ficha de antes del 195 (%).', c; end if;
  select antes into c from public.conta_banco_decision where company_id = v_e and clave = 'mov:524c9f76-5b3b-4829-930a-f52392154d50';
  if c->>'ficha_party' <> 'b5961a44-6230-418a-9ef4-68c260cfcdb6' or jsonb_typeof(c->'ficha_antes') <> 'null' then raise exception 'PRUEBA R23l · 5: no guarda que el 726 no tenía fila (%).', c; end if;
  raise notice 'PRUEBA R23l · 5: 2 códigos, 12 decisiones, las 2 partes y 12 fuera de Pendientes. OK';
end $$;
insert into _r23l select 'huella5', pg_temp.huella();

-- 6 · Otra vez: PARA sin tocar nada.
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261130T2111_r23l_cobros_qbo_noviembre.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'PRUEBA R23l · 6: la 2111 ha parado.'
\else
do $$ begin raise exception 'PRUEBA R23l · 6: la 2111 se ha aplicado dos veces.'; end $$;
\endif
do $$ begin
  if pg_temp.huella() <> (select v from _r23l where k = 'huella5') then raise exception 'PRUEBA R23l · 6: la segunda vez ha cambiado algo.'; end if;
  raise notice 'PRUEBA R23l · 6: otra vez, PARA sin tocar nada. OK';
end $$;

-- 7 · Las vueltas atrás.
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, concepto, serie, texto, base, total, estado, mandada_por, origen_clave, parte)
values ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'f4e8032d-510a-4e57-914c-4b67732d8655', 'mov:b4db245c-f639-49a1-bf90-b5addae797ef', '2026-11', 1266, '00001', '1',
        'Prueba', 234.71, 284.00, 'mandando', 'Prueba R23l', 'mov:b4db245c-f639-49a1-bf90-b5addae797ef', 'decision');
savepoint con_mandado;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261130T2111_r23l_cobros_qbo_noviembre.down.sql
\set mandado_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint con_mandado;
\if :mandado_fallo
\echo 'PRUEBA R23l · 7: con un cobro mandado, la vuelta atrás ha parado.'
\else
do $$ begin raise exception 'PRUEBA R23l · 7: con un cobro mandado, la vuelta atrás no ha parado.'; end $$;
\endif
do $$ begin
  if pg_temp.huella() <> (select v from _r23l where k = 'huella5') then raise exception 'PRUEBA R23l · 7: con un cobro mandado, la vuelta atrás ha tocado algo.'; end if;
  raise notice 'PRUEBA R23l · 7: con un cobro ya mandado, la vuelta atrás de la 2111 PARA. OK';
end $$;
delete from public.conta_cegid_incidencia where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and mandada_por = 'Prueba R23l';
\i supabase/vuelta-atras/20261130T2111_r23l_cobros_qbo_noviembre.down.sql
do $$ begin
  if pg_temp.huella() <> (select v from _r23l where k = 'huella0') then raise exception 'PRUEBA R23l · 7: la vuelta atrás de la 2111 no lo deja exactamente como en el paso 0.'; end if;
  raise notice 'PRUEBA R23l · 7: la vuelta atrás de la 2111 lo deja EXACTAMENTE como estaba, fila a fila. OK';
end $$;
-- La de la 2110: con partes (las de A), PARA; sin ellas, la relación del R23k y fuera la tabla.
savepoint con_partes;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261130T2110_r23l_decision_partes.down.sql
\set partes_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint con_partes;
\if :partes_fallo
\echo 'PRUEBA R23l · 7: con partes, la vuelta atrás de la 2110 ha parado.'
\else
do $$ begin raise exception 'PRUEBA R23l · 7: con partes, la vuelta atrás de la 2110 no ha parado.'; end $$;
\endif
do $$ begin
  if to_regclass('public.conta_banco_decision_parte') is null then raise exception 'PRUEBA R23l · 7: con partes, la vuelta atrás de la 2110 ha quitado la tabla.'; end if;
end $$;
delete from public.conta_banco_decision_parte;
\i supabase/vuelta-atras/20261130T2110_r23l_decision_partes.down.sql
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$ begin
  if to_regclass('public.conta_banco_decision_parte') is not null then raise exception 'PRUEBA R23l · 7: la tabla de las partes sigue.'; end if;
  if (pg_temp.rel()->>'cuadra')::boolean is not true then raise exception 'PRUEBA R23l · 7: con la relación del R23k, el mes de A no cuadra.'; end if;
  raise notice 'PRUEBA R23l · 7: la vuelta atrás de la 2110 para con partes y, sin ellas, deja la relación del R23k. OK';
end $$;
reset role;

rollback;

-- supabase/staging/sql/20261209_a20d_cobro_874_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261209T0400 (A20d · el traspaso de 86,80 € del 29/11, al 874 en una línea partida como Cegid; las
-- fichas del 874 y del 1273, atadas), con \i dentro de la transacción y ROLLBACK: staging no cambia. La 0400 solo actúa en la
-- empresa de QBO; aquí, DENTRO de la transacción, se crean la cuenta y la empresa con esos ids y, en ellas, las dos fichas (con
-- los ids que nombra la 0400: la del 874 con ficha de cobro solo en la otra empresa, la del 1273 con ficha de cobro en QBO sin
-- código), los dos cobros del banco «sin cliente», las decisiones de Julio (874 · 00010 sin línea; 1273 en 4 líneas), sus
-- pendientes resueltos y lo leído de Cegid, INVENTADOS (T11: nombres y NIF de prueba), con las claves, los códigos y los
-- números que nombra la 0400, como estaban en producción el 03/12. Con a1 de administrador de esa cuenta (solo aquí), para leer
-- la relación como un usuario.
--
--   1. Sin la empresa de QBO, la 0400 no hace nada.
--   2. Antes (como a1): los dos cobros, en «pendiente» con el 874 y el 1273; cuadra.
--   3. La guarda: con el código 874 ya en otra ficha, PARA sin tocar nada; con el NIF de la ficha del 874 distinto del de Cegid,
--      también.
--   4. La 0400: la línea 1 × 71,7355 = 86,80 € (00010, «Servicios contables mes de octubre 2026») en la decisión del 874, que
--      sigue siendo la de Julio con su texto; las dos fichas atadas «a mano»; los dos cobros, de su ficha por decisión de una
--      persona; las 4 líneas del 1273, los pendientes y lo demás, igual.
--   5. Después (como a1): lo cobrado, lo pendiente y la diferencia no cambian; los dos cobros, con su cliente; cuadra.
--   6. Otra vez: PARA (los cobros ya son de su ficha) sin tocar nada.
--   7. La vuelta atrás: con un cobro mandado, PARA; sin él, todo EXACTAMENTE como en el paso 0, fila a fila.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A20d: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _a20d (k text primary key, v text) on commit drop;
grant all on _a20d to authenticated;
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
  union all select 'inc', id::text, to_jsonb(i)::text from public.conta_cegid_incidencia i where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'pend', id::text, to_jsonb(p)::text from public.conta_factura_pendiente p where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all select 'party', id::text, to_jsonb(p)::text from public.party p where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
$$;

-- 1 · Sin la empresa de QBO, nada.
create temp table _cuenta1 on commit drop as select (select count(*) from public.conta_banco_decision_linea) l, (select count(*) from public.conta_cobro_cliente) c;
\i supabase/migrations/20261209T0400_a20d_cobro_874.sql
do $$ begin
  if (select l from _cuenta1) <> (select count(*) from public.conta_banco_decision_linea) or (select c from _cuenta1) <> (select count(*) from public.conta_cobro_cliente)
     or exists (select 1 from public.conta_respaldo_a20d) then
    raise exception 'PRUEBA A20d · 1: la 0400 ha escrito algo sin la empresa de QBO.'; end if;
  raise notice 'PRUEBA A20d · 1: sin la empresa de QBO, la 0400 no hace nada. OK';
end $$;

-- 0 · Como en producción el 03/12, con datos inventados.
do $$
declare
  v_acc constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655'; v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_anny constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_mov constant uuid := 'b400ea61-00ca-461a-ad6e-9e58d135f4a0'; v_mov2 constant uuid := '11f66ee7-a01f-481f-8aae-63c772d1c089';
  v_p874 constant uuid := '0923e5ab-c247-4ed9-9318-dc7e1d68e6f1'; v_p1273 constant uuid := 'e9619c04-e050-4406-be2c-8cb36a4cf7a5';
  v_ta uuid; v_st uuid;
begin
  insert into public.accounts (id, name, slug) values (v_acc, 'Cuenta de prueba A20d', 'prueba-a20d-' || substr(md5(random()::text), 1, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (v_e, v_acc, 'Empresa de prueba A20d', 'B00000940');
  insert into public.company (id, account_id, legal_name, tax_id) values (v_anny, v_acc, 'Otra empresa de prueba A20d', 'B00000941');
  insert into public.user_profiles (user_id, account_id, role, active) values ('c01a0000-0000-4000-8000-0000000000a1', v_acc, 'admin', true);
  insert into public.treasury_account (account_id, company_id, kind, name) values (v_acc, v_e, 'cash', 'Banco (prueba A20d)') returning id into v_ta;
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (v_acc, v_e, v_ta, 'fichero', 'csv', '2026-11-01', '2026-11-30', 2, 2, 0, 'sin_saldo', 'Prueba A20d') returning id into v_st;
  -- Lo leído de Cegid: los clientes 874 y 1273 (con NIF inventados) y los conceptos 00010 y 0039.
  insert into public.conta_cegid_cliente (company_id, account_id, codigo, nombre_fiscal, nif) values
    (v_e, v_acc, 874, 'CLIENTE DE PRUEBA A20d 874', '00000874X'), (v_e, v_acc, 1273, 'CLIENTE DE PRUEBA A20d 1273', 'B00001273');
  insert into public.conta_cegid_concepto (company_id, account_id, codigo, descripcion) values
    (v_e, v_acc, '00010', 'SERVICIOS DE PRUEBA'), (v_e, v_acc, '0039', 'TRAMITES DE PRUEBA');
  -- La ficha del 874: su ficha de cobro solo en la otra empresa (código 1484). La del 1273: ficha de cobro en QBO, sin código.
  insert into public.party (id, account_id, name, tax_id) values (v_p874, v_acc, 'Ficha de prueba A20d 874', '00000874X');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, forma_cobro, updated_at, updated_by_name)
  values (v_anny, v_p874, v_acc, 1484, 'gocardless', timestamptz '2026-12-03 00:00:00+00', 'GoCardless');
  insert into public.party (id, account_id, name, tax_id) values (v_p1273, v_acc, 'Ficha de prueba A20d 1273', 'B00001273');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, forma_cobro, updated_at, updated_by_name)
  values (v_e, v_p1273, v_acc, null, 'gocardless', timestamptz '2026-12-01 00:00:00+00', 'GoCardless');
  -- Los dos cobros del banco, «sin cliente».
  insert into public.bank_movement (id, account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, fingerprint, soft_fingerprint)
  values (v_mov, v_acc, v_e, v_ta, v_st, '2026-11-29', '2026-11-29', 86.80, 'pa20d-' || v_mov, 'pa20d-' || v_mov),
         (v_mov2, v_acc, v_e, v_ta, v_st, '2026-11-28', '2026-11-28', 629.20, 'pa20d-' || v_mov2, 'pa20d-' || v_mov2);
  insert into public.conta_banco_cobro (movement_id, account_id, company_id, fecha, importe, via, estado, porque, mes, motor) values
    (v_mov, v_acc, v_e, '2026-11-29', 86.80, 'traspaso', 'sin_cliente', 'El concepto no dice quién paga', '2026-11-01', 'prueba'),
    (v_mov2, v_acc, v_e, '2026-11-28', 629.20, 'transferencia', 'sin_cliente', 'El concepto no dice quién paga', '2026-11-01', 'prueba');
  -- Las decisiones de Julio: el 874 con el 00010, sin texto ni línea; el 1273 en 4 líneas.
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, factura, quien) values
    (v_e, v_acc, 'mov:' || v_mov, 'facturar', '00010', 874, null, null, 'Persona de prueba'),
    (v_e, v_acc, 'mov:' || v_mov2, 'facturar', '0039', 1273, 'Trámite de prueba 1', null, 'Persona de prueba');
  insert into public.conta_banco_decision_linea (company_id, clave, n, concepto, texto, cent, account_id, quien, cantidad, precio, retencion) values
    (v_e, 'mov:' || v_mov2, 1, '0039', 'Trámite de prueba 1', 12100, v_acc, 'Persona de prueba', 1, 100, false),
    (v_e, 'mov:' || v_mov2, 2, '0039', 'Trámite de prueba 2', 18150, v_acc, 'Persona de prueba', 1, 150, false),
    (v_e, 'mov:' || v_mov2, 3, '0039', 'Trámite de prueba 3', 14520, v_acc, 'Persona de prueba', 1, 120, false),
    (v_e, 'mov:' || v_mov2, 4, '00010', 'Servicios de prueba', 18150, v_acc, 'Persona de prueba', 1, 150, false);
  -- Sus pendientes: uno deshecho y otro resuelto, cada uno.
  insert into public.conta_factura_pendiente (account_id, company_id, clave, tipo, mes, cliente, importe, motivo, dejado_por, dejado_at, deshecho_at, deshecho_por, resuelto_at, resuelto_por, resuelto_mes) values
    (v_acc, v_e, 'mov:' || v_mov, 'no_se_sabe_quien', '2026-11-01', null, 86.80, 'Prueba A20d.', 'Persona de prueba', timestamptz '2026-12-01 11:00+00', timestamptz '2026-12-03 02:00+00', 'Persona de prueba', null, null, null),
    (v_acc, v_e, 'mov:' || v_mov, 'no_se_sabe_quien', '2026-11-01', null, 86.80, 'Prueba A20d.', 'Persona de prueba', timestamptz '2026-12-03 02:00+00', null, null, timestamptz '2026-12-03 10:39+00', 'Persona de prueba', '2026-11-01'),
    (v_acc, v_e, 'mov:' || v_mov2, 'no_se_sabe_quien', '2026-11-01', null, 629.20, 'Prueba A20d.', 'Persona de prueba', timestamptz '2026-12-01 11:00+00', timestamptz '2026-12-03 02:00+00', 'Persona de prueba', null, null, null),
    (v_acc, v_e, 'mov:' || v_mov2, 'no_se_sabe_quien', '2026-11-01', null, 629.20, 'Prueba A20d.', 'Persona de prueba', timestamptz '2026-12-03 02:00+00', null, null, timestamptz '2026-12-03 13:28+00', 'Persona de prueba', '2026-11-01');
  raise notice 'PRUEBA A20d · 0: como en producción el 03/12, con datos inventados';
end $$;
create temp table _foto on commit drop as select * from pg_temp.foto();

-- 2 · Antes, como a1: los dos cobros, en «pendiente» con el 874 y el 1273; cuadra.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:f4e8032d-510a-4e57-914c-4b67732d8655', true);
do $$
declare r jsonb := pg_temp.rel(); c text;
begin
  insert into _a20d values ('antes', jsonb_build_object('cobrado', r->'cobrado_cent', 'nueva', r->'con_factura_nueva_cent', 'existente', r->'con_factura_existente_cent',
                                                        'pendiente', r->'pendiente_cent', 'suplidos', r->'suplido_recibido_cent', 'diferencia', r->'diferencia_cent')::text);
  select string_agg(coalesce(y->>'cliente', '-') || '/' || (y->>'donde') || '/' || (y->>'pendiente_cent'), ' ' order by y->>'clave') into c
    from jsonb_array_elements(r->'cobros') y where y->>'clave' in ('mov:b400ea61-00ca-461a-ad6e-9e58d135f4a0', 'mov:11f66ee7-a01f-481f-8aae-63c772d1c089');
  insert into _a20d values ('cobros_antes', coalesce(c, 'ninguno'));
  if (r->>'diferencia_cent')::bigint <> 0 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA A20d · 2: antes, la relación no cuadra (%).', r->>'frase'; end if;
  if c is distinct from '1273/pendiente/62920 874/pendiente/8680' then
    raise exception 'PRUEBA A20d · 2: antes, los dos cobros no están en «pendiente» con su cliente (%).', c; end if;
  raise notice 'PRUEBA A20d · 2: antes, los cobros van a % ; cuadra. OK', c;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('folvy.cuenta_activa', '', true);

-- 3 · La guarda: con el 874 ya en otra ficha de QBO, PARA y no toca nada.
savepoint guarda;
insert into public.party (account_id, name) values ('f4e8032d-510a-4e57-914c-4b67732d8655', 'Otra ficha de prueba A20d');
insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente)
select '58e574ec-012a-4483-9f5b-3501cc023ba4', id, account_id, 874 from public.party where name = 'Otra ficha de prueba A20d';
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0400_a20d_cobro_874.sql
\set guarda_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda;
\if :guarda_fallo
\echo 'PRUEBA A20d · 3: con el 874 en otra ficha, la 0400 para y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20d · 3: con el 874 en otra ficha, la 0400 no ha parado.'; end $$;
\endif
-- Y con el NIF de la ficha del 874 distinto del de Cegid, también.
savepoint guarda_nif;
update public.party set tax_id = '00000875X' where id = '0923e5ab-c247-4ed9-9318-dc7e1d68e6f1';
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0400_a20d_cobro_874.sql
\set nif_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint guarda_nif;
\if :nif_fallo
\echo 'PRUEBA A20d · 3: con el NIF de la ficha distinto del de Cegid, la 0400 para. OK'
\else
do $$ begin raise exception 'PRUEBA A20d · 3: con el NIF de la ficha distinto del de Cegid, la 0400 no ha parado.'; end $$;
\endif
do $$ begin
  if exists ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) then
    raise exception 'PRUEBA A20d · 3: la guarda ha dejado algo escrito.'; end if;
end $$;

-- 4 · La 0400.
\i supabase/migrations/20261209T0400_a20d_cobro_874.sql
do $$
declare v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_q constant text := 'QBO vía Julio (03/12, A20d)'; b public.conta_banco_cobro;
  v_p874 constant uuid := '0923e5ab-c247-4ed9-9318-dc7e1d68e6f1'; v_p1273 constant uuid := 'e9619c04-e050-4406-be2c-8cb36a4cf7a5'; v_p uuid;
begin
  -- La línea del 874, como Cegid; la decisión, la de Julio con el texto de su línea.
  if (select string_agg(concat_ws(':', n, concepto, texto, cent, cantidad, precio, retencion, quien), ' ') from public.conta_banco_decision_linea
       where company_id = v_e and clave = 'mov:b400ea61-00ca-461a-ad6e-9e58d135f4a0')
     is distinct from '1:00010:Servicios contables mes de octubre 2026:8680:1.000:71.7355:f:' || v_q then
    raise exception 'PRUEBA A20d · 4: la línea del 874 no es 1 × 71,7355 (86,80 €).'; end if;
  if not exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = 'mov:b400ea61-00ca-461a-ad6e-9e58d135f4a0' and decision = 'facturar'
                   and cliente = 874 and concepto = '00010' and texto = 'Servicios contables mes de octubre 2026' and factura is null and quien = 'Persona de prueba'
                   and antes->>'tanda' = '20261209T0400_a20d_cobro_874' and antes->'decision'->>'texto' is null and antes->'decision'->>'cliente' = '874') then
    raise exception 'PRUEBA A20d · 4: la decisión del 874 no es la de Julio con el texto de su línea.'; end if;
  -- Las dos fichas, atadas «a mano».
  if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_p874 and codigo_cliente = 874 and updated_by_name = v_q)
     or not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_p1273 and codigo_cliente = 1273 and updated_by_name = v_q and forma_cobro = 'gocardless')
     or (select count(*) from public.conta_cegid_atado where company_id = v_e and como = 'a_mano' and quien = v_q and codigo_antes is null
           and ((party_id = v_p874 and codigo = 874) or (party_id = v_p1273 and codigo = 1273))) <> 2 then
    raise exception 'PRUEBA A20d · 4: las fichas del 874 y del 1273 no quedan atadas «a mano».'; end if;
  -- Los dos cobros, de su ficha por decisión de una persona.
  for b in select * from public.conta_banco_cobro where company_id = v_e loop
    v_p := (case b.movement_id when 'b400ea61-00ca-461a-ad6e-9e58d135f4a0' then v_p874 else v_p1273 end);
    if b.party_id <> v_p or b.decidido_party <> b.party_id
       or b.decidido_ninguno or b.decidido_en is null or b.decidido_nombre <> v_q or b.estado <> 'casado' or b.porque <> 'Lo confirmó una persona'
       or b.cobro <> b.importe or b.recargo <> 0 then
      raise exception 'PRUEBA A20d · 4: el cobro % no queda de su ficha por decisión de una persona (%).', b.movement_id, to_jsonb(b); end if;
  end loop;
  -- Lo demás, igual: la decisión y las 4 líneas del 1273, los pendientes, las fichas, la otra empresa y lo mandado.
  if exists ((select * from pg_temp.foto() a where a.t in ('inc', 'party', 'pend') or (a.t = 'lin' and a.k like 'mov:11f66ee7%') or (a.t = 'dec' and a.k like 'mov:11f66ee7%')
                or (a.t = 'cc' and a.k not like '58e574ec-012a-4483-9f5b-3501cc023ba4/%')
              except select * from _foto)
             union all
             (select * from _foto a where a.t in ('inc', 'party', 'pend') or (a.t = 'lin' and a.k like 'mov:11f66ee7%') or (a.t = 'dec' and a.k like 'mov:11f66ee7%')
                or (a.t = 'cc' and a.k not like '58e574ec-012a-4483-9f5b-3501cc023ba4/%')
              except select * from pg_temp.foto())) then
    raise exception 'PRUEBA A20d · 4: la 0400 ha tocado algo que no es suyo (las líneas del 1273, pendientes, fichas, la otra empresa o lo mandado).'; end if;
  raise notice 'PRUEBA A20d · 4: la línea 1 × 71,7355 = 86,80 € en la decisión de Julio, las fichas del 874 y del 1273 atadas a mano y los dos cobros de su ficha; lo demás, igual. OK';
end $$;

-- 5 · Después, como a1: lo cobrado, lo pendiente y la diferencia, igual; cada cobro con su cliente; cuadra.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', 'c01a0000-0000-4000-8000-0000000000a1:f4e8032d-510a-4e57-914c-4b67732d8655', true);
do $$
declare r jsonb := pg_temp.rel(); c text; a jsonb := (select v::jsonb from _a20d where k = 'antes');
begin
  if r->'cobrado_cent' <> a->'cobrado' or r->'pendiente_cent' <> a->'pendiente' or (r->>'diferencia_cent')::bigint <> 0 or not (r->>'cuadra')::boolean then
    raise exception 'PRUEBA A20d · 5: el cuadre no es el esperado (antes %, ahora %).', a, r->>'frase'; end if;
  select string_agg(coalesce(y->>'cliente', '-') || '/' || (y->>'donde') || '/' || (y->>'pendiente_cent'), ' ' order by y->>'clave') into c
    from jsonb_array_elements(r->'cobros') y where y->>'clave' in ('mov:b400ea61-00ca-461a-ad6e-9e58d135f4a0', 'mov:11f66ee7-a01f-481f-8aae-63c772d1c089');
  if c is distinct from '1273/pendiente/62920 874/pendiente/8680' then
    raise exception 'PRUEBA A20d · 5: los dos cobros no siguen en «pendiente» con su cliente (%).', c; end if;
  raise notice 'PRUEBA A20d · 5: los cobros, % ; lo cobrado y lo pendiente igual; cuadra con diferencia 0. OK', c;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('folvy.cuenta_activa', '', true);

-- 6 · Otra vez: PARA (los cobros ya son de su ficha).
savepoint otra_vez;
\set ON_ERROR_STOP 0
\i supabase/migrations/20261209T0400_a20d_cobro_874.sql
\set otra_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint otra_vez;
\if :otra_fallo
\echo 'PRUEBA A20d · 6: otra vez, la 0400 para (los cobros ya son de su ficha) y no toca nada. OK'
\else
do $$ begin raise exception 'PRUEBA A20d · 6: la 0400 se ha aplicado dos veces.'; end $$;
\endif

-- 7 · La vuelta atrás: con un cobro mandado, PARA; sin él, todo EXACTAMENTE como en el paso 0.
savepoint mandado;
insert into public.conta_cegid_incidencia (company_id, account_id, gc_cobro_id, mes, cliente, incidencia, concepto, serie, texto, base, total, estado, mandada_por, origen_clave, parte)
values ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'f4e8032d-510a-4e57-914c-4b67732d8655', 'mov:b400ea61-00ca-461a-ad6e-9e58d135f4a0', '2026-11', 874, 2, '00010', '1',
        'Servicios contables mes de octubre 2026', 71.74, 86.80, 'mandada', 'Prueba', 'mov:b400ea61-00ca-461a-ad6e-9e58d135f4a0', 'decision');
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261209T0400_a20d_cobro_874.down.sql
\set vuelta_fallo :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint mandado;
\if :vuelta_fallo
\echo 'PRUEBA A20d · 7: con el cobro mandado, la vuelta atrás para. OK'
\else
do $$ begin raise exception 'PRUEBA A20d · 7: con el cobro mandado, la vuelta atrás no ha parado.'; end $$;
\endif
\i supabase/vuelta-atras/20261209T0400_a20d_cobro_874.down.sql
do $$
declare v_n int;
begin
  select count(*) into v_n from ((select * from pg_temp.foto() except select * from _foto) union all (select * from _foto except select * from pg_temp.foto())) d;
  if v_n <> 0 then raise exception 'PRUEBA A20d · 7: después de la vuelta atrás, % filas no son como antes.', v_n; end if;
  if to_regclass('public.conta_respaldo_a20d') is not null then raise exception 'PRUEBA A20d · 7: la vuelta atrás no quita el respaldo.'; end if;
  raise notice 'PRUEBA A20d · 7: la vuelta atrás lo deja todo exactamente como estaba, fila a fila, y sin respaldo. OK';
end $$;

rollback;

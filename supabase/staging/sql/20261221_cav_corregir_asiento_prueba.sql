-- supabase/staging/sql/20261221_cav_corregir_asiento_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la 20261221T0030_cav_corregir_asiento, que el ensayo pone delante.
-- Todo en una transacción con ROLLBACK. Nombra: public.journal_entry_corregir, public.journal_entry_se_puede_corregir,
-- public.conta_asiento_corregido. Una cuenta INVENTADA (X, con su administrador U, y un encargado W) y su empresa E (T11).
--   1. Un asiento a mano validado (629 a 572) se corrige: queda anulado, su contraasiento validado en su fecha, la copia
--      (628 a 572) validada con el número siguiente, el registro apuntado y la cadena íntegra.
--   2. No se corrige: con IVA (472), una copia igual, una copia con IVA, sin motivo, un contraasiento, el ya corregido,
--      con su mes cerrado, y siendo encargado. Y cada «no» dice por qué.
--   3. Si la copia no se valida (descuadrada), no se anula nada: el asiento sigue validado.
--   4. La vuelta atrás quita la tabla y las tres funciones, y la 0030 vuelve a entrar detrás.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CAV: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.journal_entry_corregir(uuid, uuid, text, text)') is null then
    raise exception 'PRUEBA CAV · 0: falta la 0030 delante.';
  end if;
end $$;
set local statement_timeout = '120s';
create temp table _cav (clave text primary key, id uuid) on commit drop;
grant all on table _cav to authenticated;

-- ── 0 · La cuenta X, su administrador U, su encargado W, la empresa E ─────────────────────────────────────────────────
do $$
declare
  u constant uuid := 'cafe0000-0000-4000-8000-000000000001';
  w constant uuid := 'cafe0000-0000-4000-8000-000000000002';
  x constant uuid := 'cafe0000-0000-4000-8000-000000000010';
  e constant uuid := 'cafe0000-0000-4000-8000-000000000020';
  fy uuid;
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  select '00000000-0000-0000-0000-000000000000', i, 'authenticated', 'authenticated', i::text || '@cav-prueba.test',
         extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
    from unnest(array[u, w]) i;
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (x, 'Prueba CAV', 'cav-prueba', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at)
  values (u, x, 'admin', true, 'Prueba CAV', now(), now()), (w, x, 'manager', true, 'Prueba CAV encargado', now(), now());
  insert into public.company (id, account_id, legal_name, tax_id, setup_step) values (e, x, 'Prueba CAV, S.L.', 'A00000000', 'nombre');
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (x, e, '2026', date '2026-01-01', date '2026-12-31') returning id into fy;
  insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits) values (e, x, 'pymes', 8);
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source) values
    (x, e, 'pymes', '62800000', '628', 'Suministros', 'template', 'serie'),
    (x, e, 'pymes', '62900000', '629', 'Otros servicios', 'template', 'serie'),
    (x, e, 'pymes', '57200000', '572', 'Banco de prueba', 'template', 'serie'),
    (x, e, 'pymes', '47200000', '472', 'IVA soportado', 'template', 'serie');
  insert into _cav values ('fy', fy);
end $$;

-- Un asiento a mano en borrador: [(código, debe, haber)].
create or replace function pg_temp.cav_asiento(p_dia date, p_concepto text, p_lineas jsonb) returns uuid language plpgsql as $$
declare x constant uuid := 'cafe0000-0000-4000-8000-000000000010'; e constant uuid := 'cafe0000-0000-4000-8000-000000000020';
        r jsonb; v_id uuid; n int := 0;
begin
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status)
  values (x, e, (select id from _cav where clave = 'fy'), 4, p_dia, p_concepto, 'manual', 'borrador') returning id into v_id;
  for r in select * from jsonb_array_elements(p_lineas) loop
    n := n + 1;
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
    values (x, e, v_id, n, (select id from public.company_account where company_id = e and code = r ->> 0), (r ->> 1)::numeric, (r ->> 2)::numeric);
  end loop;
  return v_id;
end $$;
grant execute on function pg_temp.cav_asiento(date, text, jsonb) to authenticated;

-- Que una llamada falle con un mensaje que contenga el texto.
create or replace function pg_temp.cav_falla(p_paso text, p_sql text, p_texto text) returns void language plpgsql as $$
declare m text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics m = message_text;
    if position(p_texto in m) = 0 then raise exception 'PRUEBA CAV · %: falló, pero por otra cosa: %', p_paso, m; end if;
    raise notice 'PRUEBA CAV · %: no, y dice «%»', p_paso, m;
    return;
  end;
  raise exception 'PRUEBA CAV · %: debía fallar con «%» y ha pasado', p_paso, p_texto;
end $$;
grant execute on function pg_temp.cav_falla(text, text, text) to authenticated;

select set_config('request.jwt.claims', '{"sub":"cafe0000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;

-- ── 1 · Corregir un asiento a mano ────────────────────────────────────────────────────────────────────────────────
do $$
declare a uuid; c uuid; s jsonb; r jsonb; v_a public.journal_entry; v_c public.journal_entry; v_n public.journal_entry;
begin
  a := pg_temp.cav_asiento(date '2026-12-10', 'Cuota de la gestoría', '[["62900000", 121, 0], ["57200000", 0, 121]]');
  perform public.journal_entry_validar(a, 'Prueba CAV');
  insert into _cav values ('a', a);
  s := public.journal_entry_se_puede_corregir(a);
  if not (s ->> 'puede')::boolean then raise exception 'PRUEBA CAV · 1: debía poder corregirse: %', s; end if;

  c := pg_temp.cav_asiento(date '2026-12-10', 'Cuota de la gestoría', '[["62800000", 121, 0], ["57200000", 0, 121]]');
  r := public.journal_entry_corregir(a, c, 'Era suministros, no servicios', 'Prueba CAV');
  select * into v_a from public.journal_entry where id = a;
  select * into v_c from public.journal_entry where id = (r ->> 'contraasiento')::uuid;
  select * into v_n from public.journal_entry where id = c;
  if v_a.status <> 'anulado' or v_a.voided_by_entry_id <> v_c.id or v_a.void_reason <> 'Corregido: Era suministros, no servicios' then
    raise exception 'PRUEBA CAV · 1: el asiento debía quedar anulado por su contraasiento: % % %', v_a.status, v_a.voided_by_entry_id, v_a.void_reason;
  end if;
  if v_c.status <> 'validado' or v_c.entry_date <> v_a.entry_date or v_c.reverses_entry_id <> a then
    raise exception 'PRUEBA CAV · 1: el contraasiento debía estar validado en la fecha del asiento: % %', v_c.status, v_c.entry_date;
  end if;
  if v_n.status <> 'validado' or v_n.number <> v_c.number + 1 or (r ->> 'numero')::int <> v_n.number then
    raise exception 'PRUEBA CAV · 1: la copia debía validarse con el número siguiente: % % %', v_n.status, v_n.number, v_c.number;
  end if;
  if (select sum(debit) from public.journal_line l join public.company_account k on k.id = l.company_account_id where k.code = '62900000' and l.entry_id in (a, v_c.id))
     <> (select sum(credit) from public.journal_line l join public.company_account k on k.id = l.company_account_id where k.code = '62900000' and l.entry_id in (a, v_c.id)) then
    raise exception 'PRUEBA CAV · 1: la 629 debía quedar a cero';
  end if;
  if not exists (select 1 from public.conta_asiento_corregido where original_id = a and contraasiento_id = v_c.id and nuevo_id = c and quien = 'Prueba CAV') then
    raise exception 'PRUEBA CAV · 1: falta el registro en conta_asiento_corregido';
  end if;
  raise notice 'PRUEBA CAV · 1: corregido el nº % con el contraasiento nº % y el nº %', v_a.number, v_c.number, v_n.number;
  insert into _cav values ('contra', v_c.id), ('nuevo', c);
end $$;
reset role;
do $$ begin
  if public._conta_cadena_rota('cafe0000-0000-4000-8000-000000000020') <> 0 then raise exception 'PRUEBA CAV · 1: la cadena debía quedar íntegra'; end if;
  raise notice 'PRUEBA CAV · 1: la cadena, íntegra';
end $$;
set local role authenticated;

-- ── 2 · Lo que no se corrige ────────────────────────────────────────────────────────────────────────────────────────
-- 2a · Con la 472: validar un apunte de IVA pide su base, tipo y libro; aquí basta con que figure validado (sin disparadores,
-- como postgres, y fuera de la cadena: la comprobación del IVA va antes que la de la cadena).
reset role;
set local session_replication_role = replica;
insert into _cav values ('iva', pg_temp.cav_asiento(date '2026-12-11', 'Con IVA', '[["62900000", 100, 0], ["47200000", 21, 0], ["57200000", 0, 121]]'));
update public.journal_entry set status = 'validado', number = 9999, validated_at = now(), hash = 'prueba', chain_seq = 999999 where id = (select id from _cav where clave = 'iva');
set local session_replication_role = origin;
set local role authenticated;
do $$
declare iva uuid := (select id from _cav where clave = 'iva'); s jsonb;
begin
  s := public.journal_entry_se_puede_corregir(iva);
  if (s ->> 'puede')::boolean or position('47200000 lleva IVA' in s ->> 'porque') = 0 then raise exception 'PRUEBA CAV · 2: con la 472 no debía poder: %', s; end if;
  raise notice 'PRUEBA CAV · 2a: con IVA, «%»', s ->> 'porque';
end $$;
-- Fuera otra vez, para que la cadena siga íntegra.
reset role;
set local session_replication_role = replica;
delete from public.journal_line where entry_id = (select id from _cav where clave = 'iva');
delete from public.journal_entry where id = (select id from _cav where clave = 'iva');
set local session_replication_role = origin;
set local role authenticated;
do $$
declare b uuid; d uuid;
begin
  b := pg_temp.cav_asiento(date '2026-12-12', 'Alquiler', '[["62900000", 50, 0], ["57200000", 0, 50]]');
  perform public.journal_entry_validar(b, 'Prueba CAV');
  insert into _cav values ('b', b);
  d := pg_temp.cav_asiento(date '2026-12-12', 'Alquiler', '[["62900000", 50, 0], ["57200000", 0, 50]]');
  perform pg_temp.cav_falla('2b igual', format('select public.journal_entry_corregir(%L, %L, %L)', b, d, 'nada'), 'es igual que el asiento');
  d := pg_temp.cav_asiento(date '2026-12-12', 'Alquiler', '[["62900000", 40, 0], ["47200000", 10, 0], ["57200000", 0, 50]]');
  perform pg_temp.cav_falla('2c copia con IVA', format('select public.journal_entry_corregir(%L, %L, %L)', b, d, 'nada'), 'toca impuestos');
  d := pg_temp.cav_asiento(date '2026-12-12', 'Alquiler', '[["62800000", 50, 0], ["57200000", 0, 50]]');
  perform pg_temp.cav_falla('2d sin motivo', format('select public.journal_entry_corregir(%L, %L, %L)', b, d, ' '), 'decir qué estaba mal');
  perform pg_temp.cav_falla('2e contraasiento', format('select public.journal_entry_corregir(%L, %L, %L)', (select id from _cav where clave = 'contra'), d, 'x'), 'Un contraasiento no se corrige');
  perform pg_temp.cav_falla('2f ya corregido', format('select public.journal_entry_corregir(%L, %L, %L)', (select id from _cav where clave = 'a'), d, 'x'), 'Solo se corrige un asiento validado');
  insert into _cav values ('d', d);
end $$;

-- 2g · Siendo encargado (valida, pero no anula).
select set_config('request.jwt.claims', '{"sub":"cafe0000-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $$ begin
  perform pg_temp.cav_falla('2g encargado', format('select public.journal_entry_corregir(%L, %L, %L)', (select id from _cav where clave = 'b'), (select id from _cav where clave = 'd'), 'x'), 'Solo un administrador');
end $$;
select set_config('request.jwt.claims', '{"sub":"cafe0000-0000-4000-8000-000000000001","role":"authenticated"}', true);

-- 3 · Si la copia no se valida, no se anula nada.
do $$
declare b uuid := (select id from _cav where clave = 'b'); m uuid;
begin
  m := pg_temp.cav_asiento(date '2026-12-12', 'Alquiler', '[["62800000", 50, 0], ["57200000", 0, 49]]');
  perform pg_temp.cav_falla('3 copia descuadrada', format('select public.journal_entry_corregir(%L, %L, %L)', b, m, 'Era suministros'), '');
  if (select status from public.journal_entry where id = b) <> 'validado' or exists (select 1 from public.journal_entry where reverses_entry_id = b) then
    raise exception 'PRUEBA CAV · 3: con la copia sin validar, el asiento debía seguir validado y sin contraasiento';
  end if;
  raise notice 'PRUEBA CAV · 3: la copia descuadrada no se valida y el asiento sigue validado';
end $$;

-- 2h · Con su mes cerrado.
reset role;
insert into public.fiscal_period_lock (account_id, company_id, fiscal_year_id, month)
values ('cafe0000-0000-4000-8000-000000000010', 'cafe0000-0000-4000-8000-000000000020', (select id from _cav where clave = 'fy'), date '2026-12-01');
set local role authenticated;
do $$
declare s jsonb := public.journal_entry_se_puede_corregir((select id from _cav where clave = 'b'));
begin
  if (s ->> 'puede')::boolean or position('está cerrado' in s ->> 'porque') = 0 then raise exception 'PRUEBA CAV · 2h: con el mes cerrado no debía poder: %', s; end if;
  raise notice 'PRUEBA CAV · 2h: mes cerrado, «%»', s ->> 'porque';
end $$;

-- ── 4 · La vuelta atrás (con la tabla vacía: con filas, para) quita todo, y la 0030 vuelve a entrar ─────────────
reset role;
delete from public.conta_asiento_corregido where account_id = 'cafe0000-0000-4000-8000-000000000010';
\i supabase/vuelta-atras/20261221T0030_cav_corregir_asiento.down.sql
do $$ begin
  if to_regclass('public.conta_asiento_corregido') is not null or to_regprocedure('public.journal_entry_corregir(uuid, uuid, text, text)') is not null
     or to_regprocedure('public.journal_entry_se_puede_corregir(uuid)') is not null or to_regprocedure('public._conta_asiento_toca_impuestos(uuid)') is not null then
    raise exception 'PRUEBA CAV · 4: la vuelta atrás debía quitar la tabla y las tres funciones';
  end if;
  raise notice 'PRUEBA CAV · 4: la vuelta atrás quita la tabla y las tres funciones';
end $$;
\i supabase/migrations/20261221T0030_cav_corregir_asiento.sql
do $$ begin
  if to_regprocedure('public.journal_entry_corregir(uuid, uuid, text, text)') is null then raise exception 'PRUEBA CAV · 4: la 0030 debía volver a entrar'; end if;
  raise notice 'PRUEBA CAV · 4: y la 0030 vuelve a entrar';
end $$;
rollback;

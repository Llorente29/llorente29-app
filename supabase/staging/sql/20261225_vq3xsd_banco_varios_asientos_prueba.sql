-- supabase/staging/sql/20261225_vq3xsd_banco_varios_asientos_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de la 20261225T1400 (un movimiento, varios asientos) y de que la 1410 no hace nada sin la empresa de QBO.
-- Todo en ROLLBACK, con una cuenta INVENTADA. Nombra: public.bank_casar, public.bank_deshacer, public._bank_casado_soltar,
-- public.conta_cierre_bloque_justificantes, public.bank_historial, public._bank_enlazar_varios, public.bank_asientos_juntos.
--   1. bank_asientos_juntos: junta los del mismo día y la misma cuenta de enfrente; no los de otro día, otra cuenta, otro tercero, sin validar, a varias cuentas o ya enlazados.
--   2. Enlazar un cobro con sus tres asientos: conciliado, una fila por asiento, sin asientos nuevos y el banco del libro como estaba.
--   3. Se niega: suma que no es, uno solo, uno repetido, otro lado, ya enlazado, sin validar, movimiento ya casado o apartado, y sin permiso.
--   4. El cierre cuenta UN movimiento, y solo tiene su documento si lo tienen los tres.
--   5. Soltar una parte se niega; deshacer una deshace las tres y los asientos siguen; se puede volver a enlazar.
--   6. Lo de siempre: enlazar con uno solo, y una sola vez cada movimiento.
--   7. Permisos, y la vuelta atrás: se niega con uno enlazado con varios; sin él, no deja nada.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA VQ3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._bank_enlazar_varios(uuid,uuid[],text,text,text,uuid)') is null then raise exception 'PRUEBA VQ3: falta la 1400 delante.'; end if;
end $$;
set local statement_timeout = '120s';
create temp table _p (k text primary key, v uuid) on commit drop;
grant all on _p to authenticated;

-- ── 0 · La cuenta, su administrador U, un empleado W, la empresa E y su banco ──
do $$
declare
  u constant uuid := '0b3a0000-0000-4000-8000-000000000001';
  w constant uuid := '0b3a0000-0000-4000-8000-000000000002';
  x constant uuid := '0b3a0000-0000-4000-8000-000000000010';
  e constant uuid := '0b3a0000-0000-4000-8000-000000000020';
  fy uuid; t uuid; s uuid;
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  select '00000000-0000-0000-0000-000000000000', i, 'authenticated', 'authenticated', i::text || '@vq3-prueba.test',
         extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
    from unnest(array[u, w]) i;
  insert into public.accounts (id, name, slug, status, business_type, product_brand) values (x, 'Prueba VQ3', 'vq3-prueba', 'active', 'otra_actividad', 'contabilidad');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at) values
    (u, x, 'admin', true, 'Prueba VQ3', now(), now()), (w, x, 'worker', true, 'Prueba VQ3 empleado', now(), now());
  insert into public.company (id, account_id, legal_name, tax_id, setup_step) values (e, x, 'Prueba VQ3, S.L.', 'A00000000', 'nombre');
  insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on) values (x, e, '2026', date '2026-01-01', date '2026-12-31') returning id into fy;
  insert into public.company_tax_profile (company_id, account_id, chart_kind, account_digits) values (e, x, 'pymes', 8);
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source) values
    (x, e, 'pymes', '43000001', '4300', 'Cliente uno', 'own', 'manual'), (x, e, 'pymes', '43000002', '4300', 'Cliente dos', 'own', 'manual'),
    (x, e, 'pymes', '57200000', '572', 'Banco de prueba', 'template', 'serie'), (x, e, 'pymes', '62600000', '626', 'Servicios bancarios', 'template', 'serie');
  insert into public.treasury_account (account_id, company_id, kind, name) values (x, e, 'cash', 'Banco (prueba VQ3)') returning id into t;
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  select x, e, a.id, 'bank_account', t::text, 'principal', 'manual' from public.company_account a where a.company_id = e and a.code = '57200000';
  insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, movements_count, new_count, repeated_count, continuity, unchecked_reason)
  values (x, e, t, 'fichero', 'csv', '2026-11-01', '2026-12-31', 5, 5, 0, 'sin_saldo', 'Prueba VQ3') returning id into s;
  insert into public.party (id, account_id, name) values ('0b3a0000-0000-4000-8000-0000000000b1', x, 'Persona inventada uno'), ('0b3a0000-0000-4000-8000-0000000000b2', x, 'Persona inventada dos');
  insert into _p values ('fy', fy), ('t', t), ('s', s);
end $$;
create function pg_temp.p(k text) returns uuid language sql as $$ select v from _p where _p.k = $1 $$;
create function pg_temp.mov(k text, dia date, imp numeric) returns void language sql as $$
  with m as (insert into public.bank_movement (account_id, company_id, treasury_account_id, statement_id, op_date, value_date, amount, bank_concept, clean_concept, fingerprint, soft_fingerprint, status, reason)
    values ('0b3a0000-0000-4000-8000-000000000010', '0b3a0000-0000-4000-8000-000000000020', pg_temp.p('t'), pg_temp.p('s'), dia, dia, imp, 'TRANSFERENCIA DE PRUEBA', 'Transferencia', 'vq3-' || k, 'vq3-' || k, 'por_aclarar', 'Prueba.') returning id)
  insert into _p select k, id from m $$;
-- Un asiento a mano: [(código, debe, haber)], validado o no.
create function pg_temp.asiento(k text, p_dia date, p_lineas jsonb, p_valida boolean default true) returns void language plpgsql as $$
declare x constant uuid := '0b3a0000-0000-4000-8000-000000000010'; e constant uuid := '0b3a0000-0000-4000-8000-000000000020'; r jsonb; v_id uuid; n int := 0;
begin
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type, status)
  values (x, e, pg_temp.p('fy'), 4, p_dia, 'Cobro de prueba ' || k, 'manual', 'borrador') returning id into v_id;
  for r in select * from jsonb_array_elements(p_lineas) loop
    n := n + 1;
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
    values (x, e, v_id, n, (select id from public.company_account where company_id = e and code = r->>0), (r->>1)::numeric, (r->>2)::numeric);
  end loop;
  if p_valida then perform public.journal_entry_validar(v_id, 'Prueba VQ3'); end if;
  insert into _p values (k, v_id);
end $$;
create function pg_temp.falla(p_paso text, p_sql text, p_texto text) returns void language plpgsql as $$
declare m text;
begin
  begin execute p_sql;
  exception when others then
    get stacked diagnostics m = message_text;
    if position(p_texto in m) = 0 then raise exception 'PRUEBA VQ3 · %: falló, pero por otra cosa: %', p_paso, m; end if;
    return;
  end;
  raise exception 'PRUEBA VQ3 · %: debía fallar con «%» y ha pasado', p_paso, p_texto;
end $$;
create function pg_temp.casar(m text, variadic ks text[]) returns jsonb language sql as $$
  select public.bank_casar(pg_temp.p(m), jsonb_build_object('tipo', 'asientos', 'entry_ids', (select jsonb_agg(pg_temp.p(k)) from unnest(ks) k)), 'probable', 'Prueba.', '[]'::jsonb, 'persona', null) $$;
grant execute on all functions in schema pg_temp to authenticated;

do $$ begin
  perform pg_temp.mov('cobro', date '2026-11-11', 242.00);
  perform pg_temp.mov('otro', date '2026-11-12', 100.00);
  perform pg_temp.mov('pago', date '2026-11-11', -242.00);
  perform pg_temp.mov('apartado', date '2026-11-13', 242.00);
  update public.bank_movement set status = 'ignorado', ignored_reason = 'Prueba' where id = pg_temp.p('apartado');
end $$;
select set_config('request.jwt.claims', '{"sub":"0b3a0000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  -- Los tres del cobro de 242,00, y alrededor lo que no tiene que entrar.
  perform pg_temp.asiento('a1', date '2026-11-11', '[["57200000",121,0],["43000001",0,121]]');
  perform pg_temp.asiento('a2', date '2026-11-11', '[["57200000",60.5,0],["43000001",0,60.5]]');
  perform pg_temp.asiento('a3', date '2026-11-11', '[["57200000",60.5,0],["43000001",0,60.5]]');
  perform pg_temp.asiento('de_otro', date '2026-11-11', '[["57200000",30,0],["43000002",0,30]]');
  perform pg_temp.asiento('otro_dia', date '2026-11-12', '[["57200000",100,0],["43000001",0,100]]');
  perform pg_temp.asiento('borrador', date '2026-11-11', '[["57200000",60.5,0],["43000001",0,60.5]]', false);
  perform pg_temp.asiento('a_dos', date '2026-11-11', '[["57200000",15,0],["43000001",0,10],["62600000",0,5]]');
  -- Dos personas distintas en la misma cuenta, el mismo día: no van juntas.
  perform pg_temp.asiento('p1', date '2026-11-14', '[["57200000",20,0],["43000002",0,20]]', false);
  perform pg_temp.asiento('p2', date '2026-11-14', '[["57200000",25,0],["43000002",0,25]]', false);
  update public.journal_line set party_id = '0b3a0000-0000-4000-8000-0000000000b1' where entry_id = pg_temp.p('p1') and credit > 0;
  update public.journal_line set party_id = '0b3a0000-0000-4000-8000-0000000000b2' where entry_id = pg_temp.p('p2') and credit > 0;
  perform public.journal_entry_validar(pg_temp.p('p1'), 'Prueba VQ3'); perform public.journal_entry_validar(pg_temp.p('p2'), 'Prueba VQ3');
  perform pg_temp.asiento('sale', date '2026-11-11', '[["43000001",121,0],["57200000",0,121]]');
end $$;

-- ── 1 · Los que van juntos ──
do $$
declare n int; g record;
begin
  select count(*) into n from public.bank_asientos_juntos('0b3a0000-0000-4000-8000-000000000020', date '2026-10-01', date '2026-12-31');
  select * into g from public.bank_asientos_juntos('0b3a0000-0000-4000-8000-000000000020', date '2026-10-01', date '2026-12-31');
  if n <> 1 or g.importe <> 242 or g.fecha <> date '2026-11-11' or g.cuenta <> '43000001' or g.entry_ids <> array[pg_temp.p('a1'), pg_temp.p('a2'), pg_temp.p('a3')] then
    raise exception 'PRUEBA VQ3 · 1: salen % grupos; el primero, %.', n, g;
  end if;
end $$;

-- ── 3 · A lo que se niega (antes de enlazar nada) ──
do $$ begin
  perform pg_temp.falla('3a', $q$select pg_temp.casar('cobro','a1','a2')$q$, 'y el movimiento es de');
  perform pg_temp.falla('3b', $q$select pg_temp.casar('cobro','a1')$q$, 'dos o más');
  perform pg_temp.falla('3c', $q$select pg_temp.casar('cobro','a1','a2','a2')$q$, 'ninguno repetido');
  perform pg_temp.falla('3d', $q$select pg_temp.casar('pago','a1','a2','a3')$q$, 'en el lado de este movimiento');
  perform pg_temp.falla('3e', $q$select pg_temp.casar('cobro','a1','a2','borrador')$q$, 'no está en el diario');
  perform pg_temp.falla('3f', $q$select pg_temp.casar('apartado','a1','a2','a3')$q$, 'está apartado');
  perform pg_temp.falla('3g', $q$select public.bank_casar(pg_temp.p('cobro'), '{"tipo":"asientos"}', 'probable', 'Prueba.', '[]', 'persona', null)$q$, 'dos o más');
  if exists (select 1 from public.bank_match where company_id = '0b3a0000-0000-4000-8000-000000000020') then raise exception 'PRUEBA VQ3 · 3: algo ha quedado enlazado.'; end if;
end $$;

-- ── 2 · Enlazar ──
do $$
declare r jsonb; n int; n0 int; s0 numeric; e constant uuid := '0b3a0000-0000-4000-8000-000000000020';
begin
  select count(*) into n0 from public.journal_entry where company_id = e; s0 := public.bank_saldo_diario(e, date '2026-12-31', '57200000');
  r := pg_temp.casar('cobro', 'a3', 'a1', 'a2');
  select count(*) into n from public.bank_match where movement_id = pg_temp.p('cobro') and status = 'vivo' and kind = 'asiento' and not entry_created
     and (journal_entry_id, amount) in ((pg_temp.p('a1'), 121), (pg_temp.p('a2'), 60.5), (pg_temp.p('a3'), 60.5));
  if n <> 3 or jsonb_array_length(r->'asientos') <> 3 or (select status from public.bank_movement where id = pg_temp.p('cobro')) <> 'casado'
     or (select array_agg(parte order by parte)::text from public.bank_match where movement_id = pg_temp.p('cobro') and status = 'vivo') <> '{1,2,3}' then raise exception 'PRUEBA VQ3 · 2: % partes, %.', n, r; end if;
  if (select count(*) from public.journal_entry where company_id = e) <> n0 or public.bank_saldo_diario(e, date '2026-12-31', '57200000') <> s0 then raise exception 'PRUEBA VQ3 · 2: ha movido el libro.'; end if;
  if exists (select 1 from public.bank_asientos_juntos(e, date '2026-10-01', date '2026-12-31')) then raise exception 'PRUEBA VQ3 · 2: los enlazados siguen saliendo como sueltos.'; end if;
  -- Lo aprendido: ese cobro es UNA vez, no tres.
  if (select count(*) from public.bank_historial(e, date '2026-01-01') h where h.cuenta = '43000001') <> 1 then raise exception 'PRUEBA VQ3 · 2c: lo aprendido cuenta partes.'; end if;
  perform pg_temp.falla('2b', $q$select pg_temp.casar('cobro','a1','a2','a3')$q$, 'ya está casado');
end $$;

-- ── 4 · El cierre ── con documento en dos de los tres, falta; con el tercero, el movimiento entero lo tiene.
reset role;
do $$
declare b jsonb; k text; n int := 0; e constant uuid := '0b3a0000-0000-4000-8000-000000000020';
begin
  foreach k in array array['', 'a1', 'a2', 'a3'] loop
    if k <> '' then
      n := n + 1;
      insert into public.journal_entry_document (account_id, company_id, entry_id, kind, storage_path, file_name, sha256, size_bytes)
      values ('0b3a0000-0000-4000-8000-000000000010', e, pg_temp.p(k), 'justificante', 'prueba/vq3-' || k || '.pdf', 'prueba.pdf', repeat(n::text, 64), 1);
    end if;
    b := public.conta_cierre_bloque_justificantes(e, date '2026-11-01');
    if b::text !~ '"casados": 1[,}]' or b::text !~ ('"sin_documento": ' || case when n = 3 then 0 else 1 end || '[,}]')
       or b::text !~ ('"sin_documento_importe": ' || case when n = 3 then '0' else '242' end) then raise exception 'PRUEBA VQ3 · 4: con % de 3 documentos: %', n, b; end if;
  end loop;
end $$;
set local role authenticated;

-- ── 5 · Soltar, deshacer y volver a enlazar ──
reset role;
do $$ begin
  perform pg_temp.falla('5a', $q$select public._bank_casado_soltar((select id from public.bank_match where movement_id = pg_temp.p('cobro') and parte = 2), 'Prueba', 'Prueba')$q$, 'enlazado con varios asientos');
end $$;
set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.bank_deshacer((select id from public.bank_match where movement_id = pg_temp.p('cobro') and parte = 2 and status = 'vivo'), 'Prueba');
  if jsonb_array_length(r->'deshechos') <> 3 or r->>'asiento' <> 'los 3 asientos enlazados se quedan como estaban' then raise exception 'PRUEBA VQ3 · 5: %', r; end if;
  if exists (select 1 from public.bank_match where movement_id = pg_temp.p('cobro') and status = 'vivo') or (select status from public.bank_movement where id = pg_temp.p('cobro')) <> 'pendiente' then raise exception 'PRUEBA VQ3 · 5b.'; end if;
  if (select count(*) from public.journal_entry where id in (pg_temp.p('a1'), pg_temp.p('a2'), pg_temp.p('a3')) and status = 'validado') <> 3 then raise exception 'PRUEBA VQ3 · 5c: ha tocado un asiento.'; end if;
  perform pg_temp.casar('cobro', 'a1', 'a2', 'a3');
end $$;

-- ── 6 · Lo de siempre ── uno con uno, y ya no se puede enlazar otra vez ni él ni su asiento.
do $$
declare d constant jsonb := jsonb_build_object('tipo', 'asiento', 'entry_id', pg_temp.p('otro_dia'));
begin
  perform public.bank_casar(pg_temp.p('otro'), d, 'probable', 'Prueba.', '[]'::jsonb, 'persona', null);
  if (select count(*) from public.bank_match where movement_id = pg_temp.p('otro') and status = 'vivo' and parte = 1 and journal_entry_id = pg_temp.p('otro_dia')) <> 1 then raise exception 'PRUEBA VQ3 · 6.'; end if;
  perform pg_temp.falla('6b', $q$select public.bank_casar(pg_temp.p('otro'), jsonb_build_object('tipo', 'asiento', 'entry_id', pg_temp.p('de_otro')), 'probable', 'Prueba.', '[]', 'persona', null)$q$, 'ya está casado');
  perform public.bank_deshacer((select id from public.bank_match where movement_id = pg_temp.p('otro') and status = 'vivo'), 'Prueba');
  if (select summary from public.bank_activity_log where movement_id = pg_temp.p('otro') and action = 'deshecho') !~ 'el asiento enlazado se queda como estaba' then raise exception 'PRUEBA VQ3 · 6c.'; end if;
end $$;
reset role;
do $$ declare v_e constant uuid := '0b3a0000-0000-4000-8000-000000000020'; begin
  -- La base misma: ni dos veces la misma parte, ni una segunda parte que no sea un asiento enlazado.
  perform pg_temp.falla('6d', $q$update public.bank_match set parte = 1 where movement_id = pg_temp.p('cobro') and status = 'vivo' and parte = 2$q$, 'bank_match_parte_viva');
  perform pg_temp.falla('6e', $q$update public.bank_match set kind = 'cuenta' where movement_id = pg_temp.p('cobro') and status = 'vivo' and parte = 2$q$, 'bank_match_parte_check');
end $$;

-- ── 7 · Permisos y vuelta atrás ──
select set_config('request.jwt.claims', '{"sub":"0b3a0000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  perform pg_temp.falla('7a', $q$select pg_temp.casar('otro','a1','a2')$q$, 'Solo un administrador');
  perform pg_temp.falla('7b', $q$select public._bank_enlazar_varios(pg_temp.p('otro'), array[pg_temp.p('a1'), pg_temp.p('a2')], 'probable', 'Prueba.', 'persona', null)$q$, 'permission denied');
  if exists (select 1 from public.bank_asientos_juntos('0b3a0000-0000-4000-8000-000000000020', date '2026-10-01', date '2026-12-31')) then raise exception 'PRUEBA VQ3 · 7c.'; end if;
end $$;
reset role;
do $$ begin
  if to_regclass('public.conta_respaldo_vq3xsd_banco') is null or exists (select 1 from public.conta_respaldo_vq3xsd_banco) then raise exception 'PRUEBA VQ3 · 7d: la 1410 tenía que no hacer nada aquí.'; end if;
end $$;
\i supabase/vuelta-atras/20261225T1410_vq3xsd_qbo_cobros_en_varios_asientos.down.sql
savepoint antes;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20261225T1400_vq3xsd_banco_varios_asientos.down.sql
\set paro :ERROR
\set ON_ERROR_STOP 1
rollback to savepoint antes;
select 'PRUEBA VQ3 · 7e: con uno enlazado con varios, la vuelta atrás ' || case when :'paro'::boolean then 'SE NIEGA (arriba, su error).' else (1/0)::text end;
delete from public.bank_match where movement_id = pg_temp.p('cobro');
\i supabase/vuelta-atras/20261225T1400_vq3xsd_banco_varios_asientos.down.sql
do $$ begin
  if to_regprocedure('public._bank_enlazar_varios(uuid,uuid[],text,text,text,uuid)') is not null or to_regprocedure('public.bank_asientos_juntos(uuid,date,date)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'bank_match' and column_name = 'parte')
     or to_regclass('public.bank_match_uno_vivo') is null or exists (select 1 from pg_proc where proname in ('bank_casar', 'bank_deshacer', '_bank_casado_soltar', 'bank_historial') and prosrc ~ 'varios asientos')
  then raise exception 'PRUEBA VQ3 · 7f: la vuelta atrás ha dejado algo.'; end if;
end $$;
select 'PRUEBA VQ3: todo en verde' as resultado;
rollback;

-- supabase/staging/sql/20261231_y4tueh_nif1_una_empresa_por_nif_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261231T2100 (NIF1 · una empresa, una ficha) y de su vuelta atrás. En una transacción con ROLLBACK. Todo inventado.
--   1 · La lista ofrece cada N.I.F. una vez: la ficha con libros; si las dos los tienen, la activa. 2 · Un grupo no admite las dos. 3 · No se crea otra ficha con un N.I.F.
--   de una cuenta enlazada, ni por alta, ni al cambiar el N.I.F., en ningún sentido; sin enlace, o sin tocar el N.I.F., sí se puede. 4 · Vuelta atrás.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA NIF1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create temp table _antes as select p.proname, md5(p.prosrc) h from pg_proc p where p.oid in ('public.conta_grupos()'::regprocedure, 'public.conta_grupo_guardar(uuid,text,uuid[])'::regprocedure);
\i supabase/migrations/20261231T2100_y4tueh_nif1_una_empresa_por_nif.sql
\i supabase/migrations/20261231T2100_y4tueh_nif1_una_empresa_por_nif.sql
set local session_replication_role = replica;

-- El despacho (a0) con Norte (c1) y una copia inactiva de Este (c5); el cliente con su cuenta (b0), su Este de verdad (c3) y permiso al despacho; y otra cuenta sin enlace (d0).
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('9a020000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, tax_advisor_since) values (pg_temp.i('a0'), 'Despacho de Prueba NIF1', 'prueba-nif1', now());
insert into public.accounts (id, name, slug) values (pg_temp.i('b0'), 'Cliente de Prueba NIF1', 'prueba-nif1-b'), (pg_temp.i('d0'), 'Sin enlace de Prueba NIF1', 'prueba-nif1-d');
insert into auth.users (id, email) values (pg_temp.i('e1'), 'jefa@prueba-nif1.example');
insert into public.user_profiles (user_id, account_id, role, active, display_name) values (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Jefa');
insert into public.company (id, account_id, legal_name, tax_id, is_active, created_at) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Norte Inventada, S.L.', 'B00000011', true, '2026-01-01'), (pg_temp.i('c3'), pg_temp.i('b0'), 'Este Inventada, S.L.', 'B-00000033', true, '2026-02-01'),
  (pg_temp.i('c5'), pg_temp.i('a0'), 'ESTE INVENTADA, S.L.', 'B00000033', false, '2026-01-15');
insert into public.conta_despacho_empresa (account_id, codigo, company_id) values (pg_temp.i('a0'), '903', pg_temp.i('c3')), (pg_temp.i('a0'), null, pg_temp.i('c5')), (pg_temp.i('a0'), null, pg_temp.i('c1'));
insert into public.company_tax_presenter (account_id, company_id, mode, advisor_account_id, advisor_basis, consented_at, consented_by)
values (pg_temp.i('b0'), pg_temp.i('c3'), 'advisor', pg_temp.i('a0'), 'power_of_attorney', now(), pg_temp.i('e1'));
insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
select c.account_id, c.id, '2026', '2026-01-01', '2026-12-31' from public.company c where c.id in (pg_temp.i('c3'), pg_temp.i('c5'));
create function pg_temp.asi(e text, n int) returns void language sql as $$
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status, validated_at, chain_seq, hash)
  select gen_random_uuid(), c.account_id, c.id, f.id, 1, n, '2026-03-01', 'Prueba NIF1', 'manual', 'validado', now(), n, n::text
    from public.company c join public.fiscal_year f on f.company_id = c.id where c.id = pg_temp.i(e) $$;
set local session_replication_role = origin;
create function pg_temp.ofrece() returns text language sql as $$
  select string_agg(right(x ->> 'id', 2), ' ' order by x ->> 'id') from jsonb_array_elements(public.conta_grupos() -> 'empresas') x $$;
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.i('e1'), 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', pg_temp.i('e1')::text, true),
       set_config('folvy.cuenta_activa', '', true);

-- 1 · Una vez cada una ───────────────────────────────────────────────────────────────────────────────────────────────────
do $$ begin
  if pg_temp.ofrece() is distinct from 'c1 c3' then raise exception 'PRUEBA NIF1 · 1: sin libros ninguna, la activa: %', pg_temp.ofrece(); end if;
end $$;
set local session_replication_role = replica;
select pg_temp.asi('c5', 1);
do $$ begin
  if pg_temp.ofrece() is distinct from 'c1 c5' then raise exception 'PRUEBA NIF1 · 1: con libros solo la copia, la copia: %', pg_temp.ofrece(); end if;
end $$;
select pg_temp.asi('c3', 2);
set local session_replication_role = origin;
do $$ begin
  if pg_temp.ofrece() is distinct from 'c1 c3' then raise exception 'PRUEBA NIF1 · 1: con libros las dos, la activa: %', pg_temp.ofrece(); end if;
  raise notice 'PRUEBA NIF1 · 1: cada N.I.F. una vez; manda la que tiene los libros y, a igualdad, la activa.';
end $$;

-- 2 · En un grupo, solo una ──────────────────────────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$ declare r jsonb; begin
  begin perform public.conta_grupo_guardar(null, 'Repetida', array[pg_temp.i('c1'), pg_temp.i('c3'), pg_temp.i('c5')]); raise exception 'SIN FRENO';
  exception when others then if sqlerrm not ilike 'Este Inventada, S.L. está dos veces en el grupo%' then raise; end if; end;
  if jsonb_array_length(public.conta_grupos() -> 'grupos') <> 0 then raise exception 'PRUEBA NIF1 · 2: el grupo repetido se ha quedado a medias.'; end if;
  r := public.conta_grupo_guardar(null, 'Grupo', array[pg_temp.i('c1'), pg_temp.i('c5')]);
  r := public.conta_grupo_guardar((r ->> 'id')::uuid, 'Grupo', array[pg_temp.i('c1'), pg_temp.i('c3')]);
  if r ->> 'texto' <> 'Guardado: Grupo, con 2 empresas.' then raise exception 'PRUEBA NIF1 · 2: cambiar una por la otra: %', r; end if;
  raise notice 'PRUEBA NIF1 · 2: las dos juntas no; cambiar una por la otra, sí.';
end $$;
reset role;

-- 3 · No se crea otra ficha ─────────────────────────────────────────────────────────────────────────────────────────────
do $$ declare v uuid; begin
  delete from public.conta_despacho_empresa where company_id = pg_temp.i('c5');
  update public.company set tax_id = null where id = pg_temp.i('c5');
  -- En el despacho, la que ya está en la cuenta del cliente: ni nueva, ni poniendo el N.I.F. después.
  begin insert into public.company (account_id, legal_name, tax_id) values (pg_temp.i('a0'), 'Otra vez Este', 'ESB00000033'); raise exception 'SIN FRENO';
  exception when others then if sqlerrm not like 'Esa empresa ya está en Sumied: Este Inventada, S.L., con el N.I.F. B00000033, en la cuenta «Cliente de Prueba NIF1»%' then raise; end if; end;
  begin update public.company set tax_id = 'B00000033' where id = pg_temp.i('c5'); raise exception 'SIN FRENO';
  exception when others then if sqlerrm not like 'Esa empresa ya está en Sumied%' then raise; end if; end;
  -- En la cuenta del cliente, la que ya lleva su despacho.
  begin insert into public.company (account_id, legal_name, tax_id) values (pg_temp.i('b0'), 'Otra vez Norte', 'B00000011'); raise exception 'SIN FRENO';
  exception when others then if sqlerrm not like 'Esa empresa ya está en Sumied: Norte Inventada%' then raise; end if; end;
  -- Sin enlace, sin N.I.F. o con uno nuevo: se puede.
  insert into public.company (account_id, legal_name, tax_id) values (pg_temp.i('d0'), 'Norte en otra parte', 'B00000011') returning id into v;
  insert into public.company (account_id, legal_name, tax_id) values (pg_temp.i('a0'), 'Sin NIF', null), (pg_temp.i('a0'), 'Nueva', 'B00000077');
  -- Y cambiar lo demás de una ficha que ya estaba repetida, también.
  set local session_replication_role = replica;
  update public.company set tax_id = 'B00000033' where id = pg_temp.i('c5');
  set local session_replication_role = origin;
  update public.company set phone = '600000000', tax_id = 'B-00000033' where id = pg_temp.i('c5');
  raise notice 'PRUEBA NIF1 · 3: otra ficha de la misma empresa, no, y dice dónde está; lo demás, como siempre.';
end $$;

-- 4 · Vuelta atrás ──────────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261231T2100_y4tueh_nif1_una_empresa_por_nif.down.sql
do $$ begin
  if exists (select 1 from _antes a join pg_proc p on p.proname = a.proname and p.pronamespace = 'public'::regnamespace where md5(p.prosrc) <> a.h)
     or exists (select 1 from pg_trigger where tgname = 'company_nif_en_otra_cuenta') or to_regprocedure('public._company_nif_en_otra_cuenta()') is not null then
    raise exception 'PRUEBA NIF1 · 4: queda algo.'; end if;
  raise notice 'PRUEBA NIF1 · 4: vuelta atrás, como estaba.';
end $$;
rollback;

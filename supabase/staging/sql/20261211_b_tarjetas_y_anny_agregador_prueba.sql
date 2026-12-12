-- supabase/staging/sql/20261211_b_tarjetas_y_anny_agregador_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261211T1110 (B·Tarjetas · la tarjeta llega del banco; Anny, conectada), con \i dentro
-- de la transacción y ROLLBACK. Va detrás de la 1100 (read_from): la pasa antes (no hace nada si ya está). Aquí no
-- existen ni QBO Integrity ni Anny Zerpa. Todo inventado, en la gestoría de ejemplo del núcleo (semillas K02/K04/K05):
--   1. La columna treasury_account.card_last4: admite nulos; 4 números, y solo en una tarjeta. Ni la conexión de Anny
--      ni la tarjeta de QBO entran aquí.
--   2. bank_agregador_apuntar: una tarjeta se conecta (antes, «Solo un banco se conecta»); el efectivo, no.
--   3. Se puede pasar dos veces (sin error y sin filas de más).
--   4. La vuelta atrás: bank_agregador_apuntar como estaba (solo banco), sin la columna.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA B·Tarjetas: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';

create temp table _antes on commit drop as select id, enabled from public.bank_aggregator_connection;
create temp table _tes on commit drop as select count(*) n from public.treasury_account;

\i supabase/migrations/20261211T1100_b_qbo_caixabank_agregador.sql
\i supabase/migrations/20261211T1110_b_tarjetas_y_anny_agregador.sql

-- ── 1 · La columna; nada más ──────────────────────────────────────────────
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3';
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'treasury_account'
                   and column_name = 'card_last4' and is_nullable = 'YES') then
    raise exception 'PRUEBA B·Tarjetas · 1: falta treasury_account.card_last4 (admite nulos).';
  end if;
  if exists (select 1 from public.bank_aggregator_connection where company_id in ('dc43e21d-2992-4eb3-a378-c867f86d6644', '58e574ec-012a-4483-9f5b-3501cc023ba4'))
     or exists (select 1 from public.treasury_account where id = 'd3d695e6-4fec-4ccf-a39a-92074c80ac23') then
    raise exception 'PRUEBA B·Tarjetas · 1: ha entrado algo de Anny o de QBO en staging.';
  end if;
  if (select count(*) from public.treasury_account) <> (select n from _tes)
     or exists (select 1 from public.bank_aggregator_connection c join _antes x using (id) where c.enabled is distinct from x.enabled) then
    raise exception 'PRUEBA B·Tarjetas · 1: ha cambiado algo que ya estaba.';
  end if;
  insert into public.treasury_account (id, account_id, company_id, kind, name, card_last4)
  values ('c0b7a000-0000-4000-8000-0000000000c1', a, emp, 'card', 'Tarjeta inventada', '1234');
  begin
    insert into public.treasury_account (account_id, company_id, kind, name, card_last4) values (a, emp, 'card', 'Tarjeta mal', '12a4');
    raise exception 'PRUEBA B·Tarjetas · 1: ha dejado «12a4» como 4 últimos.';
  exception when check_violation then null;
  end;
  begin
    insert into public.treasury_account (account_id, company_id, kind, name, iban, card_last4) values (a, emp, 'bank', 'Banco con 4', 'ES9199990001510200099999', '1234');
    raise exception 'PRUEBA B·Tarjetas · 1: ha dejado 4 últimos a un banco.';
  exception when check_violation then null;
  end;
  insert into public.treasury_account (id, account_id, company_id, kind, name) values ('c0b7a000-0000-4000-8000-0000000000c2', a, emp, 'cash', 'Caja inventada');
  raise notice '1 · card_last4: 4 números y solo en una tarjeta; ni Anny ni QBO aquí';
end $$;

-- ── 2 · Una tarjeta se conecta; el efectivo, no ───────────────────────────
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.bank_agregador_apuntar('c0b7a000-0000-4000-8000-0000000000c1', 'open-banking-io', 'obi-tarjeta-inventada', 's1', 'Banco inventado',
    timestamptz '2027-03-01 00:00:00+00', null, 'al_dia', '1 nuevo', 50, date '2026-12-08', 1, 0, date '2026-12-01', date '2026-12-07');
  if not exists (select 1 from public.bank_aggregator_link where treasury_account_id = 'c0b7a000-0000-4000-8000-0000000000c1'
                   and provider = 'open_banking_io' and external_account_id = 'obi-tarjeta-inventada' and last_status = 'al_dia') then
    raise exception 'PRUEBA B·Tarjetas · 2: la tarjeta no ha quedado conectada.';
  end if;
  begin
    perform public.bank_agregador_apuntar('c0b7a000-0000-4000-8000-0000000000c2', 'open-banking-io', 'obi-caja-inventada', 's1', 'Banco inventado',
      timestamptz '2027-03-01 00:00:00+00', null, 'al_dia', 'x', null, null, 0, 0, null, null);
    raise exception 'PRUEBA B·Tarjetas · 2: el efectivo se ha conectado.';
  exception when check_violation then null;
  end;
  raise notice '2 · bank_agregador_apuntar: la tarjeta se conecta; el efectivo, no';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ── 3 · Dos veces ─────────────────────────────────────────────────────────
\i supabase/migrations/20261211T1110_b_tarjetas_y_anny_agregador.sql
do $$
begin
  if (select count(*) from public.bank_aggregator_connection) <> (select count(*) from _antes) then
    raise exception 'PRUEBA B·Tarjetas · 3: la segunda pasada ha metido conexiones.';
  end if;
  if (select count(*) from public.treasury_account) <> (select n from _tes) + 2 then
    raise exception 'PRUEBA B·Tarjetas · 3: la segunda pasada ha metido bancos o tarjetas.';
  end if;
  raise notice '3 · se pasa dos veces sin filas de más';
end $$;

-- ── 4 · La vuelta atrás ───────────────────────────────────────────────────
\ir ../../vuelta-atras/20261211T1110_b_tarjetas_y_anny_agregador.down.sql
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'treasury_account' and column_name = 'card_last4') then
    raise exception 'PRUEBA B·Tarjetas · 4: la columna card_last4 sigue.';
  end if;
  if pg_get_functiondef('public.bank_agregador_apuntar(uuid,text,text,text,text,timestamptz,text,text,text,numeric,date,integer,integer,date,date)'::regprocedure)
       not like '%Solo un banco se conecta%' then
    raise exception 'PRUEBA B·Tarjetas · 4: bank_agregador_apuntar no ha vuelto a la de antes.';
  end if;
  raise notice '4 · vuelta atrás: bank_agregador_apuntar como estaba; sin la columna';
end $$;

rollback;

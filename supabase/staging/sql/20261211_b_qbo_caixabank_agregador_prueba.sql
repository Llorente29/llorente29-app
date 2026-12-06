-- supabase/staging/sql/20261211_b_qbo_caixabank_agregador_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261211T1100 (B·QBO · el CaixaBank de QBO entra solo; Foodint, apagada), con \i dentro
-- de la transacción y ROLLBACK. Aquí no existen ni QBO Integrity ni Foodint:
--   1. La columna read_from (fecha, admite nulos) está; la fila de QBO no entra y no se apaga nada de nadie.
--   2. Se puede pasar dos veces (sin error y sin filas de más).
--   3. Una conexión inventada de la empresa A con su primer día: se guarda y se lee tal cual; sin él, null.
--   4. La vuelta atrás: sin la columna, y la conexión inventada sigue (la vuelta atrás solo quita la de QBO).

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA B·QBO: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;

create temp table _antes on commit drop as select id, enabled from public.bank_aggregator_connection;

\i supabase/migrations/20261211T1100_b_qbo_caixabank_agregador.sql

-- ── 1 · La columna; nada más ──────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'bank_aggregator_connection'
                   and column_name = 'read_from' and data_type = 'date' and is_nullable = 'YES') then
    raise exception 'PRUEBA B·QBO · 1: falta la columna read_from (fecha, admite nulos).';
  end if;
  if exists (select 1 from public.bank_aggregator_connection where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then
    raise exception 'PRUEBA B·QBO · 1: ha entrado una conexión de QBO en staging.';
  end if;
  if exists (select 1 from public.bank_aggregator_connection c join _antes a using (id) where c.enabled is distinct from a.enabled)
     or (select count(*) from public.bank_aggregator_connection) <> (select count(*) from _antes) then
    raise exception 'PRUEBA B·QBO · 1: ha cambiado alguna conexión que ya estaba.';
  end if;
  raise notice '1 · la columna read_from está; ni QBO ni Foodint existen aquí: nada más cambia';
end $$;

-- ── 2 · Dos veces ─────────────────────────────────────────────────────────
\i supabase/migrations/20261211T1100_b_qbo_caixabank_agregador.sql
do $$
begin
  if (select count(*) from public.bank_aggregator_connection) <> (select count(*) from _antes) then
    raise exception 'PRUEBA B·QBO · 2: la segunda pasada ha metido filas.';
  end if;
  raise notice '2 · se pasa dos veces sin filas de más';
end $$;

-- ── 3 · Una conexión inventada con su primer día ──────────────────────────
do $$
declare v_id uuid; v_dia date;
begin
  insert into public.bank_aggregator_connection (account_id, company_id, provider, bank_name, secret_name, renew_url, enabled, read_from)
  select c.account_id, c.id, 'prueba-bqbo', 'Banco inventado', 'PRUEBA_BQBO', 'https://open-banking.io/app', false, date '2030-02-01'
    from public.company c where c.id = '3b34403a-a7d6-4a48-a8d7-737e8cababdc'
  returning id, read_from into v_id, v_dia;
  if v_id is null then raise exception 'PRUEBA B·QBO · 3: falta la empresa A de las semillas.'; end if;
  if v_dia is distinct from date '2030-02-01' then raise exception 'PRUEBA B·QBO · 3: el primer día no se guarda (%).', v_dia; end if;
  insert into public.bank_aggregator_connection (account_id, company_id, provider, bank_name, secret_name, enabled)
  select c.account_id, c.id, 'prueba-bqbo-2', 'Banco inventado', 'PRUEBA_BQBO', false from public.company c where c.id = '3b34403a-a7d6-4a48-a8d7-737e8cababdc'
  returning read_from into v_dia;
  if v_dia is not null then raise exception 'PRUEBA B·QBO · 3: sin primer día tenía que quedar null.'; end if;
  raise notice '3 · el primer día se guarda tal cual; sin él, null (como hasta hoy)';
end $$;

-- ── 4 · La vuelta atrás ───────────────────────────────────────────────────
\ir ../../vuelta-atras/20261211T1100_b_qbo_caixabank_agregador.down.sql
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'bank_aggregator_connection' and column_name = 'read_from') then
    raise exception 'PRUEBA B·QBO · 4: la columna read_from sigue.';
  end if;
  if (select count(*) from public.bank_aggregator_connection where provider in ('prueba-bqbo', 'prueba-bqbo-2')) <> 2 then
    raise exception 'PRUEBA B·QBO · 4: la vuelta atrás se ha llevado conexiones que no son la de QBO.';
  end if;
  raise notice '4 · vuelta atrás: sin la columna; las demás conexiones, en su sitio';
end $$;

rollback;

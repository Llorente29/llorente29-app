-- supabase/staging/sql/20261223_1udvoo_esp7e_cobro_4324_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T1900 (ESP7e), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- Es un asiento de una empresa que solo está en producción: aquí se comprueba que sin ella no toca nada en public.journal_entry ni en public.journal_line,
-- dos veces y con la vuelta atrás. Con el asiento de verdad la prueba es el ensayo, en ROLLBACK, con su guarda y su comprobación.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ESP7e: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
create temp table antes on commit drop as
  select (select count(*) from public.journal_entry) as asientos, (select md5(coalesce(string_agg(l::text, '' order by l.id), '')) from public.journal_line l) as lineas, (select count(*) from public.conta_erp10_cambio_hecho) as hechos;
\i supabase/migrations/20261223T1900_1udvoo_esp7e_cobro_4324.sql
\i supabase/migrations/20261223T1900_1udvoo_esp7e_cobro_4324.sql
\i supabase/vuelta-atras/20261223T1900_1udvoo_esp7e_cobro_4324.down.sql
do $$ begin
  if not exists (select 1 from antes where asientos = (select count(*) from public.journal_entry) and hechos = (select count(*) from public.conta_erp10_cambio_hecho)
                   and lineas = (select md5(coalesce(string_agg(l::text, '' order by l.id), '')) from public.journal_line l)) then
    raise exception 'PRUEBA ESP7e: sin la empresa de QBO ha tocado algo.';
  end if;
  if exists (select 1 from pg_trigger where tgname in ('trg_journal_entry_inalterable', 'trg_journal_line_inalterable') and tgenabled = 'D') then raise exception 'PRUEBA ESP7e: un candado se ha quedado quitado.'; end if;
  raise notice 'PRUEBA ESP7e: en verde.';
end $$;
rollback;

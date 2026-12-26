-- supabase/staging/sql/20261226_gdqh35_frango_plataformas_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261226T0600 de gdqh35, en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de
-- Frango, no hace nada, dos veces, y que su respaldo no lo lee ningún usuario. Los importes, los saldos y las guardas los mira el ensayo de producción.
-- sin usuario: la migración no crea ni cambia nada que use una persona; lo que comprueba del permiso lo mira con has_table_privilege.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065') then raise exception 'PRUEBA gdqh35: esta base tiene la empresa de Frango. No se toca nada.'; end if;
end $$;
create temp table tpc_antes as select (select count(*) from public.journal_entry) as j, (select count(*) from public.supplier_invoice_payment) as p, (select count(*) from public.company_account) as c;
\i supabase/migrations/20261226T0600_gdqh35_frango_plataformas_y_caja.sql
\i supabase/migrations/20261226T0600_gdqh35_frango_plataformas_y_caja.sql
do $$
begin
  if exists (select 1 from public.conta_respaldo_gdqh35_frango)
     or exists (select 1 from tpc_antes where j <> (select count(*) from public.journal_entry) or p <> (select count(*) from public.supplier_invoice_payment) or c <> (select count(*) from public.company_account)) then
    raise exception 'PRUEBA gdqh35: sin la empresa de Frango ha tocado algo.';
  end if;
  if has_table_privilege('authenticated', 'public.conta_respaldo_gdqh35_frango', 'select') or has_table_privilege('anon', 'public.conta_respaldo_gdqh35_frango', 'select')
     or not (select relrowsecurity from pg_class where oid = 'public.conta_respaldo_gdqh35_frango'::regclass) then
    raise exception 'PRUEBA gdqh35: el respaldo se puede leer desde fuera.';
  end if;
  raise notice 'PRUEBA gdqh35 · OK';
end $$;
rollback;

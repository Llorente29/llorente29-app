-- supabase/staging/sql/20261226_bteig5_frango_prestamos_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261226T0530 de bteig5, en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de
-- Frango, no hace nada, dos veces. Los importes, los saldos y las guardas los mira el ensayo de producción.
-- sin usuario: la migración es de datos y su tabla de registro no la lee ningún usuario.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065') then raise exception 'PRUEBA bteig5: esta base tiene la empresa de Frango. No se toca nada.'; end if;
end $$;
create temp table bte_antes as select (select count(*) from public.journal_entry) as j, (select count(*) from public.journal_line) as l;
\i supabase/migrations/20261226T0530_bteig5_frango_prestamos.sql
\i supabase/migrations/20261226T0530_bteig5_frango_prestamos.sql
do $$
begin
  if exists (select 1 from bte_antes where j <> (select count(*) from public.journal_entry) or l <> (select count(*) from public.journal_line)) then
    raise exception 'PRUEBA bteig5: sin la empresa de Frango ha tocado algo.';
  end if;
  if has_table_privilege('authenticated', 'public.conta_respaldo_bteig5_frango', 'select') or has_table_privilege('anon', 'public.conta_respaldo_bteig5_frango', 'select') then
    raise exception 'PRUEBA bteig5: el registro lo puede leer un usuario.';
  end if;
  raise notice 'PRUEBA bteig5 · OK';
end $$;
rollback;

-- supabase/staging/sql/20261225_wloerj_frango_ventas_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261225T2030 de wloerj, en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de
-- Frango, no hace nada, dos veces. Los importes, los saldos y las guardas los mira el ensayo de producción.
-- sin usuario: la migración es de datos y no crea nada que un usuario pueda leer o llamar.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065') then raise exception 'PRUEBA wloerj: esta base tiene la empresa de Frango. No se toca nada.'; end if;
end $$;
create temp table wlo_antes as select (select count(*) from public.journal_entry) as j, (select count(*) from public.vat_book_entry) as v;
\i supabase/migrations/20261225T2030_wloerj_frango_ventas_primer_semestre.sql
\i supabase/migrations/20261225T2030_wloerj_frango_ventas_primer_semestre.sql
do $$
begin
  if exists (select 1 from wlo_antes where j <> (select count(*) from public.journal_entry) or v <> (select count(*) from public.vat_book_entry)) then
    raise exception 'PRUEBA wloerj: sin la empresa de Frango ha tocado algo.';
  end if;
  raise notice 'PRUEBA wloerj · OK';
end $$;
rollback;

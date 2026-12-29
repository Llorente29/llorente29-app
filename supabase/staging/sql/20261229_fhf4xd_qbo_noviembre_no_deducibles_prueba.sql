-- supabase/staging/sql/20261229_fhf4xd_qbo_noviembre_no_deducibles_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261229T2300 en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de QBO,
-- no hace nada, dos veces (va sin vuelta atrás, y lo declara su tanda). Lo demás (los importes, los asientos y las guardas) lo mira el ensayo de producción.
-- sin usuario: la 2300 son datos que se ponen como dueño de la base; no crea nada que use una persona.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then raise exception 'PRUEBA fhf4xd: esta base tiene la empresa de QBO. No se toca nada.'; end if;
end $$;
create temp table oc_antes as select (select count(*) from public.bank_match) as m, (select count(*) from public.journal_entry) as j, (select count(*) from public.company_account) as a;
\i supabase/migrations/20261229T2300_fhf4xd_qbo_noviembre_no_deducibles.sql
\i supabase/migrations/20261229T2300_fhf4xd_qbo_noviembre_no_deducibles.sql
do $$ begin
  if exists (select 1 from oc_antes where m <> (select count(*) from public.bank_match) or j <> (select count(*) from public.journal_entry) or a <> (select count(*) from public.company_account)) then
    raise exception 'PRUEBA fhf4xd: sin la empresa de QBO ha tocado algo.';
  end if;
end $$;
do $$ begin
  raise notice 'PRUEBA fhf4xd · OK';
end $$;
rollback;

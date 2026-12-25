-- supabase/staging/sql/20261225_qv2k2g_banco_qbo_diciembre_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261225T1100 en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de QBO,
-- no hace nada, dos veces (va sin vuelta atrás, y lo declara su tanda). Lo demás (los importes, los asientos y las guardas) lo mira el ensayo de producción.
-- sin usuario: la 1100 son datos que se ponen como dueño de la base; no crea nada que use una persona.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then raise exception 'PRUEBA qv2k2g: esta base tiene la empresa de QBO. No se toca nada.'; end if;
end $$;
create temp table qv_antes as select (select count(*) from public.bank_match) as m, (select count(*) from public.journal_entry) as j, (select count(*) from public.company_account) as a;
\i supabase/migrations/20261225T1100_qv2k2g_banco_qbo_diciembre.sql
\i supabase/migrations/20261225T1100_qv2k2g_banco_qbo_diciembre.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_qv2k2g_banco)
     or exists (select 1 from qv_antes where m <> (select count(*) from public.bank_match) or j <> (select count(*) from public.journal_entry) or a <> (select count(*) from public.company_account)) then
    raise exception 'PRUEBA qv2k2g: sin la empresa de QBO ha tocado algo.';
  end if;
end $$;
do $$ begin
  raise notice 'PRUEBA qv2k2g · OK';
end $$;
rollback;

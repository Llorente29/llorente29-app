-- supabase/staging/sql/20261229_pckqu4_qbo_documentos_bitrix_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261229T2000 y la T2010 en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de QBO,
-- no hacen nada, dos veces (van sin vuelta atrás, y lo declara su tanda). Lo demás (los importes, los asientos y las guardas) lo mira el ensayo de producción.
-- sin usuario: la 2000 y la 2010 son datos que se ponen como dueño de la base; no crea nada que use una persona.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then raise exception 'PRUEBA pckqu4: esta base tiene la empresa de QBO. No se toca nada.'; end if;
end $$;
create temp table oc_antes as select (select count(*) from public.bank_match) as m, (select count(*) from public.journal_entry) as j, (select count(*) from public.company_account) as a;
\i supabase/migrations/20261229T2000_pckqu4_qbo_documentos_bitrix.sql
\i supabase/migrations/20261229T2010_pckqu4_qbo_gasto_sin_factura.sql
\i supabase/migrations/20261229T2000_pckqu4_qbo_documentos_bitrix.sql
\i supabase/migrations/20261229T2010_pckqu4_qbo_gasto_sin_factura.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_pckqu4_bitrix)
     or exists (select 1 from oc_antes where m <> (select count(*) from public.bank_match) or j <> (select count(*) from public.journal_entry) or a <> (select count(*) from public.company_account)) then
    raise exception 'PRUEBA pckqu4: sin la empresa de QBO ha tocado algo.';
  end if;
end $$;
do $$ begin
  raise notice 'PRUEBA pckqu4 · OK';
end $$;
rollback;

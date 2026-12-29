-- supabase/staging/sql/20261229_o8phjc_qbo_repetidas_octubre_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261229T0300 en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de QBO,
-- no hace nada, dos veces (va sin vuelta atrás, y lo declara su tanda). Lo demás (los importes, los asientos y las guardas) lo mira el ensayo de producción.
-- sin usuario: la 0300 son datos que se ponen como dueño de la base; no crea nada que use una persona.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then raise exception 'PRUEBA o8phjc: esta base tiene la empresa de QBO. No se toca nada.'; end if;
end $$;
create temp table oc_antes as select (select count(*) from public.bank_match) as m, (select count(*) from public.journal_entry) as j, (select count(*) from public.supplier_invoice) as s;
\i supabase/migrations/20261229T0300_o8phjc_qbo_repetidas_octubre.sql
\i supabase/migrations/20261229T0300_o8phjc_qbo_repetidas_octubre.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_o8phjc_repetidas)
     or exists (select 1 from oc_antes where m <> (select count(*) from public.bank_match) or j <> (select count(*) from public.journal_entry) or s <> (select count(*) from public.supplier_invoice)) then
    raise exception 'PRUEBA o8phjc: sin la empresa de QBO ha tocado algo.';
  end if;
end $$;
do $$ begin
  raise notice 'PRUEBA o8phjc · OK';
end $$;
rollback;

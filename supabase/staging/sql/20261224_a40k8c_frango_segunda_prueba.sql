-- supabase/staging/sql/20261224_a40k8c_frango_segunda_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261224T0230 en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de Frango,
-- no hace nada, dos veces (va sin vuelta atrás, y lo declara su tanda). Lo demás (los importes, los asientos y las guardas) lo mira el ensayo de producción.
-- sin usuario: la 0230 son datos que se ponen como dueño de la base; no crea nada que use una persona.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065') then raise exception 'PRUEBA a40k8c: esta base tiene la empresa de Frango. No se toca nada.'; end if;
end $$;
create temp table a40_antes as select (select count(*) from public.supplier_invoice where status in ('aprobada', 'descartada')) as s, (select count(*) from public.journal_entry) as j,
  (select count(*) from public.document_activity) as d, (select count(*) from public.supplier where country_code = 'GB') as g;
\i supabase/migrations/20261224T0230_a40k8c_frango_segunda_tanda.sql
\i supabase/migrations/20261224T0230_a40k8c_frango_segunda_tanda.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_a40k8c_frango)
     or exists (select 1 from a40_antes where s <> (select count(*) from public.supplier_invoice where status in ('aprobada', 'descartada')) or j <> (select count(*) from public.journal_entry)
                  or d <> (select count(*) from public.document_activity) or g <> (select count(*) from public.supplier where country_code = 'GB')) then
    raise exception 'PRUEBA a40k8c: sin la empresa de Frango ha tocado algo.';
  end if;
end $$;
do $$ begin
  raise notice 'PRUEBA a40k8c · OK';
end $$;
rollback;

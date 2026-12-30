-- supabase/staging/sql/20261230_lfbg0u_qbo_sociedades_y_suplidos_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261230T1500 en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de QBO,
-- no hace nada, dos veces (va sin vuelta atrás, y lo declara su tanda). Lo demás (los importes, los asientos y las guardas) lo mira el ensayo de producción.
-- sin usuario: la 1500 son datos que se ponen como dueño de la base; no crea nada que use una persona.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4') then raise exception 'PRUEBA lfbg0u: esta base tiene la empresa de QBO. No se toca nada.'; end if;
end $$;
create temp table lf_antes as select (select count(*) from public.customer_invoice) as f, (select count(*) from public.journal_entry) as j, (select count(*) from public.conta_gc_cobro_factura) as c;
\i supabase/migrations/20261230T1500_lfbg0u_qbo_sociedades_y_suplidos.sql
\i supabase/migrations/20261230T1500_lfbg0u_qbo_sociedades_y_suplidos.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_lfbg0u_sociedades)
     or exists (select 1 from lf_antes where f <> (select count(*) from public.customer_invoice) or j <> (select count(*) from public.journal_entry) or c <> (select count(*) from public.conta_gc_cobro_factura)) then
    raise exception 'PRUEBA lfbg0u: sin la empresa de QBO ha tocado algo.';
  end if;
end $$;
do $$ begin
  raise notice 'PRUEBA lfbg0u · OK';
end $$;
rollback;

-- supabase/staging/sql/20261223_nfn1xc_compras_frango_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261223T2330 en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de Frango,
-- no hace nada, dos veces (va sin vuelta atrás, y lo declara su tanda). Lo demás (los importes, los asientos y las guardas) lo mira el ensayo de producción.
-- sin usuario: la 2330 son datos que se ponen como dueño de la base; no crea nada que use una persona.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065') then raise exception 'PRUEBA nfn1xc: esta base tiene la empresa de Frango. No se toca nada.'; end if;
end $$;
create temp table nf_antes as select (select count(*) from public.supplier_invoice where status = 'aprobada') as s, (select count(*) from public.journal_entry) as j, (select count(*) from public.company_account_link) as a;
\i supabase/migrations/20261223T2330_nfn1xc_compras_frango.sql
\i supabase/migrations/20261223T2330_nfn1xc_compras_frango.sql
do $$ begin
  if exists (select 1 from public.conta_respaldo_nfn1xc_compras)
     or exists (select 1 from nf_antes where s <> (select count(*) from public.supplier_invoice where status = 'aprobada') or j <> (select count(*) from public.journal_entry) or a <> (select count(*) from public.company_account_link)) then
    raise exception 'PRUEBA nfn1xc: sin la empresa de Frango ha tocado algo.';
  end if;
end $$;
do $$ begin
  raise notice 'PRUEBA nfn1xc · OK';
end $$;
rollback;

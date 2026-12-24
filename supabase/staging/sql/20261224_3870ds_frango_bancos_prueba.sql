-- supabase/staging/sql/20261224_3870ds_frango_bancos_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261224T0610 de 3870ds, en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de
-- Frango, no hace nada, dos veces, y que su vuelta atrás tampoco. Los importes, los saldos y las guardas los mira el ensayo de producción.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065') then raise exception 'PRUEBA 3870ds: esta base tiene la empresa de Frango. No se toca nada.'; end if;
end $$;
create temp table tds_antes as select (select count(*) from public.bank_movement) as m, (select count(*) from public.treasury_account) as t, (select count(*) from public.journal_entry) as j;
\i supabase/migrations/20261224T0610_3870ds_frango_bancos_conciliados.sql
\i supabase/migrations/20261224T0610_3870ds_frango_bancos_conciliados.sql
\i supabase/vuelta-atras/20261224T0610_3870ds_frango_bancos_conciliados.down.sql
do $$
begin
  if exists (select 1 from tds_antes where m <> (select count(*) from public.bank_movement) or t <> (select count(*) from public.treasury_account) or j <> (select count(*) from public.journal_entry)) then
    raise exception 'PRUEBA 3870ds: sin la empresa de Frango ha tocado algo.';
  end if;
  raise notice 'PRUEBA 3870ds · OK';
end $$;
rollback;

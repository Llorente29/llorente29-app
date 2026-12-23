-- supabase/staging/sql/20261224_3870ds_frango_bloque3_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261224T0530 de 3870ds, en ROLLBACK. Son datos de producción: aquí se comprueba que, sin la empresa de
-- Frango, no hace nada, dos veces, y que su respaldo no lo lee ningún usuario. Los importes, los saldos y las guardas los mira el ensayo de producción.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065') then raise exception 'PRUEBA 3870ds: esta base tiene la empresa de Frango. No se toca nada.'; end if;
end $$;
create temp table tds_antes as select (select count(*) from public.journal_entry) as j, (select count(*) from public.supplier_invoice_payment) as p;
\i supabase/migrations/20261224T0530_3870ds_frango_bancos_y_nomina_octubre.sql
\i supabase/migrations/20261224T0530_3870ds_frango_bancos_y_nomina_octubre.sql
do $$
begin
  if exists (select 1 from public.conta_respaldo_3870ds_frango)
     or exists (select 1 from tds_antes where j <> (select count(*) from public.journal_entry) or p <> (select count(*) from public.supplier_invoice_payment)) then
    raise exception 'PRUEBA 3870ds: sin la empresa de Frango ha tocado algo.';
  end if;
  if has_table_privilege('authenticated', 'public.conta_respaldo_3870ds_frango', 'select') or has_table_privilege('anon', 'public.conta_respaldo_3870ds_frango', 'select')
     or not (select relrowsecurity from pg_class where oid = 'public.conta_respaldo_3870ds_frango'::regclass) then
    raise exception 'PRUEBA 3870ds: el respaldo se puede leer desde fuera.';
  end if;
  raise notice 'PRUEBA 3870ds · OK';
end $$;
rollback;

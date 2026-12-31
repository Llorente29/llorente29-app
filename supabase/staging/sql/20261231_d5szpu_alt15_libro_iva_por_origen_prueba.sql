-- supabase/staging/sql/20261231_d5szpu_alt15_libro_iva_por_origen_prueba.sql
--
-- PRUEBA de ALT15: el índice se crea, pasarla dos veces no cambia nada, la búsqueda por documento lo puede usar y la vuelta atrás lo quita. En ROLLBACK, sin datos.
-- sin usuario: es un índice; no cambia ninguna función ni permiso.
\set ON_ERROR_STOP 1
begin;
\i supabase/migrations/20261231T0500_d5szpu_alt15_libro_iva_por_origen.sql
\i supabase/migrations/20261231T0500_d5szpu_alt15_libro_iva_por_origen.sql
do $$ declare v_plan text := ''; r record; begin
  if (select count(*) from pg_index i where i.indexrelid = to_regclass('public.idx_vat_book_entry_origen') and i.indisvalid) <> 1 then raise exception 'PRUEBA ALT15: el índice no está.'; end if;
  set local enable_seqscan = off;
  set local enable_bitmapscan = off;
  for r in execute $q$ explain select 1 from public.vat_book_entry v where v.account_id = gen_random_uuid() and v.source_type = 'supplier_invoice'
                         and v.source_id = '00000000-0000-4000-8000-000000000001' and v.voided_at is null $q$ loop v_plan := v_plan || r."QUERY PLAN" || E'\n'; end loop;
  if v_plan not like '%idx_vat_book_entry_origen%' then raise exception 'PRUEBA ALT15: la búsqueda por documento no puede usar el índice: %', v_plan; end if;
  raise notice 'PRUEBA ALT15: índice puesto y útil. OK';
end $$;
\i supabase/vuelta-atras/20261231T0500_d5szpu_alt15_libro_iva_por_origen.down.sql
do $$ begin
  if to_regclass('public.idx_vat_book_entry_origen') is not null then raise exception 'PRUEBA ALT15: la vuelta atrás no lo quita.'; end if;
  raise notice 'PRUEBA ALT15: vuelta atrás. OK';
end $$;
rollback;

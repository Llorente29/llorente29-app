-- supabase/vuelta-atras/20261231T0500_d5szpu_alt15_libro_iva_por_origen.down.sql
-- ALT15 · Fuera el índice. Su prueba: supabase/staging/sql/20261231_d5szpu_alt15_libro_iva_por_origen_prueba.sql
set local lock_timeout = '5s';
drop index if exists public.idx_vat_book_entry_origen;

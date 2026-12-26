-- scripts/conta/produccion/cuentas/claude-project-thread-er9nx9.sql
--
-- TIEMPOS · SOLO LEE. La tanda añade siete índices parciales por party_id; no cambia filas ni funciones.
-- Mide lo que no crece solo: que existen las tablas sobre las que se crean.
select clave, valor from (
  -- quieta: es el catálogo, solo cambia con una migración.
  select 1 o, 'tablas con party_id que reciben índice' clave, count(*)::text valor
    from information_schema.columns where table_schema = 'public' and column_name = 'party_id'
     and table_name in ('customer_invoice','journal_entry','journal_line','vat_book_entry','bank_match_item','platform_store')
) t order by o;

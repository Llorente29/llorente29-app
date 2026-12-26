-- supabase/staging/sql/20261226_er9nx9_indices_party_contabilidad_prueba.sql
-- Prueba (ROLLBACK): los siete índices existen y _conta_cliente_contabilidad sigue devolviendo lo mismo.
begin;
do $t$
declare v_n int;
begin
  select count(*) into v_n from pg_indexes where schemaname = 'public' and indexname in
    ('customer_invoice_party_idx','journal_entry_party_idx','journal_line_party_idx','vat_book_entry_party_idx','bank_match_item_party_idx','platform_store_party_idx','company_account_link_cliente_idx');
  if v_n <> 7 then raise exception 'faltan índices: % de 7', v_n; end if;
  if public._conta_cliente_contabilidad('00000000-0000-0000-0000-0000000000ff'::uuid) <> 0 then raise exception 'una ficha inexistente debe dar 0'; end if;
end $t$;
rollback;

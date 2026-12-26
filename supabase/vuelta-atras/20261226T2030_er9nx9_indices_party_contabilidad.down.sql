-- supabase/vuelta-atras/20261226T2030_er9nx9_indices_party_contabilidad.down.sql
-- Vuelta atrás: quita los siete índices (no guardan datos; las consultas vuelven a ser lentas pero iguales).
-- sin prueba con datos: solo borra índices.
drop index if exists public.customer_invoice_party_idx;
drop index if exists public.journal_entry_party_idx;
drop index if exists public.journal_line_party_idx;
drop index if exists public.vat_book_entry_party_idx;
drop index if exists public.bank_match_item_party_idx;
drop index if exists public.platform_store_party_idx;
drop index if exists public.company_account_link_cliente_idx;

-- supabase/migrations/20261226T2030_er9nx9_indices_party_contabilidad.sql
--
-- TIEMPOS · «Bandeja» del CRM (conta_crm_bandeja) tardaba 40 s con el rol real: por cada duplicado abierto (435 en el despacho) pregunta a
-- _conta_cliente_contabilidad(party) si la ficha tiene contabilidad, y esa función cuenta filas por party_id en doce tablas, siete de ellas SIN índice
-- por party_id (journal_line 150.000 filas, journal_entry 59.000, vat_book_entry 17.000, customer_invoice 10.000...): ~47 ms cada llamada × 870.
-- AÑADE siete índices parciales (solo filas con party_id; pequeños). No cambia ninguna función, ninguna fila ni ningún resultado.
-- Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261226T2030_er9nx9_indices_party_contabilidad.down.sql

create index if not exists customer_invoice_party_idx on public.customer_invoice (party_id) where party_id is not null;
create index if not exists journal_entry_party_idx on public.journal_entry (party_id) where party_id is not null;
create index if not exists journal_line_party_idx on public.journal_line (party_id) where party_id is not null;
create index if not exists vat_book_entry_party_idx on public.vat_book_entry (party_id) where party_id is not null;
create index if not exists bank_match_item_party_idx on public.bank_match_item (party_id) where party_id is not null;
create index if not exists platform_store_party_idx on public.platform_store (party_id) where party_id is not null;
create index if not exists company_account_link_cliente_idx on public.company_account_link (entity_id) where entity = 'customer';

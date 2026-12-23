-- supabase/vuelta-atras/20261223T2000_naajzb_eliminar_empresa_tiempo.down.sql
-- La vuelta atrás: conta_empresa_eliminar vuelve al límite de la sesión (8 s) y fuera los doce índices. No toca filas.
alter function public.conta_empresa_eliminar(uuid, text) reset statement_timeout;
drop index if exists public.idx_fk_journal_entry__voided_by_entry_id;
drop index if exists public.idx_fk_supplier_invoice__payment_entry_id;
drop index if exists public.idx_fk_vat_book_entry__voided_by_entry_id;
drop index if exists public.idx_fk_document_activity__journal_entry_id;
drop index if exists public.idx_fk_tax_return_line__journal_line_id;
drop index if exists public.idx_fk_customer_invoice_payment__entry_id;
drop index if exists public.idx_fk_supplier_invoice_payment__entry_id;
drop index if exists public.idx_fk_sales_day_summary__entry_id;
drop index if exists public.idx_fk_external_send__entry_id;
drop index if exists public.idx_fk_bank_match__journal_entry_id;
drop index if exists public.idx_fk_conta_gc_asiento__entry_id;
drop index if exists public.idx_fk_conta_erp10_salida_partida__entry_id;

notify pgrst, 'reload schema';

-- cambia: public.conta_empresa_eliminar · prueba: supabase/staging/sql/20261223_naajzb_eliminar_empresa_tiempo_prueba.sql
--
-- supabase/migrations/20261223T2000_naajzb_eliminar_empresa_tiempo.sql
--
-- «Eliminar empresa» se cortaba a los 8 segundos con una empresa grande («Está tardando más de lo normal») y no borraba
-- nada. Medido en producción el 23/12 con una copia de 6.222 asientos y 14.203 apuntes, en una transacción revertida:
--   · borrar 300 asientos tarda 9,5 s (la empresa entera, más de 3 minutos). El 90 % se va en tres claves ajenas SIN índice:
--     por cada asiento, PostgreSQL recorre entera la tabla que lo nombra (journal_entry.voided_by_entry_id 4,6 s,
--     supplier_invoice.payment_entry_id 2,7 s, vat_book_entry.voided_by_entry_id 1,2 s); y otras nueve, menores;
--   · conta_empresa_eliminar_ver, que solo cuenta, ya tarda 4 s, y la eliminación cuenta dos veces: con los índices solos
--     seguiría sin caber en 8 s.
--
-- Lo que hace:
--   1. AÑADE doce índices parciales (solo las filas que nombran un asiento) en tablas de menos de 60.000 filas.
--   2. CAMBIA EN CALIENTE el límite de tiempo de conta_empresa_eliminar: 55 s (el tope de la API es de 60). Solo su cabecera:
--      el cuerpo no cambia. PostgREST lee el «set statement_timeout» de la función y lo pone ANTES de llamarla (Supabase lo
--      documenta como «Function level»); por eso aquí sirve, aunque dentro de una sesión de psql no mueva el reloj de la
--      sentencia en marcha (lo que midió el X14m).
-- No toca ninguna fila ni borra ninguna empresa. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261223T2000_naajzb_eliminar_empresa_tiempo.down.sql

-- 1 · Los índices ──────────────────────────────────────────────────────────
create index if not exists idx_fk_journal_entry__voided_by_entry_id on public.journal_entry (voided_by_entry_id) where voided_by_entry_id is not null;
create index if not exists idx_fk_supplier_invoice__payment_entry_id on public.supplier_invoice (payment_entry_id) where payment_entry_id is not null;
create index if not exists idx_fk_vat_book_entry__voided_by_entry_id on public.vat_book_entry (voided_by_entry_id) where voided_by_entry_id is not null;
create index if not exists idx_fk_document_activity__journal_entry_id on public.document_activity (journal_entry_id) where journal_entry_id is not null;
create index if not exists idx_fk_tax_return_line__journal_line_id on public.tax_return_line (journal_line_id) where journal_line_id is not null;
create index if not exists idx_fk_customer_invoice_payment__entry_id on public.customer_invoice_payment (entry_id) where entry_id is not null;
create index if not exists idx_fk_supplier_invoice_payment__entry_id on public.supplier_invoice_payment (entry_id) where entry_id is not null;
create index if not exists idx_fk_sales_day_summary__entry_id on public.sales_day_summary (entry_id) where entry_id is not null;
create index if not exists idx_fk_external_send__entry_id on public.external_send (entry_id) where entry_id is not null;
create index if not exists idx_fk_bank_match__journal_entry_id on public.bank_match (journal_entry_id) where journal_entry_id is not null;
create index if not exists idx_fk_conta_gc_asiento__entry_id on public.conta_gc_asiento (entry_id) where entry_id is not null;
create index if not exists idx_fk_conta_erp10_salida_partida__entry_id on public.conta_erp10_salida_partida (entry_id) where entry_id is not null;

-- 2 · El límite de tiempo ──────────────────────────────────────────────────
alter function public.conta_empresa_eliminar(uuid, text) set statement_timeout = '55s';

notify pgrst, 'reload schema';

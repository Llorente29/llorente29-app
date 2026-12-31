-- supabase/migrations/20261231T0500_d5szpu_alt15_libro_iva_por_origen.sql
-- ALT15 · EL LIBRO DEL I.V.A., CON UN ÍNDICE POR SU DOCUMENTO DE ORIGEN. El 303 de un autónomo mira, compra a compra, si ya está en el libro (source_id), y no había índice:
--   leía el libro entero (104.000 líneas) por cada compra. La noche del 31/12 un trimestre pasó de los 8 s y su cuadre no se pudo hacer (3 cortes seguidos).
-- Solo añade un índice: ninguna cifra, función ni fila cambia. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261231T0500_d5szpu_alt15_libro_iva_por_origen.down.sql
set local lock_timeout = '5s';
create index if not exists idx_vat_book_entry_origen on public.vat_book_entry (source_id) where source_id is not null;

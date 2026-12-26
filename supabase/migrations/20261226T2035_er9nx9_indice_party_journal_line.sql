-- supabase/migrations/20261226T2035_er9nx9_indice_party_journal_line.sql
--
-- TIEMPOS · Séptimo índice de la Bandeja del CRM: journal_line (150.000 filas) por party_id, solo las filas con party_id. Va CONCURRENTLY (no frena las
-- escrituras de los apuntes mientras se construye) y suelto, porque concurrently no puede ir dentro de un bloque de transacción.
-- AÑADE un índice; no cambia ninguna función, fila ni resultado. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261226T2035_er9nx9_indice_party_journal_line.down.sql

create index concurrently if not exists journal_line_party_idx on public.journal_line (party_id) where party_id is not null;

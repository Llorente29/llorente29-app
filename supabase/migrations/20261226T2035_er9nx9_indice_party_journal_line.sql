-- supabase/migrations/20261226T2035_er9nx9_indice_party_journal_line.sql
--
-- TIEMPOS · Séptimo índice de la Bandeja del CRM: journal_line (150.000 filas) por party_id, solo las filas con party_id (pocas: el índice es pequeño).
-- NECESITA «autorizo»: sin concurrently (el workflow aplica cada fichero dentro de una transacción y concurrently no cabe), así que frena las
-- escrituras de apuntes mientras se construye: unas décimas de segundo con 150.000 filas. lock_timeout de 3 s: si hay alguien escribiendo, falla sin
-- esperar y se reintenta. AÑADE un índice; no cambia ninguna función, fila ni resultado. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261226T2035_er9nx9_indice_party_journal_line.down.sql

set local lock_timeout = '3s';
create index if not exists journal_line_party_idx on public.journal_line (party_id) where party_id is not null;

-- supabase/vuelta-atras/20261226T2035_er9nx9_indice_party_journal_line.down.sql
-- Vuelta atrás: quita el índice (no guarda datos; la consulta vuelve a ser lenta pero igual).
-- sin prueba con datos: solo borra un índice.
drop index if exists public.journal_line_party_idx;

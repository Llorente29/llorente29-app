-- supabase/vuelta-atras/20261128T1925_r22b_revision_qbo.down.sql
-- Vuelta atrás del R22 · PR 2: quita las dos funciones y la tabla de lo revisado. No toca el visto bueno (la 1826).
drop function if exists public.conta_factura_revision_todo_correcto(uuid, date, text, numeric, int);
drop function if exists public.conta_factura_revisar(uuid, date, text, int, numeric, text, text);
drop table if exists public.conta_factura_revision;

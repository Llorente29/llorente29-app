-- supabase/vuelta-atras/20261219T1700_lmkbpw_349a2_fichero.down.sql
-- 349a2 · vuelta atrás: fuera las dos funciones añadidas. Nada más cambió.
drop function if exists public.conta_impuesto_349_fichero(uuid, uuid);
drop function if exists public.conta_impuesto_349_fuera(uuid, integer, text, text, date, text);

-- supabase/vuelta-atras/20261216T0410_e6an_analitica_meses.down.sql
--
-- Vuelta atrás de la 0410 (E6an): fuera la función nueva, que solo lee. No había nada antes que restaurar.

drop function if exists public.conta_analitica_meses(uuid, date);

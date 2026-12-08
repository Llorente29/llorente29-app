-- supabase/vuelta-atras/20261215T0320_e6pdf_informe_plataformas.down.sql
--
-- Vuelta atrás de la 0320 (E6pdf): fuera la función nueva, que solo lee. No había nada antes que restaurar.

drop function if exists public.conta_informe_plataformas(uuid, date);

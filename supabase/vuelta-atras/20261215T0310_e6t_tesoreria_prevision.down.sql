-- supabase/vuelta-atras/20261215T0310_e6t_tesoreria_prevision.down.sql
--
-- Vuelta atrás de la 0310 (E6t): fuera la función nueva, que solo lee. No había nada antes que restaurar.

drop function if exists public.conta_tesoreria_prevision(uuid, date);

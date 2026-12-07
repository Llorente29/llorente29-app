-- supabase/vuelta-atras/20261214T0300_e6d_informe_cliente.down.sql
--
-- Vuelta atrás de la 0300 (E6d): fuera las cuatro funciones nuevas, que solo leen. No había nada antes que restaurar.

drop function if exists public.conta_informe_cliente(uuid, date, text);
drop function if exists public._conta_informe_estado(text, text, jsonb);
drop function if exists public._conta_informe_linea(uuid, text, text, text, numeric);
drop function if exists public._conta_informe_apuntes(uuid, date, date);

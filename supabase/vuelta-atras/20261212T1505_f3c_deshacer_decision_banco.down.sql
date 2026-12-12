-- supabase/vuelta-atras/20261212T1505_f3c_deshacer_decision_banco.down.sql
--
-- F3c-1 · Vuelta atrás: quita conta_banco_decision_deshacer. Lo deshecho con ella se queda deshecho (se vuelve a decidir).
drop function if exists public.conta_banco_decision_deshacer(uuid, text);

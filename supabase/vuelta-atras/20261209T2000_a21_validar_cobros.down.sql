-- supabase/vuelta-atras/20261209T2000_a21_validar_cobros.down.sql
-- A21 · vuelta atrás de la 2000: la función nueva, fuera. Lo validado se queda validado.
drop function if exists public.conta_x36_cobros_validar(uuid, date, text, text);

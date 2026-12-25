-- supabase/vuelta-atras/20261225T1900_1kw71x_banco_nombre_y_emitidas_de_cegid.down.sql
-- Vuelta atrás de la 20261225T1900: las dos funciones como estaban, del respaldo, y fuera la nueva. Ninguna fila.
select public._restaurar_funcion('public.conta_banco_est_pasada(uuid,date,date)', '20261225T1900_1kw71x');
select public._restaurar_funcion('public.conta_banco_est_procesar(uuid,jsonb,jsonb,text)', '20261225T1900_1kw71x');
drop function if exists public._conta_banco_est_nombra(text, text, integer);

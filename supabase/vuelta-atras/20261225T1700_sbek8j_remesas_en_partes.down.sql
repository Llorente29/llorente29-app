-- supabase/vuelta-atras/20261225T1700_sbek8j_remesas_en_partes.down.sql
-- Vuelta atrás de la 20261225T1700: las dos funciones como estaban, del respaldo. Ninguna fila.
select public._restaurar_funcion('public.conta_banco_est_remesas_casar(uuid,jsonb)', '20261225T1700_sbek8j');
select public._restaurar_funcion('public._conta_banco_est_factura_gc(uuid,date)', '20261225T1700_sbek8j');

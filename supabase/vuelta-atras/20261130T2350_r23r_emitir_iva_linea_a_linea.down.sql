-- supabase/vuelta-atras/20261130T2350_r23r_emitir_iva_linea_a_linea.down.sql
--
-- Vuelta atrás de la 2350 (R23r): conta_qbo_emitir otra vez como estaba antes (un céntimo de margen en el IVA de cada
-- línea), desde el respaldo que guardó la 2350.

select public._restaurar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261130T2350_r23r_emitir_iva_linea_a_linea');

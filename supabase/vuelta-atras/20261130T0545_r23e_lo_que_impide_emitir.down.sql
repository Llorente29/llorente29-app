-- supabase/vuelta-atras/20261130T0545_r23e_lo_que_impide_emitir.down.sql
--
-- Vuelta atrás de 20261130T0545_r23e_lo_que_impide_emitir: conta_qbo_emitir como la dejó el R23d, desde su respaldo, y fuera
-- conta_qbo_comprobar. Las facturas ya emitidas no se tocan.
select public._restaurar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261130T0545_r23e_lo_que_impide_emitir');
drop function if exists public.conta_qbo_comprobar(uuid, text, text, jsonb, jsonb, text);

-- supabase/vuelta-atras/20261217T2130_0fcbzz_sol1_recibidas_solas.down.sql
--
-- SOL1 · Vuelta atrás de la 2130: las tres funciones que cambió vuelven a su respaldo (conta_estimacion_guardar con todo
-- su cuerpo, _conta_facturas_apuntar_todas sin el camino de estimación y conta_apuntada_sola_deshacer solo de asientos) y
-- se quitan las tres nuevas. Lo que ya se guardó solo en los libros se queda (son filas de conta_estimacion_grupo con su
-- rastro en supplier_invoice_auto, regla 'estimacion'): se deshace una a una con «Deshacer» ANTES de esta vuelta atrás, si
-- se quiere sacarlas de los libros.
select public._restaurar_funcion('public.conta_estimacion_guardar(uuid,text,uuid,text,uuid,jsonb,text)', '20261217T2130_0fcbzz_sol1_recibidas_solas');
select public._restaurar_funcion('public._conta_facturas_apuntar_todas()', '20261217T2130_0fcbzz_sol1_recibidas_solas');
select public._restaurar_funcion('public.conta_apuntada_sola_deshacer(uuid,text)', '20261217T2130_0fcbzz_sol1_recibidas_solas');
drop function if exists public._conta_estimacion_recibidas_solas(uuid);
drop function if exists public._conta_estimacion_recibida_segura(uuid);
drop function if exists public._conta_estimacion_guardar_interna(uuid, uuid, text, uuid, text, uuid, jsonb, text);

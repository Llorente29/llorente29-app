-- supabase/vuelta-atras/20261201T0610_r23u_serie3_y_revision.down.sql
--
-- Vuelta atrás de la 0610 (R23u): las cuatro funciones otra vez como estaban (la 0745, la 2230 y la 2340), desde el respaldo
-- que guardó la 0610.

select public._restaurar_funcion('public._conta_factura_revision_decision_tg()', '20261201T0610_r23u_serie3_y_revision');
select public._restaurar_funcion('public._conta_factura_decidida(uuid,text,text,int)', '20261201T0610_r23u_serie3_y_revision');
select public._restaurar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261201T0610_r23u_serie3_y_revision');
select public._restaurar_funcion('public.conta_qbo_contasimple_del_mes(uuid,text)', '20261201T0610_r23u_serie3_y_revision');
drop function if exists public._conta_es_automatico(text);

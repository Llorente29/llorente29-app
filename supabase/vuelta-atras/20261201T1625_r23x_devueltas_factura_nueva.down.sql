-- supabase/vuelta-atras/20261201T1625_r23x_devueltas_factura_nueva.down.sql
--
-- Vuelta atrás de la 1625 (R23x): conta_qbo_relacion_del_mes otra vez como estaba antes de la 1625 (en producción, la de la 1330
-- de la A05, con sus cobros de antes), desde el respaldo que guardó la 1625; y fuera _conta_qbo_paga_devuelto (después: la de antes no la llama).

select public._restaurar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261201T1625_r23x_devueltas_factura_nueva');
drop function if exists public._conta_qbo_paga_devuelto(uuid, text);

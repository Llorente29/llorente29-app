-- supabase/vuelta-atras/20261224T1100_vxkh92_emc8_la_del_mes_siguiente.down.sql
--
-- EMC8 · Devuelve la regla de antes: la del mes siguiente vuelve a esperar a una persona. Las ya guardadas se quedan.
select public._restaurar_funcion('public._conta_estimacion_recibida_segura(uuid)', '20261224T1100_vxkh92_emc8_la_del_mes_siguiente');

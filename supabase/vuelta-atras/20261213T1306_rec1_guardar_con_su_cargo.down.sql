-- supabase/vuelta-atras/20261213T1306_rec1_guardar_con_su_cargo.down.sql
--
-- REC1 · Vuelta atrás de la 1306: conta_estimacion_guardar, desde su respaldo (la de la 1016 del AUT1b: sin el cargo del
-- banco; p_cobro.movimiento se ignora y la columna cobro_movimiento_id deja de escribirse). Va ANTES de la de la 1305.
select public._restaurar_funcion('public.conta_estimacion_guardar(uuid,text,uuid,text,uuid,jsonb,text)', '20261213T1306_rec1_guardar_con_su_cargo');

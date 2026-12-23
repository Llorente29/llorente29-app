-- supabase/vuelta-atras/20261223T2210_5mwsfb_traer_suplido_que_no_computa.down.sql
-- Vuelta atrás del DIF10 (la función): como estaba, del respaldo byte a byte. La columna se quita aparte, en la vuelta atrás de la 2200.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261223T2210_5mwsfb_traer_suplido_que_no_computa');

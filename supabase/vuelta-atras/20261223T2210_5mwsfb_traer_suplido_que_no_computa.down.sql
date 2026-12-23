-- supabase/vuelta-atras/20261223T2210_5mwsfb_traer_suplido_que_no_computa.down.sql
-- Vuelta atrás del DIF10: la función como estaba, del respaldo byte a byte. La columna de la 2200 SE QUEDA: la pantalla la pide al leer las emitidas, con su
-- valor por defecto no cambia nada, y quitarla perdería qué suplidos no computan.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261223T2210_5mwsfb_traer_suplido_que_no_computa');

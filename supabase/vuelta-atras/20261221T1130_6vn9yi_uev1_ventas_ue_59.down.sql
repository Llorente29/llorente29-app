-- supabase/vuelta-atras/20261221T1130_6vn9yi_uev1_ventas_ue_59.down.sql
-- UEV1 · vuelta atrás: las dos funciones, del respaldo; la columna se queda (nula no estorba y guarda lo ya traído).
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261221T1130_6vn9yi_uev1_ventas_ue_59');
select public._restaurar_funcion('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261221T1130_6vn9yi_uev1_ventas_ue_59');

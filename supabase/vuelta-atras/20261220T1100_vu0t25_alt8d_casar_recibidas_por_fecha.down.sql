-- supabase/vuelta-atras/20261220T1100_vu0t25_alt8d_casar_recibidas_por_fecha.down.sql
-- ALT8d · vuelta atrás: «Traer de ERP10» casa otra vez sin mirar la fecha ni de qué clave es la recibida (del respaldo).
select public._restaurar_funcion('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261220T1100_vu0t25_alt8d_casar_recibidas_por_fecha');

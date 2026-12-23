-- supabase/vuelta-atras/20261223T1400_xnb8jd_traer_autoliquidadas.down.sql
-- Vuelta atrás de la 20261223T1400: las cuatro funciones, de sus respaldos, y fuera la nueva. No toca filas.
select public._restaurar_funcion('public._conta_349_lineas(uuid,integer,text)', '20261223T1400_xnb8jd_traer_autoliquidadas');
select public._restaurar_funcion('public.conta_libro_apuntes_347(uuid,integer)', '20261223T1400_xnb8jd_traer_autoliquidadas');
select public._restaurar_funcion('public._conta_traer_seguir(uuid,timestamp with time zone)', '20261223T1400_xnb8jd_traer_autoliquidadas');
select public._restaurar_funcion('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)', '20261223T1400_xnb8jd_traer_autoliquidadas');
drop function if exists public._conta_traer_tipo_iva(jsonb, jsonb, jsonb);

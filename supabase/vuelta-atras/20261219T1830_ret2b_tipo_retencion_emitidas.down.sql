-- supabase/vuelta-atras/20261219T1830_ret2b_tipo_retencion_emitidas.down.sql
-- RET2b · La vuelta atrás: la función vuelve a la de antes (del respaldo) y se quitan las dos columnas nuevas.
select public._restaurar_funcion('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261219T1830_ret2b_tipo_retencion_emitidas');
alter table public.conta_estimacion_emitida drop column if exists retencion_tipo_erp10;
alter table public.conta_estimacion_emitida drop column if exists retencion_base;

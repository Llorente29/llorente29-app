-- supabase/vuelta-atras/20261219T1930_indcr_cuota_real.down.sql
-- INDCR · La vuelta atrás: las cuatro de la 1215 vuelven a las de antes (del respaldo) y se quita la nueva, que solo
-- usaban ellas. No hay datos que devolver: todo es de lectura.
select public._restaurar_funcion('public._conta_desp_ind_cuota(uuid)', '20261219T1930_indcr_cuota_real');
select public._restaurar_funcion('public._conta_desp_ind_total(uuid)', '20261219T1930_indcr_cuota_real');
select public._restaurar_funcion('public._conta_desp_ind_mes(uuid,date,jsonb)', '20261219T1930_indcr_cuota_real');
select public._restaurar_funcion('public.conta_desp_indicadores(uuid,date,numeric,numeric,numeric)', '20261219T1930_indcr_cuota_real');
drop function if exists public._conta_desp_ind_facturado(uuid);

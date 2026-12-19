-- supabase/vuelta-atras/20261219T2115_indcp_cuota_patron.down.sql
-- INDCP · La vuelta atrás: las tres de la 1930 vuelven a las de antes (del respaldo) y se quita la nueva, que solo usaba
-- _conta_desp_ind_facturado. Esa cambió de columnas (DROP + CREATE): se quita antes de restaurarla, porque el respaldo es
-- un CREATE OR REPLACE con las columnas de antes. No hay datos que devolver: todo es de lectura.
drop function public._conta_desp_ind_facturado(uuid);
select public._restaurar_funcion('public._conta_desp_ind_facturado(uuid)', '20261219T2115_indcp_cuota_patron');
revoke all on function public._conta_desp_ind_facturado(uuid) from public, anon, authenticated;
select public._restaurar_funcion('public._conta_desp_ind_mes(uuid,date,jsonb)', '20261219T2115_indcp_cuota_patron');
select public._restaurar_funcion('public.conta_desp_indicadores(uuid,date,numeric,numeric,numeric)', '20261219T2115_indcp_cuota_patron');
drop function public._conta_desp_ind_lineas(uuid);

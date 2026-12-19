-- supabase/vuelta-atras/20261219T0900_v3fr3o_cn2_fix_aviso_nombre.down.sql
-- CN2a arreglo · La vuelta atrás: la función vuelve a la de antes (del respaldo).
select public._restaurar_funcion('public.conta_erp10_cuadre_avisar(date, boolean)', '20261219T0900_v3fr3o_cn2_fix_aviso_nombre');

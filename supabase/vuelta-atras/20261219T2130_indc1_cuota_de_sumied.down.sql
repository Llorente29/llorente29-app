-- supabase/vuelta-atras/20261219T2130_indc1_cuota_de_sumied.down.sql
-- IND-C1 · La vuelta atrás: la función interna vuelve a la de la 1930 (del respaldo, byte a byte). Todo es de lectura.
select public._restaurar_funcion('public._conta_desp_ind_facturado(uuid)', '20261219T2130_indc1_cuota_de_sumied');

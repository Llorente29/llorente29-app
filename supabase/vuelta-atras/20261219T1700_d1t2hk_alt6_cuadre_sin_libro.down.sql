-- supabase/vuelta-atras/20261219T1700_d1t2hk_alt6_cuadre_sin_libro.down.sql
-- ALT6 · vuelta atrás: las dos funciones vuelven a como estaban (del respaldo de la migración).
select public._restaurar_funcion('public.conta_erp10_cuadre_pendientes(date)', '20261219T1700_d1t2hk_alt6_cuadre_sin_libro');
select public._restaurar_funcion('public.conta_erp10_cuadre_por_cuadrar(date)', '20261219T1700_d1t2hk_alt6_cuadre_sin_libro');

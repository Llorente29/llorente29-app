-- supabase/vuelta-atras/20261219T1601_484e8g_ret2a_calcular_desde_libros.down.sql
-- RET2a · La vuelta atrás: la función vuelve a la de antes (del respaldo).
select public._restaurar_funcion('public.conta_impuesto_retenciones_calcular(uuid,integer,text,text)', '20261219T1601_484e8g_ret2a_calcular_desde_libros');

-- supabase/vuelta-atras/20261219T1600_484e8g_ret2a_retenciones_desde_libros.down.sql
-- RET2a · La vuelta atrás: la función vuelve a la de antes (del respaldo).
select public._restaurar_funcion('public.conta_impuesto_retenciones_diario(uuid,integer,text)', '20261219T1600_484e8g_ret2a_retenciones_desde_libros');
drop function if exists public.conta_impuesto_retenciones_libro(uuid, integer, text);

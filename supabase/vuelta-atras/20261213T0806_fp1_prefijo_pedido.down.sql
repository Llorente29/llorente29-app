-- supabase/vuelta-atras/20261213T0806_fp1_prefijo_pedido.down.sql
--
-- FP1 · Vuelta atrás de la 0806: conta_enlace_pago_pedido, desde su respaldo (la del S01: sin prefijo). Va antes que la
-- de la 0805, que quita la columna del prefijo.
select public._restaurar_funcion('public.conta_enlace_pago_pedido(text,numeric)', '20261213T0806_fp1_prefijo_pedido');

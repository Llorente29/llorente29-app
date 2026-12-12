-- supabase/vuelta-atras/20261210T1401_f27_rectificativas_en_la_serie_2.down.sql
--
-- F27 · Vuelta atrás de la 1401: conta_venta_corregir y conta_venta_emitir, desde su respaldo (las de antes: las rectificativas
-- en la «R», con su contador). Las rectificativas ya emitidas en la serie 2 se quedan como están.
select public._restaurar_funcion('public.conta_venta_emitir(uuid,text)', '20261210T1401_f27_rectificativas_en_la_serie_2');
select public._restaurar_funcion('public.conta_venta_corregir(uuid,text,text,text)', '20261210T1401_f27_rectificativas_en_la_serie_2');

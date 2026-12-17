-- supabase/vuelta-atras/20261217T1900_ha8in7_serie_al_emitir.down.sql
--
-- Vuelta atrás de la 1900 (ha8in7): conta_venta_emitir restaurada de su respaldo (funcion_respaldo, guardado por la 1900 antes de
-- tocarla), byte a byte, la de producción; y fuera conta_venta_series_para_emitir, que solo lee. No toca contadores ni filas.
select public._restaurar_funcion('public.conta_venta_emitir(uuid,text)', '20261217T1900_ha8in7_serie_al_emitir');
drop function if exists public.conta_venta_series_para_emitir(uuid, int);

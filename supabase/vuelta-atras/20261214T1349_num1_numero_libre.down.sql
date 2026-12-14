-- supabase/vuelta-atras/20261214T1349_num1_numero_libre.down.sql
--
-- Vuelta atrás de la 1349 (NUM1 · B): conta_venta_emitir restaurada de su respaldo (funcion_respaldo, guardado por la 1349 antes
-- de tocarla), byte a byte, la de producción; fuera el disparador de conta_estimacion_emitida y las funciones nuevas. Los
-- contadores que haya subido se quedan como están: bajar un contador es arriesgarse a repetir un número.
select public._restaurar_funcion('public.conta_venta_emitir(uuid,text)', '20261214T1349_num1_numero_libre');
drop trigger if exists conta_estimacion_emitida_num1_contador on public.conta_estimacion_emitida;
drop function if exists public.tg_conta_num1_emitida_contador();
drop function if exists public._conta_num1_ocupado(uuid, text, text, boolean, int, int, text);
drop function if exists public._conta_num1_subir_contador(uuid, text);
drop function if exists public._conta_num1_formato(text, boolean);
drop function if exists public._conta_num1_leer_numero(text, text, text);

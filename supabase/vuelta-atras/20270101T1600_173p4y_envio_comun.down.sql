-- El envío común a Hacienda · vuelta atrás: fuera las dos funciones nuevas. Las notas de envío que haya se quedan: son el registro de lo que pasó.
-- Antes, conta-hacienda tiene que volver a la versión que llama a conta_impuesto_303_preparar.
drop function if exists public.conta_impuesto_envio_preparar(uuid, uuid, uuid);
drop function if exists public.conta_impuesto_envio_fichero(uuid, boolean, jsonb, text, text);

-- Vuelta atrás de la firma del correo de facturas: solo quita lo que añadió (funciones y tabla).
drop function if exists public.conta_envio_firma_guardar(uuid, jsonb, text);
drop function if exists public.conta_envio_firma_leer(uuid);
drop table if exists public.conta_envio_firma;

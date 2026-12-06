-- supabase/vuelta-atras/20261211T1200_x40_modificar_recibida_entera.down.sql
--
-- X40 · Vuelta atrás de la 1200: quita conta_recibida_modificar_entera y las cuatro columnas del historial. Lo que se haya
-- modificado con ella se queda como está (la factura y su asiento, con la cadena íntegra); su respaldo de la factura se
-- va con las columnas. Va después de la de la 1201.
drop function if exists public.conta_recibida_modificar_entera(uuid, jsonb, jsonb, text);
alter table public.conta_recibida_modificada drop column if exists cambios;
alter table public.conta_recibida_modificada drop column if exists iva_antes;
alter table public.conta_recibida_modificada drop column if exists factura_despues;
alter table public.conta_recibida_modificada drop column if exists factura_antes;

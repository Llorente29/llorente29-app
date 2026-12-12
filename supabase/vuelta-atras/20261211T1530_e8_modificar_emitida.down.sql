-- supabase/vuelta-atras/20261211T1530_e8_modificar_emitida.down.sql
--
-- Vuelta atrás de la 1530 (E8 · Modificar una factura emitida): quita las cinco funciones que añade. No toca datos: lo que
-- se haya modificado con ellas se queda como está (con su historial en customer_invoice_event y conta_asiento_modificado).
drop function if exists public.conta_venta_erp10_ya_cambiada(uuid, text);
drop function if exists public.conta_venta_modificar_emitida(uuid, jsonb, jsonb, jsonb, boolean, text);
drop function if exists public.conta_venta_se_puede_modificar(uuid);
drop function if exists public._conta_venta_e8_cobros(uuid);
drop function if exists public._conta_venta_e8_apuntes(uuid, text, text);

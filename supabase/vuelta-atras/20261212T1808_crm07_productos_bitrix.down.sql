-- supabase/vuelta-atras/20261212T1808_crm07_productos_bitrix.down.sql
--
-- CRM07 · Vuelta atrás de la 1808: quita del crudo lo guardado aparte (la definición de los campos y las líneas de
-- producto) y las cuatro funciones. Las fichas copiadas no se tocan. Antes, la función conta-crm-bitrix-copia tiene que
-- volver a la versión sin CRM07 (si no, cada pasada fallará al no encontrar conta_crm_bitrix_guardar_dato).
delete from public.conta_crm_bitrix_crudo where tipo in ('campos', 'productos');
drop function if exists public.conta_crm_bitrix_cobro_origen(uuid, timestamptz);
drop function if exists public._conta_crm_bitrix_enlaces(uuid, text, jsonb);
drop function if exists public.conta_crm_bitrix_productos_pendientes(uuid, int);
drop function if exists public.conta_crm_bitrix_guardar_dato(uuid, text, jsonb);

-- supabase/vuelta-atras/20261226T1200_bfr33i_iva1_frenar_y_preguntar.down.sql
--
-- IVA1 · Las dos pasadas, como estaban, y fuera lo nuevo. Las que una persona marcó como no deducibles se quedan así: lo dijo ella.
select public._restaurar_funcion('public._conta_estimacion_recibidas_solas(uuid)', '20261226T1200_bfr33i_iva1_frenar_y_preguntar');
select public._restaurar_funcion('public._conta_factura_apuntar(uuid)', '20261226T1200_bfr33i_iva1_frenar_y_preguntar');
drop function if exists public.conta_iva_dudoso_responder(uuid, boolean, text);
drop function if exists public.conta_iva_dudoso_de(uuid, uuid[]);
drop function if exists public.conta_proveedor_motivos_al_dia(uuid, uuid);
drop function if exists public._conta_motivo_al_dia(uuid);
drop function if exists public.conta_factura_espera(uuid);
drop function if exists public._conta_factura_espera(uuid);
drop function if exists public._conta_iva_dudoso_frena(uuid, jsonb);
drop function if exists public._conta_iva_dudoso(uuid);
drop table if exists public.conta_iva_respuesta;

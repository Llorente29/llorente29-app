-- supabase/vuelta-atras/20261212T0110_a32_emisor_diciembre.down.sql
--
-- A32 · Vuelta atrás de la 0110: las diez funciones como estaban (desde el respaldo de la 0110) y fuera _conta_qbo_hoy y
-- _conta_qbo_sin_cegid. Las facturas emitidas no se tocan nunca; lo que se emita después vuelve a pedir lo de antes (retirar de
-- Cegid, el visto bueno del mes y una factura por cliente).

select public._restaurar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261212T0110_a32_emisor_diciembre');
select public._restaurar_funcion('public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)', '20261212T0110_a32_emisor_diciembre');
select public._restaurar_funcion('public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)', '20261212T0110_a32_emisor_diciembre');
select public._restaurar_funcion('public.conta_qbo_relacion_del_mes(uuid,date)', '20261212T0110_a32_emisor_diciembre');
select public._restaurar_funcion('public._conta_qbo_fecha_emision(uuid,text,text)', '20261212T0110_a32_emisor_diciembre');
select public._restaurar_funcion('public._conta_qbo_cobrado_de(uuid,text,text,int,text[],boolean)', '20261212T0110_a32_emisor_diciembre');
select public._restaurar_funcion('public._conta_qbo_ya_emitida()', '20261212T0110_a32_emisor_diciembre');
select public._restaurar_funcion('public._conta_qbo_emision_quedan(public.conta_qbo_emision,text)', '20261212T0110_a32_emisor_diciembre');
select public._restaurar_funcion('public._conta_qbo_emision_hechas(public.conta_qbo_emision)', '20261212T0110_a32_emisor_diciembre');
select public._restaurar_funcion('public.conta_qbo_emision_avance(uuid,text)', '20261212T0110_a32_emisor_diciembre');
drop function if exists public._conta_qbo_sin_cegid(text);
drop function if exists public._conta_qbo_hoy();

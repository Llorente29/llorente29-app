-- supabase/vuelta-atras/20261212T0110_a32_emisor_diciembre.down.sql
--
-- A32 · Vuelta atrás de la 0110: las once funciones como estaban (desde el respaldo de la 0110) y fuera las nuevas (_conta_qbo_hoy,
-- _conta_qbo_sin_cegid y las de la fecha de la factura). Las facturas emitidas no se tocan nunca; lo que se emita después vuelve a pedir lo de antes (retirar de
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
select public._restaurar_funcion('public._conta_qbo_partir_linea(uuid,bigint,bigint,int,bigint,bigint,text)', '20261212T0110_a32_emisor_diciembre');
drop function if exists public.conta_qbo_fechas_del_lote(uuid,text,jsonb,boolean);
drop function if exists public._conta_qbo_por_fecha(uuid,text,jsonb);
drop function if exists public._conta_qbo_fecha_factura(uuid,text,text,date);
drop function if exists public._conta_qbo_ultima_fecha_serie(uuid,text,int);
drop function if exists public._conta_qbo_fecha_de_cobros(uuid,text,text[]);
drop function if exists public._conta_qbo_fecha_del_cobro(uuid,text,text);
drop function if exists public._conta_qbo_sin_cegid(text);
drop function if exists public._conta_qbo_hoy();

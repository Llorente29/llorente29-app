-- supabase/vuelta-atras/20261209T0100_a20a_fecha_emision.down.sql
--
-- Vuelta atrás de la 0100 (A20a): las cuatro funciones como estaban (desde el respaldo de la 0100) y fuera
-- _conta_qbo_fecha_emision. Las facturas emitidas con la fecha del mes se quedan como están (no se tocan nunca); lo que se emita
-- después vuelve a llevar la fecha de hoy.

select public._restaurar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261209T0100_a20a_fecha_emision');
select public._restaurar_funcion('public.conta_qbo_comprobar(uuid,text,text,jsonb,jsonb,text)', '20261209T0100_a20a_fecha_emision');
select public._restaurar_funcion('public.conta_qbo_emision_pedir(uuid,text,jsonb,boolean,text)', '20261209T0100_a20a_fecha_emision');
select public._restaurar_funcion('public.conta_qbo_simplificadas_emitir(uuid,text,jsonb,text)', '20261209T0100_a20a_fecha_emision');
drop function if exists public._conta_qbo_fecha_emision(uuid, text, text);

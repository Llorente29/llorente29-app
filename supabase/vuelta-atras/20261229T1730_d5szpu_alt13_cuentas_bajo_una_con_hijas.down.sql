-- supabase/vuelta-atras/20261229T1730_d5szpu_alt13_cuentas_bajo_una_con_hijas.down.sql
-- ALT13 · Las tres funciones, como estaban. Las cuentas que ya entraron se quedan: son las de ERP10, y tienen asientos.
set local lock_timeout = '10s';
select public._restaurar_funcion('public.conta_alta_sociedad_comprobar(uuid,uuid)', '20261229T1730');
select public._restaurar_funcion('public.conta_traer_cargar(uuid,text,jsonb,text)', '20261229T1730');
select public._restaurar_funcion('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)', '20261229T1730');

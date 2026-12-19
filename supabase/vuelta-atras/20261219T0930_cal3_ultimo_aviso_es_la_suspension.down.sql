-- supabase/vuelta-atras/20261219T0930_cal3_ultimo_aviso_es_la_suspension.down.sql
-- Vuelta atrás de CAL3: las dos funciones, byte a byte como estaban.
select public._restaurar_funcion('public._conta_recobro_auto_motivo(uuid)', '20261219T0930_cal3_ultimo_aviso_es_la_suspension');
select public._restaurar_funcion('public.conta_recobro_envio_empezar(uuid,text,boolean,boolean,integer,text,text)', '20261219T0930_cal3_ultimo_aviso_es_la_suspension');
select public._restaurar_funcion('public._conta_recobro_auto_pendientes()', '20261219T0930_cal3_ultimo_aviso_es_la_suspension');

-- supabase/vuelta-atras/20270101T1150_s22trm_interruptor_crm.down.sql
--
-- La vuelta atrás: las dos funciones de la ficha, desde su respaldo (sin conta_crm), y fuera la nueva. Las filas conta_crm
-- de feature_flags se quedan como estén: no se borra nada.
select public._restaurar_funcion('public.conta_interruptores_de_cuenta(uuid)', '20270101T1150_s22trm_interruptor_crm');
select public._restaurar_funcion('public.conta_interruptor_cambiar(uuid,text,boolean,text)', '20270101T1150_s22trm_interruptor_crm');
drop function if exists public._conta_crm_de_serie(uuid);
